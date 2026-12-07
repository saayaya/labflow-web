"use client";

import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { safeIsoFromLocalInput, toLocalDatetimeInput } from "@/components/tasks/task-utils";
import type { ApiResponse, SafeUserDTO, TaskDTO, TaskPriority, TaskStatus } from "@/types/api";

interface TaskEditModalProps {
  task: TaskDTO;
  members: SafeUserDTO[];
  onSaved: (task: TaskDTO) => Promise<void>;
  onClose: () => void;
}

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function TaskEditModal({ task, members, onSaved, onClose }: TaskEditModalProps) {
  const [title, setTitle] = useState(task.title);
  const [description, setDescription] = useState(task.description);
  const [status, setStatus] = useState<TaskStatus>(task.status);
  const [priority, setPriority] = useState<TaskPriority>(task.priority);
  const [dueDate, setDueDate] = useState(() => toLocalDatetimeInput(task.dueDate));
  const [assigneeId, setAssigneeId] = useState(task.assigneeId ? String(task.assigneeId) : "");
  const [saving, setSaving] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  const modalRef = useRef<HTMLFormElement | null>(null);
  const titleInputRef = useRef<HTMLInputElement | null>(null);
  const prevFocusRef = useRef<HTMLElement | null>(null);

  const selectableAssignees = members.filter((m) => m.teamId === task.teamId);
  const fallbackAssignee =
    task.assignee && !selectableAssignees.some((m) => m.id === task.assignee?.id)
      ? task.assignee
      : null;

  useEffect(() => {
    prevFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    titleInputRef.current?.focus();

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        if (!saving) {
          e.preventDefault();
          onClose();
        }
        return;
      }
      if (e.key === "Tab" && modalRef.current) {
        const focusables = Array.from(
          modalRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
        );
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    }

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = prevOverflow;
      prevFocusRef.current?.focus();
    };
  }, [saving, onClose]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmedTitle = title.trim();
    if (trimmedTitle.length < 2) {
      setEditError("任务标题至少需要 2 个非空白字符");
      return;
    }

    const parsedDue = safeIsoFromLocalInput(dueDate);
    if (!parsedDue.ok) {
      setEditError("截止时间格式无效，请重新选择");
      return;
    }

    setSaving(true);
    setEditError(null);
    try {
      const res = await fetch(`/api/v1/tasks/${task.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          title: trimmedTitle,
          description: description.trim(),
          status,
          priority,
          dueDate: parsedDue.value,
          assigneeId: assigneeId ? Number(assigneeId) : null,
        }),
      });
      const json = (await res.json()) as ApiResponse<TaskDTO>;
      if (!res.ok || !json.ok) {
        setEditError(!json.ok ? json.error.message : "保存任务修改失败");
        return;
      }
      await onSaved(json.data);
    } catch {
      setEditError("网络错误，保存任务失败");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-[1px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !saving) {
          onClose();
        }
      }}
    >
      <form
        ref={modalRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="edit-task-heading"
        onSubmit={handleSubmit}
        className="max-h-[90vh] w-full max-w-lg space-y-4 overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-xl"
      >
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <h2 id="edit-task-heading" className="text-base font-bold text-slate-900">
            编辑任务 #{task.id}
          </h2>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="rounded-md p-1.5 text-slate-500 transition hover:bg-slate-100 hover:text-slate-800 disabled:opacity-40"
            aria-label="关闭弹窗"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {editError && (
          <div
            role="alert"
            className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2 text-sm text-rose-700"
          >
            {editError}
          </div>
        )}

        <div className="grid gap-3.5 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label htmlFor="edit-task-title" className="mb-1 block text-xs font-semibold text-slate-700">
              任务标题 *
            </label>
            <input
              ref={titleInputRef}
              id="edit-task-title"
              type="text"
              required
              minLength={2}
              maxLength={120}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
            />
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="edit-task-desc" className="mb-1 block text-xs font-semibold text-slate-700">
              任务说明
            </label>
            <textarea
              id="edit-task-desc"
              rows={3}
              maxLength={2000}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
            />
          </div>

          <div>
            <label htmlFor="edit-task-status" className="mb-1 block text-xs font-semibold text-slate-700">
              状态
            </label>
            <select
              id="edit-task-status"
              value={status}
              onChange={(e) => setStatus(e.target.value as TaskStatus)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              <option value="TODO">待办 (TODO)</option>
              <option value="IN_PROGRESS">进行中 (IN_PROGRESS)</option>
              <option value="DONE">已完成 (DONE)</option>
            </select>
          </div>

          <div>
            <label htmlFor="edit-task-priority" className="mb-1 block text-xs font-semibold text-slate-700">
              优先级
            </label>
            <select
              id="edit-task-priority"
              value={priority}
              onChange={(e) => setPriority(e.target.value as TaskPriority)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              <option value="HIGH">高优先级 (HIGH)</option>
              <option value="MEDIUM">中优先级 (MEDIUM)</option>
              <option value="LOW">低优先级 (LOW)</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="edit-task-assignee"
              className="mb-1 block text-xs font-semibold text-slate-700"
            >
              负责人（同组成员）
            </label>
            <select
              id="edit-task-assignee"
              value={assigneeId}
              onChange={(e) => setAssigneeId(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              <option value="">暂不指派</option>
              {fallbackAssignee && (
                <option value={fallbackAssignee.id}>{fallbackAssignee.name}</option>
              )}
              {selectableAssignees.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} ({m.role})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="edit-task-due" className="mb-1 block text-xs font-semibold text-slate-700">
              截止时间
            </label>
            <input
              id="edit-task-due"
              type="datetime-local"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
        </div>

        <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            取消
          </button>
          <button
            type="submit"
            disabled={saving}
            className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-60"
          >
            {saving ? "保存中..." : "保存修改"}
          </button>
        </div>
      </form>
    </div>
  );
}
