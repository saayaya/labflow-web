"use client";

import { Plus, RefreshCw, RotateCcw, Search } from "lucide-react";
import type { SafeUserDTO, TaskPriority, TeamDTO } from "@/types/api";

interface TaskFilterBarProps {
  currentUser: SafeUserDTO;
  teams: TeamDTO[];
  q: string;
  filterTeamId: string;
  filterPriority: "" | TaskPriority;
  mineOnly: boolean;
  overdueOnly: boolean;
  hasActiveFilters: boolean;
  refreshing: boolean;
  showCreate: boolean;
  onQChange: (v: string) => void;
  onTeamChange: (v: string) => void;
  onPriorityChange: (v: "" | TaskPriority) => void;
  onMineOnlyChange: (v: boolean) => void;
  onOverdueOnlyChange: (v: boolean) => void;
  onResetFilters: () => void;
  onToggleCreate: () => void;
}

export function TaskFilterBar({
  currentUser,
  teams,
  q,
  filterTeamId,
  filterPriority,
  mineOnly,
  overdueOnly,
  hasActiveFilters,
  refreshing,
  showCreate,
  onQChange,
  onTeamChange,
  onPriorityChange,
  onMineOnlyChange,
  onOverdueOnlyChange,
  onResetFilters,
  onToggleCreate,
}: TaskFilterBarProps) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
      <div className="flex w-full flex-wrap items-center gap-2.5 sm:w-auto">
        <div className="relative w-full sm:w-auto">
          <label htmlFor="task-search-input" className="sr-only">
            搜索任务标题或描述
          </label>
          <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
          <input
            id="task-search-input"
            type="text"
            value={q}
            onChange={(e) => onQChange(e.target.value)}
            placeholder="搜索任务标题或描述..."
            className="w-full rounded-lg border border-slate-300 py-1.5 pr-3 pl-9 text-sm outline-none focus:border-indigo-500 sm:w-52"
          />
        </div>

        {currentUser.role === "ADMIN" && (
          <select
            aria-label="按课题组筛选"
            value={filterTeamId}
            onChange={(e) => onTeamChange(e.target.value)}
            className="w-full max-w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-700 sm:w-auto"
          >
            <option value="">全部课题组</option>
            {teams.map((t) => (
              <option key={t.id} value={t.id}>
                [{t.code}] {t.name}
              </option>
            ))}
          </select>
        )}

        <select
          aria-label="按优先级筛选"
          value={filterPriority}
          onChange={(e) => onPriorityChange(e.target.value as "" | TaskPriority)}
          className="w-full max-w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-700 sm:w-auto"
        >
          <option value="">全部优先级</option>
          <option value="HIGH">高优先级</option>
          <option value="MEDIUM">中优先级</option>
          <option value="LOW">低优先级</option>
        </select>

        <label className="inline-flex cursor-pointer items-center gap-1.5 text-sm text-slate-700">
          <input
            type="checkbox"
            checked={mineOnly}
            onChange={(e) => onMineOnlyChange(e.target.checked)}
            className="rounded border-slate-300 text-indigo-600"
          />
          仅看与我相关
        </label>

        <label className="inline-flex cursor-pointer items-center gap-1.5 text-sm text-slate-700">
          <input
            type="checkbox"
            checked={overdueOnly}
            onChange={(e) => onOverdueOnlyChange(e.target.checked)}
            className="rounded border-slate-300 text-rose-600"
          />
          仅看已逾期
        </label>

        {hasActiveFilters && (
          <button
            type="button"
            onClick={onResetFilters}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-600 transition hover:border-slate-300 hover:bg-slate-100"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            重置筛选
          </button>
        )}

        {refreshing && (
          <span className="inline-flex items-center gap-1 text-xs text-slate-500">
            <RefreshCw className="h-3.5 w-3.5 animate-spin" />
            同步中…
          </span>
        )}
      </div>

      <button
        type="button"
        onClick={onToggleCreate}
        aria-expanded={showCreate}
        className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-sm font-medium text-white shadow-xs transition hover:bg-indigo-700"
      >
        <Plus className="h-4 w-4" />
        {showCreate ? "收起表单" : "新建任务"}
      </button>
    </div>
  );
}
