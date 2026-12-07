"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { RotateCcw } from "lucide-react";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { ToastBanner } from "@/components/ToastBanner";
import { TaskCard } from "@/components/tasks/TaskCard";
import { TaskCreateForm } from "@/components/tasks/TaskCreateForm";
import { TaskEditModal } from "@/components/tasks/TaskEditModal";
import { TaskFilterBar } from "@/components/tasks/TaskFilterBar";
import { TaskStatsBar } from "@/components/tasks/TaskStatsBar";
import { COLUMNS } from "@/components/tasks/task-utils";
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

export function TaskBoard({ currentUser, teams }: TaskBoardProps) {
  const [tasks, setTasks] = useState<TaskDTO[]>([]);
  const [totalCount, setTotalCount] = useState<number | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [members, setMembers] = useState<SafeUserDTO[]>([]);
  const [membersError, setMembersError] = useState<string | null>(null);
  const [initialLoading, setInitialLoading] = useState(true);
  const [completedUrl, setCompletedUrl] = useState<string | null>(null);
  const [manualRefreshing, setManualRefreshing] = useState(false);
  const [busyTaskId, setBusyTaskId] = useState<number | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // 筛选条件（q 走 300ms 防抖避免频繁闪屏）
  const [q, setQ] = useState("");
  const [debouncedQ, setDebouncedQ] = useState("");
  const [filterPriority, setFilterPriority] = useState<"" | TaskPriority>("");
  const [filterTeamId, setFilterTeamId] = useState<string>("");
  const [mineOnly, setMineOnly] = useState(false);
  const [overdueOnly, setOverdueOnly] = useState(false);

  const [showCreate, setShowCreate] = useState(false);
  const [editingTask, setEditingTask] = useState<TaskDTO | null>(null);
  const [pendingDelete, setPendingDelete] = useState<TaskDTO | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);

  const hasActiveFilters = Boolean(
    q.trim() || filterPriority || filterTeamId || mineOnly || overdueOnly
  );

  const currentUrl = useMemo(() => {
    const sp = new URLSearchParams();
    if (debouncedQ) sp.set("q", debouncedQ);
    if (filterPriority) sp.set("priority", filterPriority);
    if (currentUser.role === "ADMIN" && filterTeamId) sp.set("teamId", filterTeamId);
    if (mineOnly) sp.set("mine", "true");
    if (overdueOnly) sp.set("overdue", "true");
    const query = sp.toString();
    return query ? `/api/v1/tasks?${query}` : "/api/v1/tasks";
  }, [debouncedQ, filterPriority, filterTeamId, mineOnly, overdueOnly, currentUser.role]);

  // 派生同步状态：绝不会在 300ms 防抖内快速点击重置时永久卡死
  const refreshing =
    !initialLoading && (manualRefreshing || (completedUrl !== null && completedUrl !== currentUrl));

  function handleResetFilters() {
    setQ("");
    setDebouncedQ("");
    setFilterPriority("");
    setFilterTeamId("");
    setMineOnly(false);
    setOverdueOnly(false);
  }

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQ(q.trim());
    }, 300);
    return () => clearTimeout(timer);
  }, [q]);

  const loadTasks = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setManualRefreshing(true);
    setErrorMsg(null);

    try {
      const res = await fetch(currentUrl, {
        credentials: "same-origin",
        signal: controller.signal,
      });
      const json = (await res.json()) as ApiResponse<TaskDTO[]>;
      if (controller.signal.aborted || abortRef.current !== controller) return;
      if (!res.ok || !json.ok) {
        setErrorMsg(!json.ok ? json.error.message : "加载任务失败");
        return;
      }
      setTasks(json.data);
      setTotalCount(typeof json.meta?.total === "number" ? json.meta.total : json.data.length);
      setNowMs(Date.now());
      setCompletedUrl(currentUrl);
    } catch (err) {
      if (controller.signal.aborted || (err instanceof DOMException && err.name === "AbortError")) {
        return;
      }
      setErrorMsg("网络错误，无法加载任务列表");
    } finally {
      if (abortRef.current === controller) {
        setInitialLoading(false);
        setManualRefreshing(false);
      }
    }
  }, [currentUrl]);

  const loadMembers = useCallback(async () => {
    setMembersError(null);
    try {
      const res = await fetch("/api/v1/users", { credentials: "same-origin" });
      const json = (await res.json()) as ApiResponse<SafeUserDTO[]>;
      if (!res.ok || !json.ok) {
        setMembersError(!json.ok ? json.error.message : "成员列表加载失败，负责人下拉项可能不完整");
        return;
      }
      setMembers(json.data);
    } catch {
      setMembersError("网络异常，无法加载同组成员列表");
    }
  }, []);

  useEffect(() => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    fetch(currentUrl, {
      credentials: "same-origin",
      signal: controller.signal,
    })
      .then(async (res) => ({
        ok: res.ok,
        json: (await res.json()) as ApiResponse<TaskDTO[]>,
      }))
      .then(({ ok, json }) => {
        if (controller.signal.aborted || abortRef.current !== controller) return;
        if (!ok || !json.ok) {
          setErrorMsg(!json.ok ? json.error.message : "加载任务失败");
          setCompletedUrl(currentUrl);
          return;
        }
        setErrorMsg(null);
        setTasks(json.data);
        setTotalCount(typeof json.meta?.total === "number" ? json.meta.total : json.data.length);
        setNowMs(Date.now());
        setCompletedUrl(currentUrl);
      })
      .catch((err) => {
        if (
          controller.signal.aborted ||
          abortRef.current !== controller ||
          (err instanceof DOMException && err.name === "AbortError")
        ) {
          return;
        }
        setErrorMsg("网络错误，无法加载任务列表");
        setCompletedUrl(currentUrl);
      })
      .finally(() => {
        if (abortRef.current === controller) {
          setInitialLoading(false);
          setManualRefreshing(false);
        }
      });

    return () => {
      controller.abort();
    };
  }, [currentUrl]);

  useEffect(() => {
    let active = true;
    fetch("/api/v1/users", { credentials: "same-origin" })
      .then(async (res) => ({
        ok: res.ok,
        json: (await res.json()) as ApiResponse<SafeUserDTO[]>,
      }))
      .then(({ ok, json }) => {
        if (!active) return;
        if (!ok || !json.ok) {
          setMembersError(
            !json.ok ? json.error.message : "成员列表加载失败，负责人下拉项可能不完整"
          );
          return;
        }
        setMembers(json.data);
      })
      .catch(() => {
        if (active) setMembersError("网络异常，无法加载同组成员列表");
      });
    return () => {
      active = false;
    };
  }, []);

  async function handleCreated(createdTask: TaskDTO) {
    setShowCreate(false);
    setToastMsg(`已创建任务《${createdTask.title}》`);
    await loadTasks();
  }

  async function handleSavedEdit(updatedTask: TaskDTO) {
    setEditingTask(null);
    setToastMsg(`已保存任务《${updatedTask.title}》`);
    await loadTasks();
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
      setNowMs(Date.now());
      if (overdueOnly && nextStatus === "DONE") {
        setTasks((prev) => prev.filter((t) => t.id !== task.id));
        setTotalCount((prev) => (prev !== null ? Math.max(0, prev - 1) : null));
        setToastMsg(`任务《${task.title}》已完成并移出逾期视图`);
      } else {
        setTasks((prev) => prev.map((t) => (t.id === task.id ? json.data : t)));
        setToastMsg(`已更新任务《${task.title}》状态`);
      }
    } catch {
      setErrorMsg("网络错误，更新状态失败");
    } finally {
      setBusyTaskId(null);
    }
  }

  function handleRequestDelete(task: TaskDTO) {
    setDeleteError(null);
    setPendingDelete(task);
  }

  async function confirmDeleteTask() {
    if (!pendingDelete) return;
    const task = pendingDelete;
    setBusyTaskId(task.id);
    setDeleteError(null);
    try {
      const res = await fetch(`/api/v1/tasks/${task.id}`, {
        method: "DELETE",
        credentials: "same-origin",
      });
      const json = (await res.json()) as ApiResponse<unknown>;
      if (!res.ok || !json.ok) {
        setDeleteError(!json.ok ? json.error.message : "删除失败");
        return;
      }
      setTasks((prev) => prev.filter((t) => t.id !== task.id));
      setTotalCount((prev) => (prev !== null ? Math.max(0, prev - 1) : null));
      setToastMsg(`已删除任务《${task.title}》`);
      setPendingDelete(null);
      setDeleteError(null);
    } catch {
      setDeleteError("网络错误，删除任务失败，请重试");
    } finally {
      setBusyTaskId(null);
    }
  }

  return (
    <div className="space-y-5">
      <TaskStatsBar tasks={tasks} totalCount={totalCount} nowMs={nowMs} />

      <TaskFilterBar
        currentUser={currentUser}
        teams={teams}
        q={q}
        filterTeamId={filterTeamId}
        filterPriority={filterPriority}
        mineOnly={mineOnly}
        overdueOnly={overdueOnly}
        hasActiveFilters={hasActiveFilters}
        refreshing={refreshing}
        showCreate={showCreate}
        onQChange={setQ}
        onTeamChange={setFilterTeamId}
        onPriorityChange={setFilterPriority}
        onMineOnlyChange={setMineOnly}
        onOverdueOnlyChange={setOverdueOnly}
        onResetFilters={handleResetFilters}
        onToggleCreate={() => setShowCreate((v) => !v)}
      />

      <ToastBanner message={toastMsg} onDismiss={() => setToastMsg(null)} />

      {errorMsg && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm text-rose-700"
        >
          <span>{errorMsg}</span>
          <button
            type="button"
            onClick={() => {
              void loadTasks();
            }}
            className="rounded border border-rose-300 bg-white px-2.5 py-1 text-xs font-medium text-rose-700 hover:bg-rose-100"
          >
            重试
          </button>
        </div>
      )}

      {membersError && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-900"
        >
          <span>{membersError}</span>
          <button
            type="button"
            onClick={() => {
              void loadMembers();
            }}
            className="rounded border border-amber-300 bg-white px-2.5 py-1 font-medium text-amber-900 hover:bg-amber-100"
          >
            重试加载成员
          </button>
        </div>
      )}

      {showCreate && (
        <TaskCreateForm
          currentUser={currentUser}
          teams={teams}
          members={members}
          onCreated={handleCreated}
          onClose={() => setShowCreate(false)}
        />
      )}

      {initialLoading ? (
        <div className="grid gap-4 lg:grid-cols-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-64 animate-pulse rounded-xl border border-slate-200 bg-white" />
          ))}
        </div>
      ) : tasks.length === 0 && hasActiveFilters ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center">
          <p className="text-sm font-medium text-slate-700">当前筛选条件下没有匹配的任务</p>
          <p className="mt-1 text-xs text-slate-500">可尝试放宽搜索词、优先级或逾期筛选条件。</p>
          <button
            type="button"
            onClick={handleResetFilters}
            className="mt-4 inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            重置筛选条件
          </button>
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
                  <h2
                    className={`rounded-md px-2.5 py-1 text-xs font-semibold ${col.badgeClass}`}
                  >
                    {col.label}
                  </h2>
                  <span className="text-xs font-medium text-slate-600">{colTasks.length}</span>
                </div>

                <div className="space-y-3">
                  {colTasks.length === 0 ? (
                    <div className="rounded-lg border border-dashed border-slate-300 bg-white/70 py-8 text-center text-xs text-slate-500">
                      当前列暂无任务
                    </div>
                  ) : (
                    colTasks.map((task) => (
                      <TaskCard
                        key={task.id}
                        task={task}
                        colIdx={colIdx}
                        nowMs={nowMs}
                        currentUser={currentUser}
                        isBusy={busyTaskId === task.id}
                        onEdit={setEditingTask}
                        onRequestDelete={handleRequestDelete}
                        onStatusMove={handleStatusMove}
                      />
                    ))
                  )}
                </div>
              </section>
            );
          })}
        </div>
      )}

      {editingTask && (
        <TaskEditModal
          key={editingTask.id}
          task={editingTask}
          members={members}
          onSaved={handleSavedEdit}
          onClose={() => setEditingTask(null)}
        />
      )}

      <ConfirmDialog
        open={pendingDelete !== null}
        title="确认删除任务"
        description={
          pendingDelete
            ? `即将永久删除任务《${pendingDelete.title}》，此操作不可撤销。`
            : ""
        }
        confirmLabel="确认删除"
        tone="danger"
        loading={pendingDelete !== null && busyTaskId === pendingDelete.id}
        error={deleteError}
        onConfirm={confirmDeleteTask}
        onCancel={() => {
          setPendingDelete(null);
          setDeleteError(null);
        }}
      />
    </div>
  );
}
