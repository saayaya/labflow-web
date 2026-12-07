/**
 * 共享 URL 与相对路径净化模块（同时服务 MarkdownView 与 LoginForm）：
 * - 防御 WHATWG URL 反斜杠标准化（/\evil.com、/%5Cevil.com）与控制字符剥离绕过；
 * - 防御点段归一化（/.//evil.com、/..//evil.com）折叠出协议相对外链；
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
    const normalized = `${resolved.pathname}${resolved.search}${resolved.hash}`;
    // 点段折叠后置断言：拦截 /.//evil.com 或 /..//evil.com 归一化出 //evil.com
    if (
      !resolved.pathname.startsWith("/") ||
      resolved.pathname.startsWith("//") ||
      UNSAFE_PATH_CHARS.test(normalized)
    ) {
      return null;
    }
    // 二次解析验证：确保直接赋给浏览器导航时绝不逃逸同源
    const verified = new URL(normalized, SENTINEL_ORIGIN);
    if (verified.origin !== SENTINEL_ORIGIN) {
      return null;
    }
    return normalized;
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
      // 返回规范化小写协议 href，保证外链识别与 rel="noopener noreferrer" 稳定生效
      return parsed.href;
    }
    return "";
  } catch {
    return "";
  }
}
