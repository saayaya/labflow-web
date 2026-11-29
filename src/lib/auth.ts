import "server-only";
import bcrypt from "bcryptjs";
import { SignJWT, jwtVerify, errors as joseErrors } from "jose";
import { cookies } from "next/headers";
import type { NextResponse } from "next/server";
import { ensureSqlitePragmas, prisma } from "@/lib/prisma";
import { AppError } from "@/lib/api-response";
import type { SafeUserDTO, UserRole } from "@/types/api";

export const AUTH_COOKIE_NAME = "labflow_token";
const TOKEN_TTL_SECONDS = 60 * 60 * 24; // 24h
const MUTATION_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);
const LOCAL_HOSTNAMES = new Set(["localhost", "127.0.0.1", "[::1]"]);
const PLACEHOLDER_SECRET_PREFIX = "replace-with-";

let warnedPlaceholderSecret = false;

function getJwtSecretBytes(): Uint8Array {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error(
      "FATAL: 环境变量 JWT_SECRET 缺失或长度小于 32 位，拒绝使用不安全的默认密钥。"
    );
  }
  if (secret.startsWith(PLACEHOLDER_SECRET_PREFIX) && !warnedPlaceholderSecret) {
    warnedPlaceholderSecret = true;
    console.warn(
      "[auth] WARNING: 检测到 JWT_SECRET 仍为 .env.example 占位字符串，上线前务必替换为随机高熵密钥。"
    );
  }
  return new TextEncoder().encode(secret);
}

function isTrustProxyEnabled(): boolean {
  return process.env.TRUST_PROXY === "true";
}

/**
 * 推导当前请求的真实传输协议（http / https）：
 * - 仅在显式配置 TRUST_PROXY=true 时才读取 x-forwarded-proto 首段，防御直连场景客户端伪造反代头；
 * - 否则仅依据 req.url 的真实协议，不与 APP_ORIGIN 混耦合。
 */
function getRequestProtocol(req?: Request): "http" | "https" {
  if (req) {
    if (isTrustProxyEnabled()) {
      const forwardedProto = req.headers
        .get("x-forwarded-proto")
        ?.split(",")[0]
        ?.trim()
        .toLowerCase();
      if (forwardedProto === "https") return "https";
      if (forwardedProto === "http") return "http";
    }
    try {
      const urlProto = new URL(req.url).protocol;
      if (urlProto === "https:") return "https";
    } catch {
      // ignore malformed url
    }
  }
  return "http";
}

function shouldUseSecureCookie(req?: Request): boolean {
  if (getRequestProtocol(req) === "https") return true;
  if (process.env.COOKIE_SECURE === "true") return true;
  return false;
}

export async function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, 10);
}

export async function verifyPassword(plain: string, hash: string): Promise<boolean> {
  return bcrypt.compare(plain, hash);
}

/**
 * 签发瘦身 JWT：Payload 仅存放不可变主键 sub（字符串，符合 RFC 7519），
 * 不缓存 role/teamId，杜绝 24 小时脏权限窗口。
 */
export async function signAuthToken(userId: number): Promise<string> {
  return new SignJWT({})
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(String(userId))
    .setIssuedAt()
    .setExpirationTime(`${TOKEN_TTL_SECONDS}s`)
    .sign(getJwtSecretBytes());
}

export async function verifyAuthToken(token: string): Promise<number> {
  try {
    const { payload } = await jwtVerify(token, getJwtSecretBytes(), {
      algorithms: ["HS256"],
    });
    const sub = payload.sub;
    if (!sub || !/^\d+$/.test(sub)) {
      throw new AppError(401, "UNAUTHORIZED", "无效的身份令牌载荷");
    }
    const userId = Number(sub);
    if (!Number.isSafeInteger(userId) || userId <= 0) {
      throw new AppError(401, "UNAUTHORIZED", "无效的身份令牌主体");
    }
    return userId;
  } catch (err) {
    if (err instanceof AppError) throw err;
    if (err instanceof joseErrors.JWTExpired) {
      throw new AppError(401, "TOKEN_EXPIRED", "登录令牌已过期，请重新登录");
    }
    throw new AppError(401, "UNAUTHORIZED", "身份令牌无效或签名校验失败");
  }
}

export function attachAuthCookie(res: NextResponse, token: string, req?: Request): void {
  res.cookies.set(AUTH_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: shouldUseSecureCookie(req),
    path: "/",
    maxAge: TOKEN_TTL_SECONDS,
  });
}

export function clearAuthCookie(res: NextResponse, req?: Request): void {
  res.cookies.set(AUTH_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: shouldUseSecureCookie(req),
    path: "/",
    maxAge: 0,
  });
}

/**
 * 封闭式 CSRF 同源校验（已加固 P0-1）：
 * 1. 默认直连模式绝不信任 X-Forwarded-Host / X-Forwarded-Proto（仅在 TRUST_PROXY=true 时读取）；
 * 2. 仅将 APP_ORIGIN、req.url 自身源，以及受限的本机/配置 Host 纳入精确 Origin 白名单；
 * 3. Cookie 写操作必须携带 Origin 或 Referer，且精确等值命中白名单，否则一律 403。
 */
