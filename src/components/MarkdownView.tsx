import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { safeUrlTransform } from "@/lib/markdown-url";

interface MarkdownViewProps {
  content: string;
}

/**
 * 安全 Markdown 渲染器：
 * - 禁用 rehype-raw，所有原始 HTML 默认转义；
 * - urlTransform 严格拦截 javascript:/data:/协议相对外链 //evil.com；
 * - 标题自动降一级（# -> h2, ## -> h3, ### -> h4），确保文档详情页全页保持唯一 <h1> 语义。
 */
export function MarkdownView({ content }: MarkdownViewProps) {
  return (
    <div className="md-prose">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        urlTransform={safeUrlTransform}
        components={{
          h1: ({ children, ...props }) => <h2 {...props}>{children}</h2>,
          h2: ({ children, ...props }) => <h3 {...props}>{children}</h3>,
          h3: ({ children, ...props }) => <h4 {...props}>{children}</h4>,
          a: ({ href, children, ...props }) => {
            const isExternal = href?.startsWith("http://") || href?.startsWith("https://");
            return (
              <a
                href={href || undefined}
                target={isExternal ? "_blank" : undefined}
                rel={isExternal ? "noopener noreferrer" : undefined}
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
