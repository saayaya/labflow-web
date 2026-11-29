"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Clock,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  User as UserIcon,
  X,
} from "lucide-react";
import type {
  ApiResponse,
  SafeUserDTO,
  TaskDTO,
  TaskPriority,
  TaskStatus,
  TeamDTO,
} from "@/types/api";

interface TaskBoardProps {
  currentUser: SafeUserDTO;
  teams: TeamDTO[];
}

const COLUMNS: {
  key: TaskStatus;
  label: string;
  badgeClass: string;
  prevAction?: string;
  nextAction?: string;
}[] = [
  {
    key: "TODO",
    label: "待办 (TODO)",
    badgeClass: "bg-slate-100 text-slate-700",
    nextAction: "开始进行",
  },
  {
    key: "IN_PROGRESS",
    label: "进行中 (IN_PROGRESS)",
    badgeClass: "bg-amber-100 text-amber-800",
    prevAction: "移至待办",
    nextAction: "标记完成",
  },
  {
    key: "DONE",
    label: "已完成 (DONE)",
    badgeClass: "bg-emerald-100 text-emerald-800",
    prevAction: "退回进行中",
  },
];

const PRIORITY_STYLE: Record<TaskPriority, { label: string; cls: string }> = {
  HIGH: { label: "高优", cls: "bg-rose-50 text-rose-700 border-rose-200" },
  MEDIUM: { label: "中优", cls: "bg-amber-50 text-amber-700 border-amber-200" },
  LOW: { label: "低优", cls: "bg-slate-50 text-slate-600 border-slate-200" },
};

