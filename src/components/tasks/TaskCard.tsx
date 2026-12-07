"use client";

import { ArrowLeft, ArrowRight, Pencil, Trash2, User as UserIcon } from "lucide-react";
import { COLUMNS, getDueBadge, PRIORITY_STYLE } from "@/components/tasks/task-utils";
import type { SafeUserDTO, TaskDTO, TaskStatus } from "@/types/api";

interface TaskCardProps {
  task: TaskDTO;
  colIdx: number;
  nowMs: number;
  currentUser: SafeUserDTO;
  isBusy: boolean;
  onEdit: (task: TaskDTO) => void;
  onRequestDelete: (task: TaskDTO) => void;
  onStatusMove: (task: TaskDTO, nextStatus: TaskStatus) => void;
}

export function TaskCard({
  task,
  colIdx,
  nowMs,
  currentUser,
  isBusy,
  onEdit,
  onRequestDelete,
  onStatusMove,
}: TaskCardProps) {
  const col = COLUMNS[colIdx];
  const prio = PRIORITY_STYLE[task.priority];
  const due = getDueBadge(task.dueDate, task.status, nowMs);
  const canEdit =
    currentUser.role === "ADMIN" ||
    task.creatorId === currentUser.id ||
    task.assigneeId === currentUser.id;
  const canDelete = currentUser.role === "ADMIN" || task.creatorId === currentUser.id;

  return (
    <article
      className={`rounded-lg border border-slate-200 bg-white p-4 shadow-2xs transition ${
        isBusy ? "opacity-60" : ""
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className={`rounded border px-1.5 py-0.5 text-[11px] font-medium ${prio.cls}`}>
            {prio.label}
          </span>
          {task.team && (
            <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] text-slate-600">
              {task.team.code}
            </span>
          )}
        </div>

        <div className="flex items-center gap-0.5">
          {canEdit && (
            <button
              type="button"
              disabled={isBusy}
              onClick={() => onEdit(task)}
              aria-label={`编辑任务：${task.title}`}
              className="rounded-md p-1.5 text-slate-500 transition hover:bg-indigo-50 hover:text-indigo-600 disabled:opacity-40"
              title="编辑任务详情"
            >
              <Pencil className="h-3.5 w-3.5" />
            </button>
          )}
          {canDelete && (
            <button
              type="button"
              disabled={isBusy}
              onClick={() => onRequestDelete(task)}
              aria-label={`删除任务：${task.title}`}
              className="rounded-md p-1.5 text-slate-500 transition hover:bg-rose-50 hover:text-rose-600 disabled:opacity-40"
              title="删除任务（仅创建者或管理员）"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      <h3 className="mt-2 text-sm font-semibold text-slate-900">{task.title}</h3>
      {task.description && (
        <p className="mt-1 line-clamp-3 text-xs leading-relaxed text-slate-600">{task.description}</p>
      )}

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 text-[11px]">
        <span className="inline-flex items-center gap-1 text-slate-500">
          <UserIcon className="h-3 w-3" />
          {task.assignee ? task.assignee.name : "未指派"}
        </span>

        {due && (
          <span
            className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-medium ${due.cls}`}
          >
            <due.icon className="h-3 w-3" />
            {due.text}
          </span>
        )}
      </div>

      {canEdit && (
        <div className="mt-2.5 flex items-center justify-between gap-2">
          {colIdx > 0 && col.prevAction ? (
            <button
              type="button"
              disabled={isBusy}
              aria-label={`${col.prevAction}：${task.title}`}
              onClick={() => onStatusMove(task, COLUMNS[colIdx - 1].key)}
              className="inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-1 text-[11px] text-slate-600 transition hover:bg-slate-50 disabled:opacity-50"
            >
              <ArrowLeft className="h-3 w-3" />
              {col.prevAction}
            </button>
          ) : (
            <span />
          )}
          {colIdx < COLUMNS.length - 1 && col.nextAction && (
            <button
              type="button"
              disabled={isBusy}
              aria-label={`${col.nextAction}：${task.title}`}
              onClick={() => onStatusMove(task, COLUMNS[colIdx + 1].key)}
              className="inline-flex items-center gap-1 rounded border border-indigo-200 bg-indigo-50 px-2 py-1 text-[11px] font-medium text-indigo-700 transition hover:bg-indigo-100 disabled:opacity-50"
            >
              {col.nextAction}
              <ArrowRight className="h-3 w-3" />
            </button>
          )}
        </div>
      )}
    </article>
  );
}
