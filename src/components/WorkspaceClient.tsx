"use client";

import { navigateTabs } from "@/components/tab-navigation";
import { fetchList } from "@/lib/fetch-list";

import { Suspense, useCallback, useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { BookOpen, FolderKanban, Users } from "lucide-react";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { DocEditor } from "@/components/DocEditor";
import { TaskBoard } from "@/components/TaskBoard";
import { TeamManager } from "@/components/TeamManager";
import type { SafeUserDTO, TeamDTO } from "@/types/api";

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
  const [docWriting, setDocWriting] = useState(false);
  const [docDirty, setDocDirty] = useState(false);
  const [pendingTab, setPendingTab] = useState<WorkspaceTab | null>(null);

  const loadTeams = useCallback(async () => {
    setLoadingTeams(true);
    setTeamsError(null);
    try {
      const json = await fetchList<TeamDTO>("/api/v1/teams");
      if (!json.ok) {
        setTeamsError(json.error.message);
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
    fetchList<TeamDTO>("/api/v1/teams")
      .then((json) => {
        if (!active) return;
        if (!json.ok) {
          setTeamsError(json.error.message);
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

  function navigateTab(nextTab: WorkspaceTab) {
    const sp = new URLSearchParams(searchParams.toString());
    if (nextTab === "tasks") {
      sp.delete("tab");
    } else {
      sp.set("tab", nextTab);
    }
    const qs = sp.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  }

  function handleSelectTab(nextTab: WorkspaceTab) {
    if (docWriting || nextTab === activeTab) return;
    if (activeTab === "docs" && docDirty) {
      setPendingTab(nextTab);
      return;
    }
    navigateTab(nextTab);
  }

  function confirmLeaveDirtyDocs() {
    const target = pendingTab;
    setPendingTab(null);
    setDocDirty(false);
    if (target && !docWriting) {
      navigateTab(target);
    }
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

        {/* 切换标签（与 URL ?tab= 同步，刷新后可保留位置，窄屏不折行） */}
        <div
          role="tablist"
          onKeyDown={navigateTabs}
          aria-label="工作台功能切换"
          className="grid w-full grid-cols-3 rounded-lg bg-slate-100 p-1 text-xs font-medium sm:inline-flex sm:w-auto sm:text-sm"
        >
          <button
            id="ws-tab-tasks"
            disabled={docWriting}
            type="button"
            role="tab"
            tabIndex={activeTab === "tasks" ? 0 : -1}
            aria-selected={activeTab === "tasks"}
            aria-controls="ws-panel-tasks"
            onClick={() => handleSelectTab("tasks")}
            className={`inline-flex items-center justify-center gap-1 rounded-md px-1.5 py-1.5 whitespace-nowrap transition sm:gap-1.5 sm:px-3 ${
              activeTab === "tasks"
                ? "bg-white text-indigo-700 shadow-2xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <FolderKanban className="hidden h-4 w-4 shrink-0 sm:inline" />
            <span>任务看板</span>
          </button>
          <button
            id="ws-tab-teams"
            disabled={docWriting}
            type="button"
            role="tab"
            tabIndex={activeTab === "teams" ? 0 : -1}
            aria-selected={activeTab === "teams"}
            aria-controls="ws-panel-teams"
            onClick={() => handleSelectTab("teams")}
            className={`inline-flex items-center justify-center gap-1 rounded-md px-1.5 py-1.5 whitespace-nowrap transition sm:gap-1.5 sm:px-3 ${
              activeTab === "teams"
                ? "bg-white text-indigo-700 shadow-2xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <Users className="hidden h-4 w-4 shrink-0 sm:inline" />
            <span>课题组管理</span>
          </button>
          <button
            id="ws-tab-docs"
            type="button"
            role="tab"
            tabIndex={activeTab === "docs" ? 0 : -1}
            aria-selected={activeTab === "docs"}
            aria-controls="ws-panel-docs"
            onClick={() => handleSelectTab("docs")}
            className={`inline-flex items-center justify-center gap-1 rounded-md px-1.5 py-1.5 whitespace-nowrap transition sm:gap-1.5 sm:px-3 ${
              activeTab === "docs"
                ? "bg-white text-indigo-700 shadow-2xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <BookOpen className="hidden h-4 w-4 shrink-0 sm:inline" />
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

      <div id="ws-panel-tasks" role="tabpanel" aria-labelledby="ws-tab-tasks" hidden={activeTab !== "tasks"}>
        {activeTab === "tasks" && (
          <TaskBoard currentUser={currentUser} teams={teams} />
        )}
      </div>
      <div id="ws-panel-teams" role="tabpanel" aria-labelledby="ws-tab-teams" hidden={activeTab !== "teams"}>
        {activeTab === "teams" && (
          <TeamManager
            currentUser={currentUser}
            teams={teams}
            loadingTeams={loadingTeams}
            onTeamsChange={loadTeams}
          />
        )}
      </div>
      <div id="ws-panel-docs" role="tabpanel" aria-labelledby="ws-tab-docs" hidden={activeTab !== "docs"}>
        {activeTab === "docs" && (
          <DocEditor
            currentUser={currentUser}
            teams={teams}
            onDirtyChange={setDocDirty}
            onWritingChange={setDocWriting}
          />
        )}
      </div>

      <ConfirmDialog
        open={pendingTab !== null}
        title="放弃当前未保存文档草稿？"
        description="知识文档编辑器中仍有未保存的修改，切换工作台标签后这些改动将丢失。"
        confirmLabel="放弃并切换"
        cancelLabel="留在此页"
        tone="warning"
        onConfirm={confirmLeaveDirtyDocs}
        onCancel={() => setPendingTab(null)}
      />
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
