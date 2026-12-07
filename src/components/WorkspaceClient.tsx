"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { BookOpen, FolderKanban, Users } from "lucide-react";
import { DocEditor } from "@/components/DocEditor";
import { TaskBoard } from "@/components/TaskBoard";
import { TeamManager } from "@/components/TeamManager";
import type { ApiResponse, SafeUserDTO, TeamDTO } from "@/types/api";

interface WorkspaceClientProps {
  currentUser: SafeUserDTO;
}

type WorkspaceTab = "tasks" | "teams" | "docs";

function parseTabParam(raw: string | null): WorkspaceTab {
  if (raw === "teams" || raw === "docs" || raw === "tasks") {
    return raw;
  }
  return "tasks";
}

function WorkspaceInner({ currentUser }: WorkspaceClientProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const activeTab = parseTabParam(searchParams.get("tab"));

  const [teams, setTeams] = useState<TeamDTO[]>([]);
  const [loadingTeams, setLoadingTeams] = useState(true);
  const [teamsError, setTeamsError] = useState<string | null>(null);

  const loadTeams = useCallback(async () => {
    setLoadingTeams(true);
    setTeamsError(null);
    try {
      const res = await fetch("/api/v1/teams", { credentials: "same-origin" });
      const json = (await res.json()) as ApiResponse<TeamDTO[]>;
      if (!res.ok || !json.ok) {
        setTeamsError(!json.ok ? json.error.message : "加载课题组列表失败");
        return;
      }
      setTeams(json.data);
    } catch {
      setTeamsError("网络异常，无法获取课题组数据");
    } finally {
      setLoadingTeams(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetch("/api/v1/teams", { credentials: "same-origin" })
      .then(async (res) => ({
        ok: res.ok,
        json: (await res.json()) as ApiResponse<TeamDTO[]>,
      }))
      .then(({ ok, json }) => {
        if (!active) return;
        if (!ok || !json.ok) {
          setTeamsError(!json.ok ? json.error.message : "加载课题组列表失败");
          return;
        }
        setTeams(json.data);
      })
      .catch(() => {
        if (active) setTeamsError("网络异常，无法获取课题组数据");
      })
      .finally(() => {
        if (active) setLoadingTeams(false);
      });
    return () => {
      active = false;
    };
  }, []);

  function handleSelectTab(nextTab: WorkspaceTab) {
    if (nextTab === activeTab) return;
    const sp = new URLSearchParams(searchParams.toString());
    if (nextTab === "tasks") {
      sp.delete("tab");
    } else {
      sp.set("tab", nextTab);
    }
    const qs = sp.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  }

  return (
    <div className="space-y-6">
      {/* 顶部用户身份与作用域横幅 */}
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-bold text-slate-900">协作工作台</h1>
            <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-700">
              {currentUser.role === "ADMIN" ? "全局管理员 (ADMIN)" : "课题组成员 (MEMBER)"}
            </span>
          </div>
          <p className="mt-1 text-sm text-slate-600">
            欢迎回来，<strong>{currentUser.name}</strong>
            {currentUser.team && (
              <>
                {" "}
                · 当前归属课题组{" "}
                <span className="font-mono text-xs font-semibold text-slate-800">
                  [{currentUser.team.code}] {currentUser.team.name}
                </span>
              </>
            )}
          </p>
        </div>

        {/* 切换标签（与 URL ?tab= 同步，刷新后可保留位置） */}
        <div
          role="tablist"
          aria-label="工作台功能切换"
          className="grid w-full grid-cols-3 rounded-lg bg-slate-100 p-1 text-sm font-medium sm:inline-flex sm:w-auto"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "tasks"}
            onClick={() => handleSelectTab("tasks")}
            className={`inline-flex items-center justify-center gap-1.5 rounded-md px-3 py-1.5 transition ${
              activeTab === "tasks"
                ? "bg-white text-indigo-700 shadow-2xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <FolderKanban className="h-4 w-4 shrink-0" />
            <span>任务看板</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "teams"}
            onClick={() => handleSelectTab("teams")}
            className={`inline-flex items-center justify-center gap-1.5 rounded-md px-3 py-1.5 transition ${
              activeTab === "teams"
                ? "bg-white text-indigo-700 shadow-2xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <Users className="h-4 w-4 shrink-0" />
            <span>课题组管理</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "docs"}
            onClick={() => handleSelectTab("docs")}
            className={`inline-flex items-center justify-center gap-1.5 rounded-md px-3 py-1.5 transition ${
              activeTab === "docs"
                ? "bg-white text-indigo-700 shadow-2xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <BookOpen className="h-4 w-4 shrink-0" />
            <span>知识文档</span>
          </button>
        </div>
      </div>

      {teamsError && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm text-rose-700"
        >
          <span>{teamsError}</span>
          <button
            type="button"
            onClick={() => {
              void loadTeams();
            }}
            className="rounded border border-rose-300 bg-white px-2.5 py-1 text-xs font-medium text-rose-700 hover:bg-rose-100"
          >
            重试
          </button>
        </div>
      )}

      {activeTab === "tasks" && <TaskBoard currentUser={currentUser} teams={teams} />}
      {activeTab === "teams" && (
        <TeamManager
          currentUser={currentUser}
          teams={teams}
          loadingTeams={loadingTeams}
          onTeamsChange={loadTeams}
        />
      )}
      {activeTab === "docs" && <DocEditor currentUser={currentUser} teams={teams} />}
    </div>
  );
}

export function WorkspaceClient({ currentUser }: WorkspaceClientProps) {
  return (
    <Suspense
      fallback={
        <div className="space-y-4">
          <div className="h-24 animate-pulse rounded-2xl border border-slate-200 bg-white" />
          <div className="h-72 animate-pulse rounded-2xl border border-slate-200 bg-white" />
        </div>
      }
    >
      <WorkspaceInner currentUser={currentUser} />
    </Suspense>
  );
}
