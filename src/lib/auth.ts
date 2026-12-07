import "server-only";
import bcrypt from "bcryptjs";
import { SignJWT, jwtVerify, errors as joseErrors } from "jose";
import { cookies } from "next/headers";
import type { NextResponse } from "next/server";
import { ensureSqlitePragmas, prisma } from "@/lib/prisma";
import { AppError } from "@/lib/api-response";
import type { SafeUserDTO, UserRole } from "@/types/api";

export const AUTH_COOKIE_NAME = "labflow_token";
const JWT_ISSUER = "labflow-web";
const JWT_AUDIENCE = "labflow-api";
const TOKEN_TTL_SECONDS = 60 * 60 * 24; // 24h
const MUTATION_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);
const LOCAL_HOSTNAMES = new Set(["localhost", "127.0.0.1", "[::1]"]);
const WEAK_SECRET_PATTERNS = [/^replace-with-/i, /^changeme/i, /^dev-secret/i, /^secret/i];

/**
 * 合法的 cost=10 bcrypt 占位哈希，用于账号不存在时执行等耗时校验，防御登录耗时侧信道邮箱枚举。
 */
export const DUMMY_PASSWORD_HASH =
  "$2a$10$CwTycUXWue0Thq9StjUM0uJ8hT8vV7gY/Q1e0wS8vA7y4rP2iH1dK";

let warnedPlaceholderSecret = false;

function getJwtSecretBytes(): Uint8Array {
  const secret = process.env.JWT_SECRET?.trim();
  if (!secret || secret.length < 32) {
    throw new Error(
      "FATAL: 环境变量 JWT_SECRET 缺失或长度小于 32 位，拒绝使用不安全的默认密钥。"
    );
  }
  const isPlaceholder = WEAK_SECRET_PATTERNS.some((re) => re.test(secret));
  if (isPlaceholder) {
    if (process.env.NODE_ENV === "production") {
      throw new Error(
        "FATAL: 生产环境严禁使用占位或弱 JWT_SECRET，请使用高熵随机字符串（>=32 位）。"
      );
    }
    if (!warnedPlaceholderSecret) {
      warnedPlaceholderSecret = true;
      console.warn(
        "[auth] WARNING: 开发环境正在使用 .env.example 占位 JWT_SECRET，生产构建前请替换。"
      );
    }
  }
  return new TextEncoder().encode(secret);
}

function isTrustProxyEnabled(): boolean {
  return process.env.TRUST_PROXY === "true";
}

/**
 * 推导客户端 IP 标识（供登录/注册限流器使用）：
 * 仅在 TRUST_PROXY=true 时读取最右端可信反代追加的 x-forwarded-for，避免客户端伪造绕过限流。
 */
export function getClientIp(req: Request): string {
  if (isTrustProxyEnabled()) {
    const xff = req.headers.get("x-forwarded-for");
    const lastHop = xff?.split(",").at(-1)?.trim();
    if (lastHop) return lastHop;
    const realIp = req.headers.get("x-real-ip")?.trim();
    if (realIp) return realIp;
  }
  return "local-client";
}

/**
 * 推导当前请求的真实传输协议（http / https）：
 * - 仅在 TRUST_PROXY=true 时读取 x-forwarded-proto 最右端可信反代段；
 * - 否则仅依据 req.url 实际协议。
 */
function getRequestProtocol(req?: Request): "http" | "https" {
  if (req) {
    if (isTrustProxyEnabled()) {
      const forwardedProto = req.headers
        .get("x-forwarded-proto")
        ?.split(",")
        .at(-1)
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
  if (process.env.APP_ORIGIN?.toLowerCase().startsWith("https://")) return true;
  return false;
}

export async function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, 10);
}

export async function verifyPassword(plain: string, hash: string): Promise<boolean> {
  return bcrypt.compare(plain, hash);
}

/**
 * 签发瘦身 JWT：Payload 仅存放不可变主键 sub，附带固定 iss/aud，杜绝 24 小时脏权限窗口。
 */
export async function signAuthToken(userId: number): Promise<string> {
  return new SignJWT({})
    .setProtectedHeader({ alg: "HS256" })
    .setIssuer(JWT_ISSUER)
    .setAudience(JWT_AUDIENCE)
    .setSubject(String(userId))
    .setIssuedAt()
    .setExpirationTime(`${TOKEN_TTL_SECONDS}s`)
    .sign(getJwtSecretBytes());
}

