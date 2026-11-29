"use client";

import { useCallback, useEffect, useState } from "react";
import { BookOpen, FolderKanban, Users } from "lucide-react";
import { DocEditor } from "@/components/DocEditor";
import { TaskBoard } from "@/components/TaskBoard";
import { TeamManager } from "@/components/TeamManager";
import type { ApiResponse, SafeUserDTO, TeamDTO } from "@/types/api";

interface WorkspaceClientProps {
  currentUser: SafeUserDTO;
}

type WorkspaceTab = "tasks" | "teams" | "docs";

export function WorkspaceClient({ currentUser }: WorkspaceClientProps) {
  const [activeTab, setActiveTab] = useState<WorkspaceTab>("tasks");
  const [teams, setTeams] = useState<TeamDTO[]>([]);
  const [teamsError, setTeamsError] = useState<string | null>(null);

  const loadTeams = useCallback(async () => {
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
    }
  }, []);

  useEffect(() => {
    loadTeams();
  }, [loadTeams]);

  return (
    <div className="space-y-6">
      {/* 顶部用户身份与作用域横幅 */}
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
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

        {/* 切换标签 */}
        <div className="inline-flex rounded-lg bg-slate-100 p-1 text-sm font-medium">
          <button
            type="button"
            onClick={() => setActiveTab("tasks")}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 transition ${
              activeTab === "tasks"
                ? "bg-white text-indigo-700 shadow-2xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <FolderKanban className="h-4 w-4" />
            任务看板
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("teams")}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 transition ${
              activeTab === "teams"
                ? "bg-white text-indigo-700 shadow-2xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <Users className="h-4 w-4" />
            课题组管理
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("docs")}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 transition ${
              activeTab === "docs"
                ? "bg-white text-indigo-700 shadow-2xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <BookOpen className="h-4 w-4" />
            知识文档
          </button>
        </div>
      </div>

      {teamsError && (
        <div
          role="alert"
          className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm text-rose-700"
        >
          {teamsError}
        </div>
      )}

      {activeTab === "tasks" && <TaskBoard currentUser={currentUser} teams={teams} />}
      {activeTab === "teams" && (
        <TeamManager currentUser={currentUser} teams={teams} onTeamsChange={loadTeams} />
      )}
      {activeTab === "docs" && <DocEditor currentUser={currentUser} teams={teams} />}
    </div>
  );
}
