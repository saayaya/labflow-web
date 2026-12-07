"use client";

import { useEffect } from "react";
import Link from "next/link";
import { AlertTriangle, Home, RefreshCw } from "lucide-react";

interface ErrorBoundaryProps {
  error: Error & { digest?: string };
  reset: () => void;
}

export default function GlobalErrorPage({ error, reset }: ErrorBoundaryProps) {
  useEffect(() => {
    console.error("[LabFlow UI ErrorBoundary]", error);
  }, [error]);

  return (
    <div className="mx-auto max-w-lg rounded-2xl border border-rose-200 bg-white px-6 py-12 text-center shadow-xs">
      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-rose-50 text-rose-600">
        <AlertTriangle className="h-6 w-6" />
      </div>
      <p className="mt-4 font-mono text-xs font-semibold tracking-wider text-rose-600">
        RUNTIME ERROR
      </p>
      <h1 className="mt-2 text-2xl font-bold text-slate-900">页面渲染时遇到异常</h1>
      <p className="mt-2 text-sm text-slate-600">
        服务端或网络暂时不可用，请重试加载；若问题持续，请检查后端日志与环境变量配置。
      </p>
      {error.digest && (
        <p className="mt-2 font-mono text-xs text-slate-500">错误追踪编号：{error.digest}</p>
      )}
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        <button
          type="button"
          onClick={reset}
          className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-indigo-700"
        >
          <RefreshCw className="h-4 w-4" />
          重新尝试
        </button>
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
        >
          <Home className="h-4 w-4" />
          返回首页
        </Link>
      </div>
    </div>
  );
}
