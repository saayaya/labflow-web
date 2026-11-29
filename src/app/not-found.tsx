import Link from "next/link";
import { ArrowLeft, FileQuestion } from "lucide-react";

export default function NotFoundPage() {
  return (
    <div className="mx-auto max-w-lg rounded-2xl border border-slate-200 bg-white px-6 py-12 text-center shadow-xs">
      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-indigo-50 text-indigo-600">
        <FileQuestion className="h-6 w-6" />
      </div>
      <p className="mt-4 font-mono text-xs font-semibold tracking-wider text-indigo-600">
        404 NOT FOUND
      </p>
      <h1 className="mt-2 text-2xl font-bold text-slate-900">未找到请求的页面或文档</h1>
      <p className="mt-2 text-sm text-slate-600">
        该地址可能已被删除，或文档标识（slug）拼写有误。
      </p>
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"
        >
          <ArrowLeft className="h-4 w-4" />
          返回首页
        </Link>
        <Link
          href="/docs"
          className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          浏览知识文档
        </Link>
      </div>
    </div>
  );
}
