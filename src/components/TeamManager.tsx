"use client";

import { useState } from "react";
import { MapPin, Pencil, Plus, Save, ShieldAlert, Trash2, X } from "lucide-react";
import { TeamInvitation } from "@/components/TeamInvitation";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import type { ApiResponse, SafeUserDTO, TeamDTO } from "@/types/api";

interface TeamManagerProps {
  currentUser: SafeUserDTO;
  teams: TeamDTO[];
  loadingTeams?: boolean;
  onTeamsChange: () => Promise<void>;
}

export function TeamManager({
  currentUser,
  teams,
  loadingTeams = false,
  onTeamsChange,
}: TeamManagerProps) {
  const isAdmin = currentUser.role === "ADMIN";
  const [editingId, setEditingId] = useState<number | null>(null);
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [location, setLocation] = useState("");
  const [description, setDescription] = useState("");
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [pendingDelete, setPendingDelete] = useState<TeamDTO | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: "error" | "ok"; text: string } | null>(null);

  function resetForm() {
    setEditingId(null);
    setCode("");
    setName("");
    setLocation("");
    setDescription("");
  }

  function startEdit(team: TeamDTO) {
    setEditingId(team.id);
    setCode(team.code);
    setName(team.name);
    setLocation(team.location);
    setDescription(team.description);
    setFeedback(null);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const wasEditing = editingId !== null;
    setSaving(true);
    setFeedback(null);
    try {
      const url = editingId ? `/api/v1/teams/${editingId}` : "/api/v1/teams";
      const method = editingId ? "PUT" : "POST";
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          code: code.trim().toUpperCase(),
          name: name.trim(),
          location: location.trim(),
          description: description.trim(),
        }),
      });
      const json = (await res.json()) as ApiResponse<TeamDTO>;
      if (!res.ok || !json.ok) {
        setFeedback({ type: "error", text: !json.ok ? json.error.message : "操作失败" });
        return;
      }
      resetForm();
      await onTeamsChange();
      setFeedback({ type: "ok", text: wasEditing ? "课题组已更新" : "课题组创建成功" });
    } catch {
      setFeedback({ type: "error", text: "网络异常，提交失败" });
    } finally {
      setSaving(false);
    }
  }

  async function confirmDeleteTeam() {
    if (!pendingDelete) return;
    const team = pendingDelete;
    setDeletingId(team.id);
    setDeleteError(null);
    setFeedback(null);
    try {
      const res = await fetch(`/api/v1/teams/${team.id}`, {
        method: "DELETE",
        credentials: "same-origin",
      });
      const json = (await res.json()) as ApiResponse<unknown>;
      if (!res.ok || !json.ok) {
        setDeleteError(!json.ok ? json.error.message : "删除失败");
        return;
      }
      if (editingId === team.id) {
        resetForm();
      }
      setPendingDelete(null);
      setDeleteError(null);
      await onTeamsChange();
      setFeedback({ type: "ok", text: `已安全删除空课题组 [${team.code}]` });
    } catch {
      setDeleteError("网络异常，删除课题组失败，请重试");
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div className="space-y-5">
      {isAdmin && <TeamInvitation teams={teams} />}
      {!isAdmin && (
        <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
          <div>
            你当前的身份为 <strong>普通成员（MEMBER）</strong>，仅可只读查看课题组信息。
            新增、编辑、删除课题组需使用系统管理员（<code>ADMIN</code>）账号操作。
          </div>
        </div>
      )}

      {feedback && (
        <div
          role={feedback.type === "error" ? "alert" : "status"}
          aria-live={feedback.type === "error" ? "assertive" : "polite"}
          className={`rounded-lg border px-4 py-2.5 text-sm ${
            feedback.type === "error"
              ? "border-rose-200 bg-rose-50 text-rose-700"
              : "border-emerald-200 bg-emerald-50 text-emerald-700"
          }`}
        >
          {feedback.text}
        </div>
      )}

      {isAdmin && (
        <form
          onSubmit={handleSubmit}
          className="grid gap-4 rounded-xl border border-slate-200 bg-white p-5 sm:grid-cols-2"
        >
          <div className="flex items-center justify-between sm:col-span-2">
            <h2 className="text-sm font-bold text-slate-900">
              {editingId ? "编辑课题组信息（PUT 幂等更新）" : "新增课题组（POST）"}
            </h2>
            {editingId && (
              <button
                type="button"
                onClick={resetForm}
                className="inline-flex items-center gap-1 text-xs text-slate-600 hover:text-slate-900"
              >
                <X className="h-3.5 w-3.5" />
                取消编辑
              </button>
            )}
          </div>

          <div>
            <label htmlFor="team-code" className="mb-1 block text-xs font-semibold text-slate-700">
              课题组编号 *（大写字母/数字/连字符）
            </label>
            <input
              id="team-code"
              type="text"
              required
              minLength={2}
              maxLength={24}
              pattern="[A-Za-z0-9-]+"
              title="仅允许字母、数字与连字符（2-24 字符）"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="如：SEC-03"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm uppercase outline-none focus:border-indigo-500"
            />
          </div>

          <div>
            <label htmlFor="team-name" className="mb-1 block text-xs font-semibold text-slate-700">
              课题组名称 *
            </label>
            <input
              id="team-name"
              type="text"
              required
              minLength={2}
              maxLength={60}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="如：网络空间安全攻防组"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
            />
          </div>

          <div>
            <label htmlFor="team-location" className="mb-1 block text-xs font-semibold text-slate-700">
              实验室地点
            </label>
            <input
              id="team-location"
              type="text"
              maxLength={80}
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="如：东区翔英楼 312"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
            />
          </div>

          <div>
            <label htmlFor="team-desc" className="mb-1 block text-xs font-semibold text-slate-700">
              简介
            </label>
            <input
              id="team-desc"
              type="text"
              maxLength={500}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="研究方向或课程任务简述"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
            />
          </div>

          <div className="flex justify-end sm:col-span-2">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-indigo-700 disabled:opacity-60"
            >
              {editingId ? <Save className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
              {saving ? "提交中..." : editingId ? "保存修改" : "创建课题组"}
            </button>
          </div>
        </form>
      )}

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table className="w-full min-w-[640px] text-left text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
            <tr>
              <th className="px-4 py-3">编号</th>
              <th className="px-4 py-3">名称与简介</th>
              <th className="px-4 py-3">地点</th>
              <th className="px-4 py-3">成员 / 任务 / 公开文档</th>
              {isAdmin && <th className="px-4 py-3 text-right">操作</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loadingTeams ? (
              [1, 2, 3].map((i) => (
                <tr key={i}>
                  <td colSpan={isAdmin ? 5 : 4} className="px-4 py-3.5">
                    <div className="h-5 animate-pulse rounded bg-slate-100" />
                  </td>
                </tr>
              ))
            ) : teams.length === 0 ? (
              <tr>
                <td
                  colSpan={isAdmin ? 5 : 4}
                  className="px-4 py-8 text-center text-sm text-slate-500"
                >
                  暂无课题组数据。
                </td>
              </tr>
            ) : (
              teams.map((t) => (
                <tr key={t.id} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3 font-mono text-xs font-semibold text-indigo-700">
                    {t.code}
                  </td>
                  <td className="px-4 py-3">
                    <div className="font-medium text-slate-900">{t.name}</div>
                    {t.description && (
                      <div className="mt-0.5 text-xs text-slate-500">{t.description}</div>
                    )}
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-600">
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="h-3.5 w-3.5 text-slate-400" />
                      {t.location}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-600">
                    {t.counts?.members ?? 0} / {t.counts?.tasks ?? 0} / {t.counts?.publicDocs ?? 0}
                  </td>
                  {isAdmin && (
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => startEdit(t)}
                          aria-label={`编辑课题组：${t.name}`}
                          className="rounded border border-slate-200 p-1.5 text-slate-600 transition hover:bg-slate-100"
                          title="编辑"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={deletingId === t.id}
                          onClick={() => {
                            setDeleteError(null);
                            setPendingDelete(t);
                          }}
                          aria-label={`删除课题组：${t.name}`}
                          className="rounded border border-rose-200 p-1.5 text-rose-600 transition hover:bg-rose-50 disabled:opacity-40"
                          title="仅空组可删（Restrict 防误删）"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  )}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <ConfirmDialog
        open={pendingDelete !== null}
        title="确认删除课题组"
        description={
          pendingDelete
            ? `确认删除空课题组 [${pendingDelete.code}] ${pendingDelete.name} 吗？若组下仍有成员、任务或文档，系统将受 Restrict 保护拒绝删除。`
            : ""
        }
        confirmLabel="确认删除"
        tone="danger"
        loading={pendingDelete !== null && deletingId === pendingDelete.id}
        error={deleteError}
        onConfirm={confirmDeleteTeam}
        onCancel={() => {
          setPendingDelete(null);
          setDeleteError(null);
        }}
      />
    </div>
  );
}
