"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Eye, ExternalLink, Lock, Pencil, Plus, Save, ShieldAlert, Trash2 } from "lucide-react";
import { MarkdownView } from "@/components/MarkdownView";
import type {
  ApiResponse,
  DocDetailDTO,
  DocSummaryDTO,
  SafeUserDTO,
  TeamDTO,
} from "@/types/api";

interface DocEditorProps {
  currentUser: SafeUserDTO;
  teams: TeamDTO[];
}

export function DocEditor({ currentUser, teams }: DocEditorProps) {
  const [docs, setDocs] = useState<DocSummaryDTO[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [loadingDoc, setLoadingDoc] = useState(false);
  const [activeSlug, setActiveSlug] = useState<string | null>(null);
  const [activeAuthorId, setActiveAuthorId] = useState<number | null>(null);
  const [tab, setTab] = useState<"edit" | "preview">("edit");

  const [title, setTitle] = useState("");
  const [customSlug, setCustomSlug] = useState("");
  const [tagsText, setTagsText] = useState("");
  const [isPublic, setIsPublic] = useState(true);
  const [teamId, setTeamId] = useState<number>(currentUser.teamId);
  const [contentMd, setContentMd] = useState("");
  const [saving, setSaving] = useState(false);
  const [deletingSlug, setDeletingSlug] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: "error" | "ok"; text: string } | null>(null);

  const selectSeqRef = useRef(0);

  const canEditActive =
    activeSlug === null || currentUser.role === "ADMIN" || activeAuthorId === currentUser.id;

  const loadDocs = useCallback(async () => {
    setLoadingList(true);
    try {
      const res = await fetch("/api/v1/docs?limit=50", { credentials: "same-origin" });
      const json = (await res.json()) as ApiResponse<DocSummaryDTO[]>;
      if (!res.ok || !json.ok) {
        setFeedback({ type: "error", text: !json.ok ? json.error.message : "加载文档列表失败" });
        return;
      }
      setDocs(json.data);
    } catch {
      setFeedback({ type: "error", text: "网络错误，无法加载文档列表" });
    } finally {
      setLoadingList(false);
    }
  }, []);

  useEffect(() => {
    loadDocs();
  }, [loadDocs]);

  function startCreate() {
    selectSeqRef.current += 1;
    setActiveSlug(null);
    setActiveAuthorId(currentUser.id);
    setTitle("");
    setCustomSlug("");
    setTagsText("");
    setIsPublic(true);
    setTeamId(currentUser.teamId);
    setContentMd("## 实验背景\n\n在这里使用 Markdown 记录实验过程、接口契约或踩坑心得。\n");
    setTab("edit");
    setFeedback(null);
  }

  async function selectDoc(slug: string) {
    const seq = ++selectSeqRef.current;
    setLoadingDoc(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/v1/docs/${encodeURIComponent(slug)}`, {
        credentials: "same-origin",
      });
      const json = (await res.json()) as ApiResponse<DocDetailDTO>;
      if (seq !== selectSeqRef.current) return;
      if (!res.ok || !json.ok) {
        setFeedback({ type: "error", text: !json.ok ? json.error.message : "加载文档失败" });
        return;
      }
      const d = json.data;
      setActiveSlug(d.slug);
      setActiveAuthorId(d.authorId);
      setTitle(d.title);
      setCustomSlug(d.slug);
      setTagsText(d.tags.join(", "));
      setIsPublic(d.isPublic);
      setTeamId(d.teamId);
      setContentMd(d.contentMd);
      const editable = currentUser.role === "ADMIN" || d.authorId === currentUser.id;
      setTab(editable ? "edit" : "preview");
    } catch {
      if (seq === selectSeqRef.current) {
        setFeedback({ type: "error", text: "网络异常，加载文档详情失败" });
      }
    } finally {
      if (seq === selectSeqRef.current) {
        setLoadingDoc(false);
      }
    }
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!canEditActive) return;
    setSaving(true);
    setFeedback(null);
    try {
      const isEdit = activeSlug !== null;
      const url = isEdit ? `/api/v1/docs/${encodeURIComponent(activeSlug)}` : "/api/v1/docs";
      const method = isEdit ? "PATCH" : "POST";
      const payload = isEdit
        ? { title, contentMd, tags: tagsText, isPublic }
        : {
            title,
            ...(customSlug.trim() ? { slug: customSlug.trim() } : {}),
            contentMd,
            tags: tagsText,
            isPublic,
            ...(currentUser.role === "ADMIN" ? { teamId } : {}),
          };

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify(payload),
      });
      const json = (await res.json()) as ApiResponse<DocDetailDTO>;
      if (!res.ok || !json.ok) {
        setFeedback({ type: "error", text: !json.ok ? json.error.message : "保存失败" });
        return;
      }
      setActiveSlug(json.data.slug);
      setActiveAuthorId(json.data.authorId);
      setCustomSlug(json.data.slug);
      await loadDocs();
      setFeedback({
        type: "ok",
        text: isEdit ? "文档已保存更新" : `已发布文档（slug: ${json.data.slug}）`,
      });
    } catch {
      setFeedback({ type: "error", text: "网络异常，保存失败" });
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(doc: DocSummaryDTO) {
    if (deletingSlug === doc.slug) return;
    if (!window.confirm(`确认删除文档《${doc.title}》吗？`)) return;
    setDeletingSlug(doc.slug);
    setFeedback(null);
    try {
      const res = await fetch(`/api/v1/docs/${encodeURIComponent(doc.slug)}`, {
        method: "DELETE",
        credentials: "same-origin",
      });
      const json = (await res.json()) as ApiResponse<unknown>;
      if (!res.ok || !json.ok) {
        setFeedback({ type: "error", text: !json.ok ? json.error.message : "删除失败" });
        return;
      }
      if (activeSlug === doc.slug) startCreate();
      await loadDocs();
      setFeedback({ type: "ok", text: `已删除文档《${doc.title}》` });
    } catch {
      setFeedback({ type: "error", text: "网络异常，删除失败" });
    } finally {
      setDeletingSlug(null);
    }
  }

  return (
    <div className="grid gap-5 lg:grid-cols-12">
      {/* 左侧文档目录 */}
      <aside className="space-y-3 lg:col-span-4">
        <button
          type="button"
          onClick={startCreate}
          className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white shadow-xs hover:bg-indigo-700"
        >
          <Plus className="h-4 w-4" />
          撰写新文档
        </button>

        <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
          {loadingList ? (
            <div className="p-6 text-center text-xs text-slate-400">加载文档中...</div>
          ) : docs.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-400">暂无文档，点击上方撰写</div>
          ) : (
            docs.map((doc) => {
              const canManage = currentUser.role === "ADMIN" || doc.authorId === currentUser.id;
              const selected = activeSlug === doc.slug;
              return (
                <div
                  key={doc.id}
                  className={`flex items-start justify-between gap-2 p-3.5 transition ${
                    selected ? "bg-indigo-50/70" : "hover:bg-slate-50"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => selectDoc(doc.slug)}
                    className="flex-1 text-left"
                  >
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                      <span className="font-mono font-semibold text-indigo-700">
                        {doc.team?.code}
                      </span>
                      {!doc.isPublic && <Lock className="h-3 w-3 text-amber-600" />}
                      <span>· {doc.author?.name}</span>
                      {!canManage && (
                        <span className="rounded bg-slate-100 px-1 text-[10px] text-slate-500">
                          只读
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 line-clamp-1 text-sm font-semibold text-slate-900">
                      {doc.title}
                    </div>
                  </button>

                  {canManage && (
                    <button
                      type="button"
                      disabled={deletingSlug === doc.slug}
                      onClick={() => handleDelete(doc)}
                      className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-40"
                      title="删除文档"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              );
            })
          )}
        </div>
      </aside>

      {/* 右侧编辑 / 预览双 Tab 表单 */}
      <form
        onSubmit={handleSave}
        className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 lg:col-span-8"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div className="inline-flex rounded-lg bg-slate-100 p-1 text-xs font-semibold">
            {canEditActive && (
              <button
                type="button"
                onClick={() => setTab("edit")}
                className={`inline-flex items-center gap-1 rounded-md px-3 py-1.5 ${
                  tab === "edit" ? "bg-white text-indigo-700 shadow-2xs" : "text-slate-600"
                }`}
              >
                <Pencil className="h-3.5 w-3.5" />
                Markdown 编辑
              </button>
            )}
            <button
              type="button"
              onClick={() => setTab("preview")}
              className={`inline-flex items-center gap-1 rounded-md px-3 py-1.5 ${
                tab === "preview" || !canEditActive
                  ? "bg-white text-indigo-700 shadow-2xs"
                  : "text-slate-600"
              }`}
            >
              <Eye className="h-3.5 w-3.5" />
              安全渲染预览
            </button>
          </div>

          {activeSlug && (
            <Link
              href={`/docs/${activeSlug}`}
              className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:text-indigo-800"
            >
              打开 SSR 独立阅读页
              <ExternalLink className="h-3.5 w-3.5" />
            </Link>
          )}
        </div>

        {!canEditActive && (
          <div className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs text-amber-900">
            <ShieldAlert className="h-4 w-4 shrink-0 text-amber-600" />
            当前为只读模式：仅文档作者或系统管理员（ADMIN）可编辑或删除该文档。
          </div>
        )}

        {feedback && (
          <div
            role="alert"
            className={`rounded-lg border px-3.5 py-2 text-xs ${
              feedback.type === "error"
                ? "border-rose-200 bg-rose-50 text-rose-700"
                : "border-emerald-200 bg-emerald-50 text-emerald-700"
            }`}
          >
            {feedback.text}
          </div>
        )}

        {loadingDoc ? (
          <div className="h-72 animate-pulse rounded-lg bg-slate-100" />
        ) : (
          <>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-semibold text-slate-700">文档标题 *</label>
                <input
                  type="text"
                  required
                  disabled={!canEditActive}
                  minLength={2}
                  maxLength={120}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="如：实验四 Prisma 迁移与并发控制总结"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500 disabled:bg-slate-50 disabled:text-slate-600"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  URL Slug {activeSlug ? "（创建后冻结不可变）" : "（可选，留空自动生成 ASCII 标识）"}
                </label>
                <input
                  type="text"
                  disabled={activeSlug !== null || !canEditActive}
                  value={customSlug}
                  onChange={(e) => setCustomSlug(e.target.value)}
                  placeholder="如：prisma-wal-notes"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs outline-none focus:border-indigo-500 disabled:bg-slate-100 disabled:text-slate-500"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  标签（逗号分隔）
                </label>
                <input
                  type="text"
                  disabled={!canEditActive}
                  value={tagsText}
                  onChange={(e) => setTagsText(e.target.value)}
                  placeholder="Next.js, Prisma, 实验记录"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500 disabled:bg-slate-50 disabled:text-slate-600"
                />
              </div>

              {currentUser.role === "ADMIN" && !activeSlug && (
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">归属课题组</label>
                  <select
                    value={teamId}
                    onChange={(e) => setTeamId(Number(e.target.value))}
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

              <div className="flex items-center pt-5">
                <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-slate-700">
                  <input
                    type="checkbox"
                    disabled={!canEditActive}
                    checked={isPublic}
                    onChange={(e) => setIsPublic(e.target.checked)}
                    className="rounded border-slate-300 text-indigo-600 disabled:opacity-60"
                  />
                  公开展示（取消勾选则仅本课题组登录可见）
                </label>
              </div>
            </div>

            {tab === "edit" && canEditActive ? (
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Markdown 正文 *（上限 50,000 字符；支持 GFM 表格与代码块）
                </label>
                <textarea
                  rows={12}
                  required
                  maxLength={50000}
                  value={contentMd}
                  onChange={(e) => setContentMd(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 p-3 font-mono text-xs leading-relaxed outline-none focus:border-indigo-500"
                />
              </div>
            ) : (
              <div className="min-h-[260px] rounded-lg border border-slate-200 bg-slate-50/50 p-5">
                {contentMd.trim() ? (
                  <MarkdownView content={contentMd} />
                ) : (
                  <p className="text-xs text-slate-400">暂无正文内容可预览</p>
                )}
              </div>
            )}

            {canEditActive && (
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white shadow-xs hover:bg-indigo-700 disabled:opacity-60"
                >
                  <Save className="h-4 w-4" />
                  {saving ? "保存中..." : activeSlug ? "保存修改" : "发布文档"}
                </button>
              </div>
            )}
          </>
        )}
      </form>
    </div>
  );
}
