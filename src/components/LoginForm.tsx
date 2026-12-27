"use client";

import { navigateTabs } from "@/components/tab-navigation";
import { fetchList } from "@/lib/fetch-list";

import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { AlertCircle, KeyRound, Lock, Mail, RefreshCw, User as UserIcon, Users } from "lucide-react";
import { sanitizeNextPath } from "@/lib/markdown-url";
import type { ApiResponse, TeamDTO } from "@/types/api";

const DEMO_MODE = process.env.NEXT_PUBLIC_DEMO_MODE === "true";

export function LoginForm() {
  const searchParams = useSearchParams();
  const nextPath = sanitizeNextPath(searchParams.get("next"));

  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [invitationCode, setInvitationCode] = useState("");
  const [teamId, setTeamId] = useState<string>("");
  const [teams, setTeams] = useState<TeamDTO[]>([]);
  const [loadingTeams, setLoadingTeams] = useState(true);
  const [teamsError, setTeamsError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadTeams = useCallback(async () => {
    setLoadingTeams(true);
    setTeamsError(null);
    try {
      const json = await fetchList<TeamDTO>("/api/v1/teams");
      if (!json.ok) {
        setTeamsError(json.error.message);
        return;
      }
      setTeams(json.data);
      if (json.data.length > 0) {
        setTeamId((prev) => prev || String(json.data[0].id));
      }
    } catch {
      setTeamsError("网络异常，暂时无法加载课题组列表");
    } finally {
      setLoadingTeams(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetchList<TeamDTO>("/api/v1/teams")
      .then((json) => {
        if (!active) return;
        if (!json.ok) {
          setTeamsError(json.error.message);
          return;
        }
        setTeams(json.data);
        if (json.data.length > 0) {
          setTeamId((prev) => prev || String(json.data[0].id));
        }
      })
      .catch(() => {
        if (active) setTeamsError("网络异常，暂时无法加载课题组列表");
      })
      .finally(() => {
        if (active) setLoadingTeams(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);
    let redirected = false;

    try {
      const endpoint = mode === "login" ? "/api/v1/auth/login" : "/api/v1/auth/register";
      const body =
        mode === "login"
          ? { email, password }
          : { email, password, name: name.trim(), teamId: Number(teamId), invitationCode: invitationCode.trim() };

      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify(body),
      });

      const data = (await res.json()) as ApiResponse<unknown>;
      if (!res.ok || !data.ok) {
        setErrorMsg(!data.ok ? data.error.message : "请求失败，请检查输入");
        return;
      }

      // 强制完整刷新以同步导航栏 AuthNavStatus 与 SSR 工作台状态，同时保持按钮禁用防重复提交
      redirected = true;
      window.location.href = nextPath;
    } catch {
      setErrorMsg("网络异常，无法连接服务器");
    } finally {
      if (!redirected) {
        setSubmitting(false);
      }
    }
  }

  function fillDemo(demoEmail: string, demoPwd: string) {
    setMode("login");
    setEmail(demoEmail);
    setPassword(demoPwd);
    setErrorMsg(null);
  }

  return (
    <div className="mx-auto max-w-md space-y-6">
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8">
        <div className="mb-6 text-center">
          <h1 className="text-2xl font-bold text-slate-900">
            {mode === "login" ? "登录 LabFlow" : "注册成员账号"}
          </h1>
          <p className="mt-1.5 text-sm text-slate-500">
            {mode === "login"
              ? "使用 HttpOnly 安全会话进入课题组协作工作台"
              : "新注册账号默认分配普通成员（MEMBER）权限"}
          </p>
        </div>

        {/* 模式切换 Tab */}
        <div
          role="tablist"
          onKeyDown={navigateTabs}
          aria-label="登录与注册切换"
          className="mb-6 grid grid-cols-2 rounded-lg bg-slate-100 p-1 text-sm font-medium"
        >
          <button
            type="button"
            role="tab"
            id="account-login-tab"
            aria-controls="account-content-panel"
            tabIndex={mode === "login" ? 0 : -1}
            aria-selected={mode === "login"}
            onClick={() => {
              setMode("login");
              setErrorMsg(null);
            }}
            className={`rounded-md py-1.5 transition ${
              mode === "login"
                ? "bg-white text-indigo-700 shadow-2xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            账号登录
          </button>
          <button
            type="button"
            role="tab"
            id="account-register-tab"
            aria-controls="account-content-panel"
            tabIndex={mode === "register" ? 0 : -1}
            aria-selected={mode === "register"}
            onClick={() => {
              setMode("register");
              setErrorMsg(null);
            }}
            className={`rounded-md py-1.5 transition ${
              mode === "register"
                ? "bg-white text-indigo-700 shadow-2xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            新成员注册
          </button>
        </div>

        {errorMsg && (
          <div
            role="alert"
            className="mb-4 flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        <div role="tabpanel" id="account-content-panel" aria-labelledby={`account-${mode}-tab`}>
          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === "register" && (
              <>
                <div>
                  <label className="mb-1 block text-sm font-medium text-slate-700" htmlFor="name">
                    姓名
                  </label>
                  <div className="relative">
                    <UserIcon className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
                    <input
                      id="name"
                      type="text"
                      autoComplete="name"
                      required
                      minLength={2}
                      maxLength={40}
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="如：李同学"
                      className="w-full rounded-lg border border-slate-300 py-2 pr-3 pl-9 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
                    />
                  </div>
                </div>

                <div>
                  <div className="mb-1 flex items-center justify-between">
                    <label className="block text-sm font-medium text-slate-700" htmlFor="teamId">
                      所属课题组
                    </label>
                    {teamsError && (
                      <button
                        type="button"
                        onClick={() => {
                          void loadTeams();
                        }}
                        className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:text-indigo-800"
                      >
                        <RefreshCw className="h-3 w-3" />
                        重试加载
                      </button>
                    )}
                  </div>
                  <div className="relative">
                    <Users className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
                    <select
                      id="teamId"
                      required
                      disabled={loadingTeams || teams.length === 0}
                      value={teamId}
                      onChange={(e) => setTeamId(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white py-2 pr-3 pl-9 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 disabled:bg-slate-50 disabled:text-slate-500"
                    >
                      {loadingTeams ? (
                        <option value="">正在加载课题组...</option>
                      ) : teams.length === 0 ? (
                        <option value="">暂无可选课题组，请联系管理员初始化</option>
                      ) : (
                        teams.map((t) => (
                          <option key={t.id} value={t.id}>
                            [{t.code}] {t.name}
                          </option>
                        ))
                      )}
                    </select>
                  </div>
                  {teamsError && <p className="mt-1 text-xs text-rose-600">{teamsError}</p>}
                </div>
                <label className="block text-sm font-medium text-slate-700">
                  一次性邀请码
                  <input
                    required autoComplete="off" type="password" maxLength={48} minLength={48}
                    value={invitationCode} onChange={(e) => setInvitationCode(e.target.value)}
                    placeholder="向管理员申请与课题组和邮箱匹配的邀请码"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </label>
              </>
            )}

            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700" htmlFor="email">
                邮箱
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
                <input
                  id="email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@shu.edu.cn"
                  className="w-full rounded-lg border border-slate-300 py-2 pr-3 pl-9 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700" htmlFor="password">
                密码
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
                <input
                  id="password"
                  type="password"
                  autoComplete={mode === "login" ? "current-password" : "new-password"}
                  required
                  minLength={mode === "register" ? 8 : 1}
                  maxLength={72}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={mode === "register" ? "至少 8 位字符" : "请输入密码"}
                  className="w-full rounded-lg border border-slate-300 py-2 pr-3 pl-9 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting || (mode === "register" && (loadingTeams || teams.length === 0))}
              className="w-full rounded-lg bg-indigo-600 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {submitting
                ? mode === "login"
                  ? "正在登录..."
                  : "正在创建账号..."
                : mode === "login"
                  ? "立即登录"
                  : "创建账号并进入"}
            </button>
          </form>
        </div>
      </div>

      {/* 仅在 NEXT_PUBLIC_DEMO_MODE=true 时展示课程演示账号快捷入口，生产构建可一键关闭 */}
      {DEMO_MODE && (
        <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 p-4 text-xs text-indigo-900">
          <div className="mb-2 flex items-center gap-1.5 font-semibold">
            <KeyRound className="h-4 w-4 text-indigo-600" />
            课程本地演示账号（由 NEXT_PUBLIC_DEMO_MODE 开关控制）
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => fillDemo("admin@shu.edu.cn", "Admin123!")}
              className="rounded-md border border-indigo-300 bg-white px-2.5 py-1 font-medium text-indigo-700 transition hover:bg-indigo-100"
            >
              填入管理员 (ADMIN)
            </button>
            <button
              type="button"
              onClick={() => fillDemo("student@shu.edu.cn", "Student123!")}
              className="rounded-md border border-indigo-300 bg-white px-2.5 py-1 font-medium text-indigo-700 transition hover:bg-indigo-100"
            >
              填入学生成员 (COMM-01)
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
