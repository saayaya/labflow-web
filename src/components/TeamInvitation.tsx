"use client";

import { useState } from "react";
import type { ApiResponse, TeamDTO } from "@/types/api";

export function TeamInvitation({ teams }: { teams: TeamDTO[] }) {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState("");
  const [error, setError] = useState("");

  async function issue(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    setResult("");
    setError("");
    setBusy(true);
    try {
      const response = await fetch(`/api/v1/teams/${data.get("team")}/invitations`, {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: data.get("email") }),
      });
      const body = (await response.json()) as ApiResponse<{ invitationCode: string }>;
      if (body.ok) setResult(body.data.invitationCode);
      else setError(body.error.message);
    } catch {
      setError("邀请失败，请检查网络后重试");
    } finally {
      setBusy(false);
    }
  }

  return (
    <details
      onToggle={(e) => { if (!e.currentTarget.open) setResult(""); }}
      className="rounded-xl border border-slate-200 bg-white p-5 text-sm"
    >
      <summary className="cursor-pointer font-semibold text-indigo-700">邀请新成员</summary>
      <p className="mt-3 text-slate-600">
        邀请绑定组和邮箱，24 小时内可使用一次。每组仅保留最新一份邀请，请私下发送给本人。
      </p>
      <form onSubmit={issue} onChange={() => setResult("")} className="mt-3 flex flex-wrap gap-3">
        <select name="team" aria-label="邀请加入的课题组" disabled={busy} required
          className="max-w-full rounded-lg border border-slate-300 px-3 py-2">
          {teams.map(t => <option key={t.id} value={t.id}>[{t.code}] {t.name}</option>)}
        </select>
        <input name="email" type="email" aria-label="受邀邮箱" disabled={busy}
          required autoComplete="off" placeholder="受邀邮箱" maxLength={120}
          className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2" />
        <button type="submit" disabled={busy || !teams.length}
          className="rounded-lg bg-indigo-700 px-4 py-2 text-white">签发邀请码</button>
      </form>
      {error && <p role="alert" className="mt-3 text-rose-700">{error}</p>}
      {result && (
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <output className="font-mono break-all select-all">{result}</output>
          <button type="button" onClick={() => setResult("")} className="text-indigo-700">隐藏邀请码</button>
        </div>
      )}
    </details>
  );
}
