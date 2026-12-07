/**
 * 纯函数安全核心模块（无 server-only / next/headers 依赖），
 * 供 auth.ts、api-response.ts 与 Node 原生单元测试共享，确保所有核心防线可独立单测。
 */

const LOCAL_HOSTNAMES = new Set(["localhost", "127.0.0.1", "[::1]"]);
const WEAK_SECRET_RE = /replace-with|changeme|dev-secret|example/i;

export interface SecurityEnv {
  NODE_ENV?: string;
  CI?: string;
  TRUST_PROXY?: string;
  APP_ORIGIN?: string;
  COOKIE_SECURE?: string;
  __NEXT_EXPERIMENTAL_HTTPS?: string;
}

export interface SecretValidationResult {
  ok: true;
  warnDevPlaceholder: boolean;
}

export function validateJwtSecretStrength(
  rawSecret: string | undefined,
  env: SecurityEnv = process.env
): SecretValidationResult {
  const secret = rawSecret?.trim();
  if (!secret || secret.length < 32) {
    throw new Error(
      "FATAL: 环境变量 JWT_SECRET 缺失或长度小于 32 位，拒绝使用不安全的默认密钥。"
    );
  }

  const isProd = env.NODE_ENV === "production";
  const isCi = env.CI === "true";
  const hasWeakWord =
    WEAK_SECRET_RE.test(secret) ||
    /^secret/i.test(secret) ||
    (!isCi && /^ci-ephemeral-secret/i.test(secret));
  const lowEntropy = new Set(secret).size < 12;

  if (hasWeakWord || (isProd && lowEntropy)) {
    if (isProd) {
      throw new Error(
        "FATAL: 生产环境严禁使用占位、公开 CI 或低熵 JWT_SECRET，请使用高熵随机字符串（>=32 位且至少 12 种字符）。"
      );
    }
    return { ok: true, warnDevPlaceholder: true };
  }

  return { ok: true, warnDevPlaceholder: false };
}

/**
 * 推导当前请求的真实传输协议（http / https）：
 * - 仅在 TRUST_PROXY=true 时读取 x-forwarded-proto 最右端可信反代段；
 * - 直连模式下绝不信任 Next.js 16 依据 X-Forwarded-Proto 自动改写的 req.url 协议，
 *   防止客户端伪造 X-Forwarded-Proto: https 污染 Secure Cookie 或扩大 CSRF 白名单。
 */
export function resolveRequestProtocol(
  req?: Request,
  env: SecurityEnv = process.env
): "http" | "https" {
  if (req && env.TRUST_PROXY === "true") {
    const forwardedProto = req.headers
      .get("x-forwarded-proto")
      ?.split(",")
      .at(-1)
      ?.trim()
      .toLowerCase();
    if (forwardedProto === "https") return "https";
    if (forwardedProto === "http") return "http";
  }

  if (env.__NEXT_EXPERIMENTAL_HTTPS === "1") {
    return "https";
  }

  return "http";
}

export function computeShouldUseSecureCookie(
  req?: Request,
  env: SecurityEnv = process.env
): boolean {
  if (resolveRequestProtocol(req, env) === "https") return true;
  if (env.COOKIE_SECURE === "true") return true;
  if (env.APP_ORIGIN?.toLowerCase().startsWith("https://")) return true;
  return false;
}

/**
 * 构造封闭式 CSRF 同源校验白名单：
 * - 一旦显式配置了非本机 APP_ORIGIN，白名单独占该权威源，绝不混入 req.url.origin 或 Host 头；
 * - 本地开发/验收模式下，仅允许同端口的本机回环源（localhost / 127.0.0.1 / [::1]）及受信任协议。
 */
export function resolveAllowedCsrfOrigins(
  req: Request,
  env: SecurityEnv = process.env
): Set<string> {
  const allowedOrigins = new Set<string>();
  const reqProto = resolveRequestProtocol(req, env);

  let appOriginUrl: URL | null = null;
  if (env.APP_ORIGIN) {
    try {
      appOriginUrl = new URL(env.APP_ORIGIN);
      allowedOrigins.add(appOriginUrl.origin);
    } catch {
      // ignore invalid APP_ORIGIN
    }
  }

  const isLocalDeployment =
    appOriginUrl === null || LOCAL_HOSTNAMES.has(appOriginUrl.hostname.toLowerCase());

  // 生产显式配置非本机 APP_ORIGIN 时，严格独占白名单，绝不放行 req.url.origin 或 Host
  if (!isLocalDeployment) {
    return allowedOrigins;
  }

  let reqUrlObj: URL | null = null;
  try {
    reqUrlObj = new URL(req.url);
    if (LOCAL_HOSTNAMES.has(reqUrlObj.hostname.toLowerCase())) {
      const localOrigin = `${reqProto}://${reqUrlObj.host}`;
      allowedOrigins.add(localOrigin);
    }
  } catch {
    // ignore malformed req.url
  }

  const rawHost = req.headers.get("host")?.trim();
  if (rawHost) {
    try {
      const candidate = new URL(`${reqProto}://${rawHost}`);
      const candidateIsLocal = LOCAL_HOSTNAMES.has(candidate.hostname.toLowerCase());
      const expectedPort = appOriginUrl?.port || reqUrlObj?.port || "";
      const portMatches = !expectedPort || candidate.port === expectedPort;
      if (candidateIsLocal && portMatches) {
        allowedOrigins.add(candidate.origin);
      }
    } catch {
      // ignore malformed host header
    }
  }

  return allowedOrigins;
}

export class PayloadTooLargeError extends Error {
  constructor(message = "请求体过大，单次提交上限为 256KB") {
    super(message);
    this.name = "PayloadTooLargeError";
  }
}

export class InvalidUtf8BodyError extends Error {
  constructor(message = "请求体包含非法 UTF-8 字节序列") {
    super(message);
    this.name = "InvalidUtf8BodyError";
  }
}

/**
 * 流式字节限长读取器：逐块累计 byteLength，超过上限瞬间 cancel 流并抛 PayloadTooLargeError，
 * 根除无 Content-Length 的 Transfer-Encoding: chunked 大请求体 OOM DoS。
 */
export async function readBoundedUtf8Body(req: Request, maxBytes: number): Promise<string> {
  const contentLengthHeader = req.headers.get("content-length");
  if (contentLengthHeader) {
    const declaredBytes = Number(contentLengthHeader);
    if (Number.isFinite(declaredBytes) && declaredBytes > maxBytes) {
      throw new PayloadTooLargeError();
    }
  }

  if (!req.body) {
    return "";
  }

  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;

      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel("Payload exceeds maximum allowed size").catch(() => {});
        throw new PayloadTooLargeError();
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const merged = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }

  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(merged);
  } catch {
    throw new InvalidUtf8BodyError();
  }
}
