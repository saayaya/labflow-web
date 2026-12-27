import "server-only";
import { isIP } from "node:net";
import bcrypt from "bcryptjs";
import { SignJWT, jwtVerify, errors as joseErrors } from "jose";
import { cookies } from "next/headers";
import type { NextResponse } from "next/server";
import { ensureSqlitePragmas, prisma } from "@/lib/prisma";
import { AppError } from "@/lib/api-response";
import {
  computeShouldUseSecureCookie,
  resolveAllowedCsrfOrigins,
  validateJwtSecretStrength,
} from "@/lib/security-core";
import { MAX_PRISMA_INT32 } from "@/lib/validators";
import type { SafeUserDTO, UserRole } from "@/types/api";

export const AUTH_COOKIE_NAME = "labflow_token";
const JWT_ISSUER = "labflow-web";
const JWT_AUDIENCE = "labflow-api";
const TOKEN_TTL_SECONDS = 60 * 60 * 24; // 24h
const MUTATION_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

/**
 * 合法的 cost=10 bcrypt 占位哈希，用于账号不存在时执行等耗时校验，防御登录耗时侧信道邮箱枚举。
 */
export const DUMMY_PASSWORD_HASH =
  "$2a$10$CwTycUXWue0Thq9StjUM0uJ8hT8vV7gY/Q1e0wS8vA7y4rP2iH1dK";

let warnedPlaceholderSecret = false;

function getJwtSecretBytes(): Uint8Array {
  const result = validateJwtSecretStrength(process.env.JWT_SECRET, process.env);
  if (result.warnDevPlaceholder && !warnedPlaceholderSecret) {
    warnedPlaceholderSecret = true;
    console.warn(
      "[auth] WARNING: 开发环境正在使用占位或弱 JWT_SECRET，生产构建前请替换为高熵随机密钥。"
    );
  }
  return new TextEncoder().encode(process.env.JWT_SECRET!.trim());
}

/**
 * 推导客户端 IP 标识（供登录/注册限流器使用）：
 * 仅在 TRUST_PROXY=true 时读取最右端可信反代追加的 x-forwarded-for，避免客户端伪造绕过限流。
 */
export function getClientIp(req: Request): string {
  if (process.env.TRUST_PROXY === "true") {
    const xff = req.headers.get("x-forwarded-for");
    const lastHop = xff?.split(",").at(-1)?.trim();
    if (lastHop && isIP(lastHop)) return lastHop;
  }
  if (process.env.LABFLOW_SOCKET_SERVER === "1") {
    const peer = req.headers.get("x-labflow-peer");
    if (peer && isIP(peer)) return peer;
  }
  // next dev / next start 无法取得 socket 地址，不信任请求方自填的转发头。
  return "local-client";
}

function shouldUseSecureCookie(req?: Request): boolean {
  return computeShouldUseSecureCookie(req, process.env);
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
  // 将密钥读取移出 try 块：若生产环境配置错误（缺密钥或弱密钥），显式抛 500 告警而非静默伪装成 401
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
    if (!Number.isSafeInteger(userId) || userId <= 0 || userId > MAX_PRISMA_INT32) {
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
 * 1. 非本机 APP_ORIGIN 独占权威白名单，绝不混入 req.url.origin 或 Host；
 * 2. 本地部署模式仅放行同端口本机回环源；
 * 3. 拒绝缺失 Origin/Referer、拒绝 "null" 源、拒绝非 http/https 协议。
 */
export function assertSameOriginForCookieMutation(req: Request): void {
  if (!MUTATION_METHODS.has(req.method.toUpperCase())) return;

  const allowedOrigins = resolveAllowedCsrfOrigins(req, process.env);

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
