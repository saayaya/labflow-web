"use client";

import { useState } from "react";
import { safeIsoFromLocalInput } from "@/components/tasks/task-utils";
import type { ApiResponse, SafeUserDTO, TaskDTO, TaskPriority, TeamDTO } from "@/types/api";

interface TaskCreateFormProps {
  currentUser: SafeUserDTO;
  teams: TeamDTO[];
  members: SafeUserDTO[];
  onCreated: (task: TaskDTO) => Promise<void>;
  onClose: () => void;
}

export function TaskCreateForm({
  currentUser,
  teams,
  members,
  onCreated,
  onClose,
}: TaskCreateFormProps) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [priority, setPriority] = useState<TaskPriority>("MEDIUM");
  const [dueDateInput, setDueDateInput] = useState("");
  const [targetTeamId, setTargetTeamId] = useState<number>(currentUser.teamId);
  const [assigneeId, setAssigneeId] = useState<string>(String(currentUser.id));
  const [creating, setCreating] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const selectableAssignees = members.filter((m) => m.teamId === targetTeamId);
  const selectedMissingFromList =
    assigneeId === String(currentUser.id) &&
    targetTeamId === currentUser.teamId &&
    !selectableAssignees.some((m) => m.id === currentUser.id);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmedTitle = title.trim();
    if (trimmedTitle.length < 2) {
      setFormError("任务标题至少需要 2 个非空白字符");
      return;
    }

    const parsedDue = safeIsoFromLocalInput(dueDateInput);
    if (!parsedDue.ok) {
      setFormError("截止时间格式无效，请重新选择");
      return;
    }

    setCreating(true);
    setFormError(null);
    try {
      const res = await fetch("/api/v1/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          title: trimmedTitle,
          description: description.trim(),
          priority,
          dueDate: parsedDue.value,
          ...(currentUser.role === "ADMIN" ? { teamId: targetTeamId } : {}),
          assigneeId: assigneeId ? Number(assigneeId) : null,
        }),
      });
      const json = (await res.json()) as ApiResponse<TaskDTO>;
      if (!res.ok || !json.ok) {
        setFormError(!json.ok ? json.error.message : "创建任务失败");
        return;
      }

      setTitle("");
      setDescription("");
      setPriority("MEDIUM");
      setDueDateInput("");
      setTargetTeamId(currentUser.teamId);
      setAssigneeId(String(currentUser.id));
      await onCreated(json.data);
    } catch {
      setFormError("网络错误，创建任务失败");
    } finally {
      setCreating(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="grid gap-4 rounded-xl border border-indigo-200 bg-indigo-50/40 p-5 sm:grid-cols-2"
    >
      {formError && (
        <div
          role="alert"
          className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2 text-sm text-rose-700 sm:col-span-2"
        >
          {formError}
        </div>
      )}

      <div className="sm:col-span-2">
        <label htmlFor="create-task-title" className="mb-1 block text-xs font-semibold text-slate-700">
          任务标题 *
        </label>
        <input
          id="create-task-title"
          type="text"
          required
          minLength={2}
          maxLength={120}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="如：完成实验四 RESTful 契约自测"
          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500"
        />
      </div>

      <div className="sm:col-span-2">
        <label htmlFor="create-task-desc" className="mb-1 block text-xs font-semibold text-slate-700">
          任务说明
        </label>
        <textarea
          id="create-task-desc"
          rows={2}
          maxLength={2000}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="补充验收标准、关键接口或依赖事项..."
          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500"
        />
      </div>

      {currentUser.role === "ADMIN" && (
        <div>
          <label htmlFor="create-task-team" className="mb-1 block text-xs font-semibold text-slate-700">
            所属课题组
          </label>
          <select
            id="create-task-team"
            value={targetTeamId}
            onChange={(e) => {
              const nextId = Number(e.target.value);
              setTargetTeamId(nextId);
              setAssigneeId("");
            }}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
          >
            {teams.map((t) => (
              <option key={t.id} value={t.id}>
                [{t.code}] {t.name}
              </option>
            ))}
          </select>
        </div>
      )}

      <div>
        <label htmlFor="create-task-assignee" className="mb-1 block text-xs font-semibold text-slate-700">
          负责人（同组成员）
        </label>
        <select
          id="create-task-assignee"
          value={assigneeId}
          onChange={(e) => setAssigneeId(e.target.value)}
          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
        >
          <option value="">暂不指派</option>
          {selectedMissingFromList && (
            <option value={currentUser.id}>
              {currentUser.name} ({currentUser.role})
            </option>
          )}
          {selectableAssignees.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name} ({m.role})
            </option>
          ))}
        </select>
      </div>

      <div>
        <label htmlFor="create-task-priority" className="mb-1 block text-xs font-semibold text-slate-700">
          优先级
        </label>
        <select
          id="create-task-priority"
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
        <label htmlFor="create-task-due" className="mb-1 block text-xs font-semibold text-slate-700">
          截止时间
        </label>
        <input
          id="create-task-due"
          type="datetime-local"
          value={dueDateInput}
          onChange={(e) => setDueDateInput(e.target.value)}
          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
        />
      </div>

      <div className="flex justify-end gap-2 sm:col-span-2">
        <button
          type="button"
          onClick={onClose}
          className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm text-slate-700 hover:bg-slate-50"
        >
          取消
        </button>
        <button
          type="submit"
          disabled={creating}
          className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-60"
        >
          {creating ? "创建中..." : "确认创建"}
        </button>
      </div>
    </form>
  );
}
