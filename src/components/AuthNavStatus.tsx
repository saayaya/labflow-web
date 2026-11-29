"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { LogIn, LogOut, User as UserIcon } from "lucide-react";
import type { ApiResponse, SafeUserDTO } from "@/types/api";

export function AuthNavStatus() {
  const router = useRouter();
  const [user, setUser] = useState<SafeUserDTO | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch("/api/v1/auth/me", { credentials: "same-origin" })
      .then((res) => (res.ok ? res.json() : null))
      .then((body: ApiResponse<SafeUserDTO> | null) => {
        if (!active) return;
        if (body && body.ok) {
          setUser(body.data);
        } else {
          setUser(null);
        }
      })
      .catch(() => {
        if (active) setUser(null);
      })
      .finally(() => {
        if (active) setLoaded(true);
      });
    return () => {
      active = false;
    };
  }, []);

  async function handleLogout() {
    setLoggingOut(true);
    setLogoutError(null);
    try {
      const res = await fetch("/api/v1/auth/logout", {
        method: "POST",
        credentials: "same-origin",
      });
      if (!res.ok) {
        setLogoutError("退出失败，请重试");
        return;
      }
      setUser(null);
      router.push("/");
      router.refresh();
    } catch {
      setLogoutError("网络异常，退出失败");
    } finally {
      setLoggingOut(false);
    }
  }

  if (!loaded) {
    return (
      <div className="h-8 w-20 animate-pulse rounded-md bg-slate-200/80" aria-hidden="true" />
    );
  }

  if (!user) {
    return (
      <Link
        href="/login"
        className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-1.5 text-sm font-medium text-white shadow-xs transition hover:bg-indigo-700"
      >
        <LogIn className="h-4 w-4" />
        登录 / 注册
      </Link>
    );
  }

  return (
    <div className="flex items-center gap-2">
      {logoutError && (
        <span className="text-xs font-medium text-rose-600" role="alert">
          {logoutError}
        </span>
      )}
      <Link
        href="/workspace"
        title={`${user.name} (${user.role})`}
        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 transition hover:border-indigo-300 hover:text-indigo-700"
      >
        <UserIcon className="h-4 w-4 shrink-0 text-indigo-600" />
        <span className="max-w-[160px] truncate">{user.name}</span>
        {user.role === "ADMIN" && (
          <span className="rounded bg-indigo-100 px-1.5 py-0.5 text-[11px] font-semibold text-indigo-700">
            ADMIN
          </span>
        )}
      </Link>
      <button
        type="button"
        onClick={handleLogout}
        disabled={loggingOut}
        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm text-slate-600 transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700 disabled:opacity-50"
        title="退出登录"
      >
        <LogOut className="h-4 w-4" />
        <span className="hidden sm:inline">{loggingOut ? "退出中..." : "退出"}</span>
      </button>
    </div>
  );
}
