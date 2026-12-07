"use client";

import { AlertTriangle, CheckCircle2, Clock, ListTodo } from "lucide-react";
import type { TaskDTO } from "@/types/api";

interface TaskStatsBarProps {
  tasks: TaskDTO[];
  totalCount: number | null;
  nowMs: number;
}

export function TaskStatsBar({ tasks, totalCount, nowMs }: TaskStatsBarProps) {
  const visibleTotal = tasks.length;
  const inProgress = tasks.filter((t) => t.status === "IN_PROGRESS").length;
  const done = tasks.filter((t) => t.status === "DONE").length;
  const overdue = tasks.filter((t) => {
    if (t.status === "DONE" || !t.dueDate) return false;
    const ms = new Date(t.dueDate).getTime();
    return !Number.isNaN(ms) && ms < nowMs;
  }).length;
  const completionPct = visibleTotal > 0 ? Math.round((done / visibleTotal) * 100) : 0;

  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-2xs">
        <div className="flex items-center justify-between text-xs font-medium text-slate-500">
          <span>当前视图任务</span>
          <ListTodo className="h-4 w-4 text-indigo-500" />
        </div>
        <div className="mt-1 flex items-baseline gap-2">
          <span className="text-2xl font-bold text-slate-900">{visibleTotal}</span>
          {totalCount !== null && totalCount > visibleTotal && (
            <span className="text-xs text-slate-500">/ 共 {totalCount} 条</span>
          )}
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-2xs">
        <div className="flex items-center justify-between text-xs font-medium text-slate-500">
          <span>进行中</span>
          <Clock className="h-4 w-4 text-amber-500" />
        </div>
        <div className="mt-1 text-2xl font-bold text-amber-700">{inProgress}</div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-2xs">
        <div className="flex items-center justify-between text-xs font-medium text-slate-500">
          <span>已逾期未完成</span>
          <AlertTriangle className="h-4 w-4 text-rose-500" />
        </div>
        <div className={`mt-1 text-2xl font-bold ${overdue > 0 ? "text-rose-600" : "text-slate-900"}`}>
          {overdue}
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-2xs">
        <div className="flex items-center justify-between text-xs font-medium text-slate-500">
          <span>完成率</span>
          <CheckCircle2 className="h-4 w-4 text-emerald-500" />
        </div>
        <div className="mt-1 flex items-baseline justify-between">
          <span className="text-2xl font-bold text-emerald-700">{completionPct}%</span>
          <span className="text-xs text-slate-500">
            {done} / {visibleTotal}
          </span>
        </div>
        <div
          className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-100"
          role="progressbar"
          aria-label="当前视图任务完成率"
          aria-valuenow={completionPct}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <div
            className="h-full rounded-full bg-emerald-500 transition-all duration-300"
            style={{ width: `${completionPct}%` }}
          />
        </div>
      </div>
    </div>
  );
}
