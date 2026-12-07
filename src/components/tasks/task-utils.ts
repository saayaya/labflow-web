import { AlertTriangle, Clock } from "lucide-react";
import type { TaskPriority, TaskStatus } from "@/types/api";

export const COLUMNS: {
  key: TaskStatus;
  label: string;
  badgeClass: string;
  prevAction?: string;
  nextAction?: string;
}[] = [
  {
    key: "TODO",
    label: "待办 (TODO)",
    badgeClass: "bg-white text-slate-700 ring-1 ring-slate-200/90",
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

export const PRIORITY_STYLE: Record<TaskPriority, { label: string; cls: string }> = {
  HIGH: { label: "高优", cls: "bg-rose-50 text-rose-700 border-rose-200" },
  MEDIUM: { label: "中优", cls: "bg-amber-50 text-amber-700 border-amber-200" },
  LOW: { label: "低优", cls: "bg-slate-50 text-slate-600 border-slate-200" },
};

export function toLocalDatetimeInput(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

export function safeIsoFromLocalInput(val: string): { ok: true; value: string | null } | { ok: false } {
  const trimmed = val.trim();
  if (!trimmed) return { ok: true, value: null };
  const d = new Date(trimmed);
  if (Number.isNaN(d.getTime())) {
    return { ok: false };
  }
  return { ok: true, value: d.toISOString() };
}

export function getDueBadge(dueDate: string | null, status: TaskStatus, nowMs: number) {
  if (!dueDate || status === "DONE") return null;
  const dueMs = new Date(dueDate).getTime();
  if (Number.isNaN(dueMs)) return null;
  const diffMs = dueMs - nowMs;
  if (diffMs < 0) {
    return { text: "已逾期", cls: "bg-rose-100 text-rose-800", icon: AlertTriangle };
  }
  if (diffMs <= 48 * 60 * 60 * 1000) {
    return { text: "48h 内到期", cls: "bg-amber-100 text-amber-800", icon: Clock };
  }
  return {
    text: new Date(dueMs).toLocaleDateString("zh-CN"),
    cls: "bg-slate-100 text-slate-600",
    icon: Clock,
  };
}
