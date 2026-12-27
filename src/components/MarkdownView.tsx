import type { Root, RootContent } from "mdast";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { safeUrlTransform } from "@/lib/markdown-url";

interface MarkdownViewProps {
  content: string;
  /** 工作台预览区已有 h2，文档详情页已有 h1。 */
  shiftHeadings?: "auto" | "always" | "never";
}

// 在 GFM 解析后修复真实标题节点，代码块、转义文本和表格内容不参与计算。
function normalizeHeadings({ base }: { base: number }) {
  return (root: Root) => {
    const stack: number[] = [];
    function walk(node: Root | RootContent) {
      if (node.type === "heading") {
        while (stack.length && stack[stack.length - 1] >= node.depth) stack.pop();
        stack.push(node.depth);
        node.depth = Math.min(6, base + stack.length) as typeof node.depth;
      }
      if ("children" in node) node.children.forEach(walk);
    }
    walk(root);
  };
}

/**
 * 安全 Markdown 渲染器：
 * - 禁用 rehype-raw，所有原始 HTML 默认转义；
 * - urlTransform 严格拦截 javascript:/data:/反斜杠（含 %5C）/点段归一化与协议相对外链；
 * - 智能标题层级映射，确保文档详情页与工作台预览均满足 WCAG 1.3.1 连续标题层次（无 h1->h3 跳级）且全页唯一 <h1>；
 * - 显式剥离 HAST node 属性避免污染 DOM，宽表格自动套横滑容器避免移动端溢出。
 */
export function MarkdownView({ content, shiftHeadings = "auto" }: MarkdownViewProps) {
  const base = shiftHeadings === "always" ? 2 : 1;
  return (
    <div className="md-prose">
      <ReactMarkdown
        remarkPlugins={[remarkGfm, [normalizeHeadings, { base }]]}
        urlTransform={safeUrlTransform}
        components={{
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
