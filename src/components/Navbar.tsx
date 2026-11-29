import Link from "next/link";
import { FlaskConical } from "lucide-react";
import { AuthNavStatus } from "@/components/AuthNavStatus";
import { NavLinks } from "@/components/NavLinks";

/**
 * 纯静态 Server Component 导航骨架（绝不调用 cookies()），确保根布局及首页 `/` 严格保持 SSG (`○ Static`)。
 * 路由高亮与登录状态均拆分为独立微型客户端岛（NavLinks / AuthNavStatus）。
 */
export function Navbar() {
  return (
    <header className="sticky top-0 z-30 border-b border-slate-200/90 bg-white/90 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3 sm:px-6">
        <div className="flex items-center gap-6">
          <Link
            href="/"
            className="flex items-center gap-2 text-lg font-bold tracking-tight text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 text-white shadow-xs">
              <FlaskConical className="h-4 w-4" />
            </span>
            <span>LabFlow</span>
          </Link>

          <NavLinks variant="desktop" />
        </div>

        <AuthNavStatus />
      </div>

      <NavLinks variant="mobile" />
    </header>
  );
}