export async function verifyAuthToken(token: string): Promise<number> {
  // 将密钥读取移出 try 块：若生产环境配置错误（缺密钥或占位密钥），显式抛 500 告警而非静默伪装成 401
  const secretBytes = getJwtSecretBytes();
  try {
    const { payload } = await jwtVerify(token, secretBytes, {
      algorithms: ["HS256"],
      issuer: JWT_ISSUER,
      audience: JWT_AUDIENCE,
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
 * 封闭式 CSRF 同源校验：
 * 1. 显式配置的 APP_ORIGIN 始终为权威白名单；若 APP_ORIGIN 为非本机域名，绝不允许通过反代头扩大白名单；
 * 2. 本地验收/开发场景下支持同端口本机 Host（localhost / 127.0.0.1），拒绝跨端口或其他主机；
 * 3. 拒绝缺失 Origin/Referer、拒绝 "null" 源、拒绝非 http/https 协议。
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

  let reqUrlObj: URL | null = null;
  try {
    reqUrlObj = new URL(req.url);
    allowedOrigins.add(reqUrlObj.origin);
  } catch {
    // ignore malformed req.url
  }

  // 仅当未配置非本机 APP_ORIGIN 时，允许匹配当前服务监听的本机 Host（兼顾 localhost 与 127.0.0.1 同端口互访）
  const isLocalDeployment =
    appOriginUrl === null || LOCAL_HOSTNAMES.has(appOriginUrl.hostname.toLowerCase());
  const rawHost = req.headers.get("host")?.trim();

  if (isLocalDeployment && rawHost) {
    try {
      const candidate = new URL(`${reqProto}://${rawHost}`);
      const candidateIsLocal = LOCAL_HOSTNAMES.has(candidate.hostname.toLowerCase());
      const expectedPort = reqUrlObj?.port ?? appOriginUrl?.port ?? "";
      const portMatches = !expectedPort || candidate.port === expectedPort;
      if (candidateIsLocal && portMatches) {
        allowedOrigins.add(candidate.origin);
      }
    } catch {
      // ignore malformed host header
    }
  }

  const rawHeader = req.headers.get("origin") ?? req.headers.get("referer");
  if (!rawHeader || rawHeader.trim().toLowerCase() === "null") {
    throw new AppError(403, "FORBIDDEN", "缺少合法 Origin/Referer 头，已拦截疑似跨站请求（CSRF）");
  }

  let parsedOrigin: URL;
  try {
    parsedOrigin = new URL(rawHeader);
  } catch {
    throw new AppError(403, "FORBIDDEN", "Origin/Referer 格式非法，已拒绝请求");
  }

  if (parsedOrigin.protocol !== "http:" && parsedOrigin.protocol !== "https:") {
    throw new AppError(403, "FORBIDDEN", "Origin 协议非法，已拦截跨站请求");
  }

  if (!allowedOrigins.has(parsedOrigin.origin)) {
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
 * - ignoreInvalidCookie 仅用于公开只读文档接口：过期 Cookie 按未登录访客降级（仍保证 Bearer 严格 401）。
 */
export async function getOptionalAuth(
  req: Request,
  options?: { enforceCsrf?: boolean; ignoreInvalidCookie?: boolean }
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

  try {
    const userId = await verifyAuthToken(cookieToken);
    const user = await fetchLiveUser(userId);
    if (!user) {
      if (options?.ignoreInvalidCookie) return null;
      throw new AppError(401, "UNAUTHORIZED", "当前会话关联账号已失效，请重新登录");
    }
    return { user, channel: "cookie" };
  } catch (err) {
    if (options?.ignoreInvalidCookie && err instanceof AppError && err.status === 401) {
      return null;
    }
    throw err;
  }
}

export async function requireAuth(req: Request): Promise<AuthContext> {
  const ctx = await getOptionalAuth(req, { enforceCsrf: true, ignoreInvalidCookie: false });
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
 * 供动态 SSR 页面（如 /workspace、/docs）在服务端读取当前登录用户，仅忽略客户端 401 令牌过期，不吞配置异常。
 */
export async function getServerCookieUser(): Promise<SafeUserDTO | null> {
  const cookieStore = await cookies();
  const cookieToken = cookieStore.get(AUTH_COOKIE_NAME)?.value;
  if (!cookieToken) return null;
  try {
    const userId = await verifyAuthToken(cookieToken);
    return await fetchLiveUser(userId);
  } catch (err) {
    if (err instanceof AppError && err.status === 401) {
      return null;
    }
    throw err;
  }
}