export function assertSameOriginForCookieMutation(req: Request): void {
  if (!MUTATION_METHODS.has(req.method.toUpperCase())) return;

  const allowedOrigins = new Set<string>();
  const reqProto = getRequestProtocol(req);
  let appOriginUrl: URL | null = null;

  if (process.env.APP_ORIGIN) {
    try {
      appOriginUrl = new URL(process.env.APP_ORIGIN);
      allowedOrigins.add(appOriginUrl.origin);
    } catch {
      // ignore invalid APP_ORIGIN
    }
  }

  try {
    allowedOrigins.add(new URL(req.url).origin);
  } catch {
    // ignore malformed req.url
  }

  // 仅允许在 TRUST_PROXY=true 时采用 x-forwarded-host；直连模式只读 host 并限定为本机或 APP_ORIGIN 同主机
  const rawHost = isTrustProxyEnabled()
    ? (req.headers.get("x-forwarded-host")?.split(",")[0]?.trim() ?? req.headers.get("host"))
    : req.headers.get("host");

  if (rawHost) {
    try {
      const candidate = new URL(`${reqProto}://${rawHost}`);
      const isAllowedHost =
        isTrustProxyEnabled() ||
        LOCAL_HOSTNAMES.has(candidate.hostname.toLowerCase()) ||
        (appOriginUrl !== null && candidate.hostname.toLowerCase() === appOriginUrl.hostname.toLowerCase());
      if (isAllowedHost) {
        allowedOrigins.add(candidate.origin);
      }
    } catch {
      // ignore malformed host header
    }
  }

  const rawHeader = req.headers.get("origin") ?? req.headers.get("referer");
  if (!rawHeader) {
    throw new AppError(403, "FORBIDDEN", "缺少 Origin/Referer 头，已拦截疑似跨站请求（CSRF）");
  }

  let requestOrigin: string;
  try {
    requestOrigin = new URL(rawHeader).origin;
  } catch {
    throw new AppError(403, "FORBIDDEN", "Origin/Referer 格式非法，已拒绝请求");
  }

  if (!allowedOrigins.has(requestOrigin)) {
    throw new AppError(403, "FORBIDDEN", "跨站来源不匹配，已拦截疑似 CSRF 写操作");
  }
}

async function fetchLiveUser(userId: number): Promise<SafeUserDTO | null> {
  await ensureSqlitePragmas();
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      email: true,
      name: true,
      role: true,
      teamId: true,
      team: {
        select: { id: true, code: true, name: true },
      },
    },
  });
  if (!user) return null;
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role as UserRole,
    teamId: user.teamId,
    team: user.team,
  };
}

export interface AuthContext {
  user: SafeUserDTO;
  channel: "bearer" | "cookie";
}

/**
 * 双通道鉴权解析：
 * - 只要存在 Authorization 头，严格仅走 Bearer 通道，失败直接抛 401，绝不静默回退读 Cookie；
 * - 无 Authorization 头时读取 HttpOnly Cookie，写操作强制执行封闭式 CSRF 同源校验；
 * - 验签后实时回表获取最新 role 与 teamId。
 */
export async function getOptionalAuth(
  req: Request,
  options?: { enforceCsrf?: boolean }
): Promise<AuthContext | null> {
  const authHeader = req.headers.get("authorization");

  if (authHeader !== null) {
    const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
    if (!match || !match[1]) {
      throw new AppError(401, "UNAUTHORIZED", "Authorization 头格式须为 Bearer <token>");
    }
    const userId = await verifyAuthToken(match[1].trim());
    const user = await fetchLiveUser(userId);
    if (!user) {
      throw new AppError(401, "UNAUTHORIZED", "关联账号不存在或已被停用");
    }
    return { user, channel: "bearer" };
  }

  const cookieStore = await cookies();
  const cookieToken = cookieStore.get(AUTH_COOKIE_NAME)?.value;
  if (!cookieToken) return null;

  if (options?.enforceCsrf !== false) {
    assertSameOriginForCookieMutation(req);
  }

  const userId = await verifyAuthToken(cookieToken);
  const user = await fetchLiveUser(userId);
  if (!user) {
    throw new AppError(401, "UNAUTHORIZED", "当前会话关联账号已失效，请重新登录");
  }
  return { user, channel: "cookie" };
}

export async function requireAuth(req: Request): Promise<AuthContext> {
  const ctx = await getOptionalAuth(req, { enforceCsrf: true });
  if (!ctx) {
    throw new AppError(401, "UNAUTHORIZED", "请先登录后再执行此操作");
  }
  return ctx;
}

export async function requireAdmin(req: Request): Promise<AuthContext> {
  const ctx = await requireAuth(req);
  if (ctx.user.role !== "ADMIN") {
    throw new AppError(403, "FORBIDDEN", "此操作仅限系统管理员（ADMIN）执行");
  }
  return ctx;
}

/**
 * 供动态 SSR 页面（如 /workspace、/docs）在服务端读取当前登录用户，静默忽略过期 Cookie。
 */
export async function getServerCookieUser(): Promise<SafeUserDTO | null> {
  const cookieStore = await cookies();
  const cookieToken = cookieStore.get(AUTH_COOKIE_NAME)?.value;
  if (!cookieToken) return null;
  try {
    const userId = await verifyAuthToken(cookieToken);
    return await fetchLiveUser(userId);
  } catch {
    return null;
  }
}
