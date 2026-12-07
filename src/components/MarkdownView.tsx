import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { safeUrlTransform } from "@/lib/markdown-url";

interface MarkdownViewProps {
  content: string;
  /**
   * 标题降级策略：
   * - "auto"（默认）：仅当正文含一级标题（# ）时统一下移一级，避免正文从 ## 起步时出现 h1->h3 跳级；
   * - "always"：无条件统一下移一级（适用于工作台预览区，外层已有 <h2>）；
   * - "never"：保持原级（仍将正文 # 降为 h2 以确保单页唯一 <h1>）。
   */
  shiftHeadings?: "auto" | "always" | "never";
}

function markdownContainsH1(md: string): boolean {
  const withoutFences = md.replace(/```[\s\S]*?```|~~~[\s\S]*?~~~/g, "");
  return /^#[ \t]+\S/m.test(withoutFences);
}

/**
 * 安全 Markdown 渲染器：
 * - 禁用 rehype-raw，所有原始 HTML 默认转义；
 * - urlTransform 严格拦截 javascript:/data:/反斜杠（含 %5C）/点段归一化与协议相对外链；
 * - 智能标题层级映射，确保文档详情页与工作台预览均满足 WCAG 1.3.1 连续标题层次（无 h1->h3 跳级）且全页唯一 <h1>；
 * - 显式剥离 HAST node 属性避免污染 DOM，宽表格自动套横滑容器避免移动端溢出。
 */
export function MarkdownView({ content, shiftHeadings = "auto" }: MarkdownViewProps) {
  const shouldShift =
    shiftHeadings === "always" || (shiftHeadings === "auto" && markdownContainsH1(content));

  return (
    <div className="md-prose">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        urlTransform={safeUrlTransform}
        components={{
          h1: ({ node, children, ...props }) => {
            void node;
            return <h2 {...props}>{children}</h2>;
          },
          h2: ({ node, children, ...props }) => {
            void node;
            return shouldShift ? <h3 {...props}>{children}</h3> : <h2 {...props}>{children}</h2>;
          },
          h3: ({ node, children, ...props }) => {
            void node;
            return shouldShift ? <h4 {...props}>{children}</h4> : <h3 {...props}>{children}</h3>;
          },
          h4: ({ node, children, ...props }) => {
            void node;
            return shouldShift ? <h5 {...props}>{children}</h5> : <h4 {...props}>{children}</h4>;
          },
          h5: ({ node, children, ...props }) => {
            void node;
            return shouldShift ? <h6 {...props}>{children}</h6> : <h5 {...props}>{children}</h5>;
          },
          h6: ({ node, children, ...props }) => {
            void node;
            return <h6 {...props}>{children}</h6>;
          },
          table: ({ node, children, ...props }) => {
            void node;
            return (
              <div className="my-4 overflow-x-auto">
                <table {...props}>{children}</table>
              </div>
            );
          },
          a: ({ node, href, children, ...props }) => {
            void node;
            const isExternal = href?.startsWith("http://") || href?.startsWith("https://");
            return (
              <a
                href={href || undefined}
                target={isExternal ? "_blank" : undefined}
                rel={isExternal ? "noopener noreferrer" : undefined}
                className="break-words"
                {...props}
              >
                {children}
              </a>
            );
          },
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}
