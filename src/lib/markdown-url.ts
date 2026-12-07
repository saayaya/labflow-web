/**
 * 共享 URL 与相对路径净化模块（同时服务 MarkdownView 与 LoginForm）：
 * - 防御 WHATWG URL 反斜杠标准化（/\evil.com、/%5Cevil.com）与控制字符剥离绕过；
 * - 防御协议相对外链（//evil.com、/%2Fevil.com）以及 javascript:/data:/vbscript: 协议注入。
 */
const SENTINEL_ORIGIN = "https://labflow.invalid";
const UNSAFE_PATH_CHARS = /[\u0000-\u001f\u007f\\]/;

export function sanitizeRelativePath(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//")) {
    return null;
  }
  if (UNSAFE_PATH_CHARS.test(trimmed)) {
    return null;
  }

  try {
    const decoded = decodeURIComponent(trimmed);
    if (decoded.startsWith("//") || UNSAFE_PATH_CHARS.test(decoded)) {
      return null;
    }
  } catch {
    return null;
  }

  try {
    const resolved = new URL(trimmed, SENTINEL_ORIGIN);
    if (resolved.origin !== SENTINEL_ORIGIN) {
      return null;
    }
    return `${resolved.pathname}${resolved.search}${resolved.hash}`;
  } catch {
    return null;
  }
}

export function sanitizeNextPath(raw: string | null): string {
  if (!raw) return "/workspace";
  return sanitizeRelativePath(raw) ?? "/workspace";
}

export function safeUrlTransform(url: string): string {
  const trimmed = url.trim();
  if (!trimmed || UNSAFE_PATH_CHARS.test(trimmed)) {
    return "";
  }
  if (trimmed.startsWith("#")) {
    return trimmed;
  }
  if (trimmed.startsWith("/")) {
    return sanitizeRelativePath(trimmed) ?? "";
  }
  try {
    const parsed = new URL(trimmed);
    if (
      parsed.protocol === "http:" ||
      parsed.protocol === "https:" ||
      parsed.protocol === "mailto:"
    ) {
      return trimmed;
    }
    return "";
  } catch {
    return "";
  }
}
