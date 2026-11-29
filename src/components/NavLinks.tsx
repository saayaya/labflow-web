"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BookOpen, FolderKanban, Users } from "lucide-react";

const NAV_ITEMS = [
  { href: "/teams", label: "课题组", icon: Users },
  { href: "/docs", label: "知识文档", icon: BookOpen },
  { href: "/workspace", label: "协作工作台", icon: FolderKanban },
];

export function NavLinks({ variant }: { variant: "desktop" | "mobile" }) {
  const pathname = usePathname();

  if (variant === "mobile") {
    return (
      <nav
        aria-label="移动端导航"
        className="flex items-center justify-around border-t border-slate-100 bg-slate-50/70 px-2 py-1.5 text-xs font-medium text-slate-600 md:hidden"
      >
        {NAV_ITEMS.map(({ href, label }) => {
          const active = pathname === href || pathname.startsWith(`${href}/`);
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? "page" : undefined}
              className={`rounded px-2.5 py-1 transition ${
                active
                  ? "bg-indigo-50 font-semibold text-indigo-700"
                  : "hover:bg-white hover:text-indigo-700"
              }`}
            >
              {label}
            </Link>
          );
        })}
      </nav>
    );
  }

  return (
    <nav aria-label="主导航" className="hidden items-center gap-1 md:flex">
      {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
        const active = pathname === href || pathname.startsWith(`${href}/`);
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500 ${
              active
                ? "bg-indigo-50 text-indigo-700"
                : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
            }`}
          >
            <Icon className="h-4 w-4" />
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
