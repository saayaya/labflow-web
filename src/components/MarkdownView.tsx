import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { safeUrlTransform } from "@/lib/markdown-url";

interface MarkdownViewProps {
  content: string;
}

/**
 * 安全 Markdown 渲染器：
 * - 禁用 rehype-raw，所有原始 HTML 默认转义；
 * - urlTransform 严格拦截 javascript:/data:/反斜杠（含 %5C）及协议相对外链；
 * - 全级别标题统一下移一级（h1->h2 .. h5/h6->h6），确保文档详情页保持唯一 <h1>；
 * - 显式剥离 HAST node 属性避免污染 DOM，宽表格自动套横滑容器避免移动端溢出。
 */
export function MarkdownView({ content }: MarkdownViewProps) {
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
            return <h3 {...props}>{children}</h3>;
          },
          h3: ({ node, children, ...props }) => {
            void node;
            return <h4 {...props}>{children}</h4>;
          },
          h4: ({ node, children, ...props }) => {
            void node;
            return <h5 {...props}>{children}</h5>;
          },
          h5: ({ node, children, ...props }) => {
            void node;
            return <h6 {...props}>{children}</h6>;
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
