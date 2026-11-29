/**
 * 严格链接协议白名单：
 * - 允许相对路径（单斜杠 / 开头，但严格拦截 //evil.com 协议相对外链）、页内锚点 #
 * - 允许 http:、https:、mailto:
 * - 拦截 javascript:、vbscript:、data: 等一切协议注入
 */
export function safeUrlTransform(url: string): string {
  const trimmed = url.trim();
  if (!trimmed) return "";
  if (trimmed.startsWith("#")) {
    return trimmed;
  }
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) {
    return trimmed;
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