function toLocalDatetimeInput(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

function getDueBadge(dueDate: string | null, status: TaskStatus) {
  if (!dueDate || status === "DONE") return null;
  const diffMs = new Date(dueDate).getTime() - Date.now();
  if (diffMs < 0) {
    return { text: "已逾期", cls: "bg-rose-100 text-rose-800", icon: AlertTriangle };
  }
  if (diffMs <= 48 * 60 * 60 * 1000) {
    return { text: "48h 内到期", cls: "bg-amber-100 text-amber-800", icon: Clock };
  }
  return {
    text: new Date(dueDate).toLocaleDateString("zh-CN"),
    cls: "bg-slate-100 text-slate-600",
    icon: Clock,
  };
}

export function TaskBoard({ currentUser, teams }: TaskBoardProps) {
  const [tasks, setTasks] = useState<TaskDTO[]>([]);
  const [members, setMembers] = useState<SafeUserDTO[]>([]);
  const [initialLoading, setInitialLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busyTaskId, setBusyTaskId] = useState<number | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // 筛选条件（q 走 300ms 防抖避免频繁闪屏）
  const [q, setQ] = useState("");
  const [debouncedQ, setDebouncedQ] = useState("");
  const [filterPriority, setFilterPriority] = useState<"" | TaskPriority>("");
  const [filterTeamId, setFilterTeamId] = useState<string>("");
  const [mineOnly, setMineOnly] = useState(false);
  const [overdueOnly, setOverdueOnly] = useState(false);

  // 新建表单状态
  const [showCreate, setShowCreate] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [priority, setPriority] = useState<TaskPriority>("MEDIUM");
  const [dueDateInput, setDueDateInput] = useState("");
  const [targetTeamId, setTargetTeamId] = useState<number>(currentUser.teamId);
  const [assigneeId, setAssigneeId] = useState<string>(String(currentUser.id));
  const [creating, setCreating] = useState(false);

  // 编辑弹窗状态
  const [editingTask, setEditingTask] = useState<TaskDTO | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [editStatus, setEditStatus] = useState<TaskStatus>("TODO");
  const [editPriority, setEditPriority] = useState<TaskPriority>("MEDIUM");
  const [editDueDate, setEditDueDate] = useState("");
  const [editAssigneeId, setEditAssigneeId] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const hasLoadedOnceRef = useRef(false);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedQ(q.trim()), 300);
    return () => clearTimeout(timer);
  }, [q]);

  const loadTasks = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    if (!hasLoadedOnceRef.current) {
      setInitialLoading(true);
    } else {
      setRefreshing(true);
    }
    setErrorMsg(null);

    try {
      const sp = new URLSearchParams();
      if (debouncedQ) sp.set("q", debouncedQ);
      if (filterPriority) sp.set("priority", filterPriority);
      if (currentUser.role === "ADMIN" && filterTeamId) sp.set("teamId", filterTeamId);
      if (mineOnly) sp.set("mine", "true");
      if (overdueOnly) sp.set("overdue", "true");

      const query = sp.toString();
      const res = await fetch(query ? `/api/v1/tasks?${query}` : "/api/v1/tasks", {
        credentials: "same-origin",
        signal: controller.signal,
      });
      const json = (await res.json()) as ApiResponse<TaskDTO[]>;
      if (!res.ok || !json.ok) {
        setErrorMsg(!json.ok ? json.error.message : "加载任务失败");
        return;
      }
      setTasks(json.data);
      hasLoadedOnceRef.current = true;
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      setErrorMsg("网络错误，无法加载任务列表");
    } finally {
      if (abortRef.current === controller) {
        setInitialLoading(false);
        setRefreshing(false);
      }
    }
  }, [debouncedQ, filterPriority, filterTeamId, mineOnly, overdueOnly, currentUser.role]);

  useEffect(() => {
    loadTasks();
    return () => {
      abortRef.current?.abort();
    };
  }, [loadTasks]);

  useEffect(() => {
    fetch("/api/v1/users", { credentials: "same-origin" })
      .then((r) => r.json())
      .then((json: ApiResponse<SafeUserDTO[]>) => {
        if (json.ok) setMembers(json.data);
      })
      .catch(() => {});
  }, []);

  const selectableCreateAssignees = members.filter((m) => m.teamId === targetTeamId);
  const selectableEditAssignees = editingTask
    ? members.filter((m) => m.teamId === editingTask.teamId)
    : [];

  function openEditModal(task: TaskDTO) {
    setEditingTask(task);
    setEditTitle(task.title);
    setEditDescription(task.description);
    setEditStatus(task.status);
    setEditPriority(task.priority);
    setEditDueDate(toLocalDatetimeInput(task.dueDate));
    setEditAssigneeId(task.assigneeId ? String(task.assigneeId) : "");
    setErrorMsg(null);
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setCreating(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/v1/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          title,
          description,
          priority,
          dueDate: dueDateInput ? new Date(dueDateInput).toISOString() : null,
          ...(currentUser.role === "ADMIN" ? { teamId: targetTeamId } : {}),
          assigneeId: assigneeId ? Number(assigneeId) : null,
        }),
      });
      const json = (await res.json()) as ApiResponse<TaskDTO>;
      if (!res.ok || !json.ok) {
        setErrorMsg(!json.ok ? json.error.message : "创建任务失败");
        return;
      }
      setTitle("");
      setDescription("");
      setDueDateInput("");
      setShowCreate(false);
      await loadTasks();
    } catch {
      setErrorMsg("网络错误，创建任务失败");
    } finally {
      setCreating(false);
    }
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingTask) return;
    setSavingEdit(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/v1/tasks/${editingTask.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          title: editTitle,
          description: editDescription,
          status: editStatus,
          priority: editPriority,
          dueDate: editDueDate ? new Date(editDueDate).toISOString() : null,
          assigneeId: editAssigneeId ? Number(editAssigneeId) : null,
        }),
      });
      const json = (await res.json()) as ApiResponse<TaskDTO>;
      if (!res.ok || !json.ok) {
        setErrorMsg(!json.ok ? json.error.message : "保存任务修改失败");
        return;
      }
      setEditingTask(null);
      await loadTasks();
    } catch {
      setErrorMsg("网络错误，保存任务失败");
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleStatusMove(task: TaskDTO, nextStatus: TaskStatus) {
    if (busyTaskId === task.id) return;
    setBusyTaskId(task.id);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/v1/tasks/${task.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ status: nextStatus }),
      });
      const json = (await res.json()) as ApiResponse<TaskDTO>;
      if (!res.ok || !json.ok) {
        setErrorMsg(!json.ok ? json.error.message : "更新状态失败");
        return;
      }
      setTasks((prev) => prev.map((t) => (t.id === task.id ? json.data : t)));
    } catch {
      setErrorMsg("网络错误，更新状态失败");
    } finally {
      setBusyTaskId(null);
    }
  }

  async function handleDelete(task: TaskDTO) {
    if (busyTaskId === task.id) return;
    if (!window.confirm(`确认删除任务《${task.title}》吗？删除后不可恢复。`)) return;
    setBusyTaskId(task.id);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/v1/tasks/${task.id}`, {
        method: "DELETE",
        credentials: "same-origin",
      });
      const json = (await res.json()) as ApiResponse<unknown>;
      if (!res.ok || !json.ok) {
        setErrorMsg(!json.ok ? json.error.message : "删除失败");
        return;
      }
      setTasks((prev) => prev.filter((t) => t.id !== task.id));
    } catch {
      setErrorMsg("网络错误，删除任务失败");
    } finally {
      setBusyTaskId(null);
    }
  }

  return (
    <div className="space-y-5">
      {/* 顶部工具栏 */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative">
            <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="搜索任务标题或描述..."
              className="w-48 rounded-lg border border-slate-300 py-1.5 pr-3 pl-9 text-sm outline-none focus:border-indigo-500"
            />
          </div>

          {currentUser.role === "ADMIN" && (
            <select
              aria-label="按课题组筛选"
              value={filterTeamId}
              onChange={(e) => setFilterTeamId(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-700"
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
            onChange={(e) => setFilterPriority(e.target.value as "" | TaskPriority)}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-700"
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
              onChange={(e) => setMineOnly(e.target.checked)}
              className="rounded border-slate-300 text-indigo-600"
            />
            仅看与我相关
          </label>

          <label className="inline-flex cursor-pointer items-center gap-1.5 text-sm text-slate-700">
            <input
              type="checkbox"
              checked={overdueOnly}
              onChange={(e) => setOverdueOnly(e.target.checked)}
              className="rounded border-slate-300 text-rose-600"
            />
            仅看已逾期
          </label>

          {refreshing && (
            <span className="inline-flex items-center gap-1 text-xs text-slate-400">
              <RefreshCw className="h-3.5 w-3.5 animate-spin" />
              同步中…
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={() => setShowCreate((v) => !v)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-sm font-medium text-white shadow-xs transition hover:bg-indigo-700"
        >
          <Plus className="h-4 w-4" />
          {showCreate ? "收起表单" : "新建任务"}
        </button>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm text-rose-700"
        >
          {errorMsg}
        </div>
      )}

      {/* 新建任务抽屉表单 */}
      {showCreate && (
        <form
          onSubmit={handleCreate}
          className="grid gap-4 rounded-xl border border-indigo-200 bg-indigo-50/40 p-5 sm:grid-cols-2"
        >
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-semibold text-slate-700">任务标题 *</label>
            <input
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
            <label className="mb-1 block text-xs font-semibold text-slate-700">任务说明</label>
            <textarea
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
              <label className="mb-1 block text-xs font-semibold text-slate-700">所属课题组</label>
              <select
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
            <label className="mb-1 block text-xs font-semibold text-slate-700">负责人（同组成员）</label>
            <select
              value={assigneeId}
              onChange={(e) => setAssigneeId(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              <option value="">暂不指派</option>
              {selectableCreateAssignees.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} ({m.role})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">优先级</label>
            <select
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
            <label className="mb-1 block text-xs font-semibold text-slate-700">截止时间</label>
            <input
              type="datetime-local"
              value={dueDateInput}
              onChange={(e) => setDueDateInput(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            />
          </div>

          <div className="flex justify-end gap-2 sm:col-span-2">
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm text-slate-600"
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
      )}

      {/* 三列看板 */}
      {initialLoading ? (
        <div className="grid gap-4 lg:grid-cols-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-64 animate-pulse rounded-xl border border-slate-200 bg-white" />
          ))}
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-3">
          {COLUMNS.map((col, colIdx) => {
            const colTasks = tasks.filter((t) => t.status === col.key);
            return (
              <section
                key={col.key}
                className="flex flex-col rounded-xl border border-slate-200 bg-slate-100/70 p-3.5"
              >
                <div className="mb-3 flex items-center justify-between">
                  <span className={`rounded-md px-2.5 py-1 text-xs font-semibold ${col.badgeClass}`}>
                    {col.label}
                  </span>
                  <span className="text-xs font-medium text-slate-500">{colTasks.length}</span>
                </div>

                <div className="space-y-3">
                  {colTasks.length === 0 ? (
                    <div className="rounded-lg border border-dashed border-slate-300 bg-white/60 py-8 text-center text-xs text-slate-400">
                      当前列暂无任务
                    </div>
                  ) : (
                    colTasks.map((task) => {
                      const prio = PRIORITY_STYLE[task.priority];
                      const due = getDueBadge(task.dueDate, task.status);
                      const isBusy = busyTaskId === task.id;
                      const canEdit =
                        currentUser.role === "ADMIN" ||
                        task.creatorId === currentUser.id ||
                        task.assigneeId === currentUser.id;
                      const canDelete =
                        currentUser.role === "ADMIN" || task.creatorId === currentUser.id;

                      return (
                        <article
                          key={task.id}
                          className={`rounded-lg border border-slate-200 bg-white p-4 shadow-2xs transition ${
                            isBusy ? "opacity-60" : ""
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className={`rounded border px-1.5 py-0.5 text-[11px] font-medium ${prio.cls}`}
                              >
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
                                  onClick={() => openEditModal(task)}
                                  className="rounded p-1 text-slate-400 transition hover:bg-indigo-50 hover:text-indigo-600 disabled:opacity-40"
                                  title="编辑任务详情"
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </button>
                              )}
                              {canDelete && (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => handleDelete(task)}
                                  className="rounded p-1 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600 disabled:opacity-40"
                                  title="删除任务（仅创建者或管理员）"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </div>
                          </div>

                          <h3 className="mt-2 text-sm font-semibold text-slate-900">{task.title}</h3>
                          {task.description && (
                            <p className="mt-1 line-clamp-3 text-xs leading-relaxed text-slate-600">
                              {task.description}
                            </p>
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
                                  onClick={() => handleStatusMove(task, COLUMNS[colIdx - 1].key)}
                                  className="inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-1 text-[11px] text-slate-600 hover:bg-slate-50 disabled:opacity-50"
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
                                  onClick={() => handleStatusMove(task, COLUMNS[colIdx + 1].key)}
                                  className="inline-flex items-center gap-1 rounded border border-indigo-200 bg-indigo-50 px-2 py-1 text-[11px] font-medium text-indigo-700 hover:bg-indigo-100 disabled:opacity-50"
                                >
                                  {col.nextAction}
                                  <ArrowRight className="h-3 w-3" />
                                </button>
                              )}
                            </div>
                          )}
                        </article>
                      );
                    })
                  )}
                </div>
              </section>
            );
          })}
        </div>
      )}

      {/* 任务编辑模态框 */}
      {editingTask && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-task-heading"
        >
          <form
            onSubmit={handleSaveEdit}
            className="w-full max-w-lg space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-xl"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 id="edit-task-heading" className="text-base font-bold text-slate-900">
                编辑任务 #{editingTask.id}
              </h2>
              <button
                type="button"
                onClick={() => setEditingTask(null)}
                className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                aria-label="关闭弹窗"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid gap-3.5 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-semibold text-slate-700">任务标题 *</label>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={120}
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-semibold text-slate-700">任务说明</label>
                <textarea
                  rows={3}
                  maxLength={2000}
                  value={editDescription}
                  onChange={(e) => setEditDescription(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">状态</label>
                <select
                  value={editStatus}
                  onChange={(e) => setEditStatus(e.target.value as TaskStatus)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  <option value="TODO">待办 (TODO)</option>
                  <option value="IN_PROGRESS">进行中 (IN_PROGRESS)</option>
                  <option value="DONE">已完成 (DONE)</option>
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">优先级</label>
                <select
                  value={editPriority}
                  onChange={(e) => setEditPriority(e.target.value as TaskPriority)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  <option value="HIGH">高优先级 (HIGH)</option>
                  <option value="MEDIUM">中优先级 (MEDIUM)</option>
                  <option value="LOW">低优先级 (LOW)</option>
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  负责人（同组成员）
                </label>
                <select
                  value={editAssigneeId}
                  onChange={(e) => setEditAssigneeId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  <option value="">暂不指派</option>
                  {selectableEditAssignees.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} ({m.role})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">截止时间</label>
                <input
                  type="datetime-local"
                  value={editDueDate}
                  onChange={(e) => setEditDueDate(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
              <button
                type="button"
                onClick={() => setEditingTask(null)}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm text-slate-600"
              >
                取消
              </button>
              <button
                type="submit"
                disabled={savingEdit}
                className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-60"
              >
                {savingEdit ? "保存中..." : "保存修改"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
