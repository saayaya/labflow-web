import Link from "next/link";
import { FlaskConical, FolderKanban, BookOpen, Users } from "lucide-react";
import { AuthNavStatus } from "@/components/AuthNavStatus";

/**
 * 纯静态 Server Component 导航骨架（绝不调用 cookies()），确保根布局及首页 `/` 严格保持 SSG (`○ Static`)。
 */
export function Navbar() {
  return (
    <header className="sticky top-0 z-30 border-b border-slate-200/90 bg-white/90 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3 sm:px-6">
        <div className="flex items-center gap-6">
          <Link
            href="/"
            className="flex items-center gap-2 text-lg font-bold tracking-tight text-slate-900"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 text-white shadow-xs">
              <FlaskConical className="h-4 w-4" />
            </span>
            <span>LabFlow</span>
          </Link>

          <nav aria-label="主导航" className="hidden items-center gap-1 md:flex">
            <Link
              href="/teams"
              className="inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900"
            >
              <Users className="h-4 w-4" />
              课题组
            </Link>
            <Link
              href="/docs"
              className="inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900"
            >
              <BookOpen className="h-4 w-4" />
              知识文档
            </Link>
            <Link
              href="/workspace"
              className="inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900"
            >
              <FolderKanban className="h-4 w-4" />
              协作工作台
            </Link>
          </nav>
        </div>

        <AuthNavStatus />
      </div>

      {/* 移动端紧凑二级导航 */}
      <nav
        aria-label="移动端导航"
        className="flex items-center justify-around border-t border-slate-100 bg-slate-50/70 px-2 py-1.5 text-xs font-medium text-slate-600 md:hidden"
      >
        <Link href="/teams" className="rounded px-2 py-1 hover:bg-white hover:text-indigo-700">
          课题组
        </Link>
        <Link href="/docs" className="rounded px-2 py-1 hover:bg-white hover:text-indigo-700">
          知识文档
        </Link>
        <Link href="/workspace" className="rounded px-2 py-1 hover:bg-white hover:text-indigo-700">
          协作工作台
        </Link>
      </nav>
    </header>
  );
}
