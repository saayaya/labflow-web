"use client";

import { navigateTabs } from "@/components/tab-navigation";
import { fetchList } from "@/lib/fetch-list";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Eye, ExternalLink, Lock, Pencil, Plus, Save, ShieldAlert, Trash2 } from "lucide-react";
import { ConfirmDialog } from "@/components/ConfirmDialog";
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
  onDirtyChange?: (dirty: boolean) => void;
  onWritingChange?: (busy: boolean) => void;
}

interface DraftSnapshot {
  title: string;
  customSlug: string;
  tagsText: string;
  isPublic: boolean;
  teamId: number;
  contentMd: string;
}

const DEFAULT_TEMPLATE_MD =
  "## 实验背景\n\n在这里使用 Markdown 记录实验过程、接口契约或踩坑心得。\n";

type PendingSwitchAction =
  | { kind: "create" }
  | { kind: "select"; slug: string };

export function DocEditor({ currentUser, teams, onDirtyChange, onWritingChange }: DocEditorProps) {
  const [docs, setDocs] = useState<DocSummaryDTO[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [loadingDoc, setLoadingDoc] = useState(false);
  const [activeSlug, setActiveSlug] = useState<string | null>(null);
  const [activeAuthorId, setActiveAuthorId] = useState<number | null>(currentUser.id);
  const [tab, setTab] = useState<"edit" | "preview">("edit");

  const [title, setTitle] = useState("");
  const [customSlug, setCustomSlug] = useState("");
  const [tagsText, setTagsText] = useState("");
  const [isPublic, setIsPublic] = useState(true);
  const [teamId, setTeamId] = useState<number>(currentUser.teamId);
  const [contentMd, setContentMd] = useState("");
  const [saving, setSaving] = useState(false);
  const [deletingSlug, setDeletingSlug] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<DocSummaryDTO | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [pendingSwitch, setPendingSwitch] = useState<PendingSwitchAction | null>(null);
  const [feedback, setFeedback] = useState<{ type: "error" | "ok"; text: string } | null>(null);

  const [savedSnapshot, setSavedSnapshot] = useState<DraftSnapshot>({
    title: "",
    customSlug: "",
    tagsText: "",
    isPublic: true,
    teamId: currentUser.teamId,
    contentMd: "",
  });

  const writing = useRef(false);
  const busy = saving || deletingSlug !== null;
  const selectSeqRef = useRef(0);
  const selectAbortRef = useRef<AbortController | null>(null);

  const canEditActive =
    activeSlug === null || currentUser.role === "ADMIN" || activeAuthorId === currentUser.id;

  const isDirty =
    canEditActive &&
    (title !== savedSnapshot.title ||
      customSlug !== savedSnapshot.customSlug ||
      tagsText !== savedSnapshot.tagsText ||
      isPublic !== savedSnapshot.isPublic ||
      teamId !== savedSnapshot.teamId ||
      contentMd !== savedSnapshot.contentMd);

  useEffect(() => {
    onDirtyChange?.(isDirty);
  }, [isDirty, onDirtyChange]);

  useEffect(() => {
    if (!isDirty) return;
    function handleBeforeUnload(e: BeforeUnloadEvent) {
      e.preventDefault();
      e.returnValue = "";
    }
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [isDirty]);

  const loadDocs = useCallback(async (): Promise<boolean> => {
    setLoadingList(true);
    try {
      const json = await fetchList<DocSummaryDTO>("/api/v1/docs?limit=50");
      if (!json.ok) {
        setFeedback({ type: "error", text: json.error.message });
        return false;
      }
      setDocs(json.data);
      return true;
    } catch {
      setFeedback({ type: "error", text: "网络错误，无法加载文档列表" });
      return false;
    } finally {
      setLoadingList(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetchList<DocSummaryDTO>("/api/v1/docs?limit=50")
      .then((json) => {
        if (!active) return;
        if (!json.ok) {
          setFeedback({ type: "error", text: json.error.message });
          return;
        }
        setDocs(json.data);
      })
      .catch(() => {
        if (active) {
          setFeedback({ type: "error", text: "网络错误，无法加载文档列表" });
        }
      })
      .finally(() => {
        if (active) setLoadingList(false);
      });

    return () => {
      active = false;
      selectAbortRef.current?.abort();
    };
  }, []);

  function applyStartCreate() {
    selectAbortRef.current?.abort();
    selectSeqRef.current += 1;
    setLoadingDoc(false);
    setActiveSlug(null);
    setActiveAuthorId(currentUser.id);
    setTitle("");
    setCustomSlug("");
    setTagsText("");
    setIsPublic(true);
    setTeamId(currentUser.teamId);
    setContentMd(DEFAULT_TEMPLATE_MD);
    setSavedSnapshot({
      title: "",
      customSlug: "",
      tagsText: "",
      isPublic: true,
      teamId: currentUser.teamId,
      contentMd: DEFAULT_TEMPLATE_MD,
    });
    setTab("edit");
    setFeedback(null);
  }

  async function applySelectDoc(slug: string) {
    selectAbortRef.current?.abort();
    const controller = new AbortController();
    selectAbortRef.current = controller;
    const seq = ++selectSeqRef.current;

    setLoadingDoc(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/v1/docs/${encodeURIComponent(slug)}`, {
        credentials: "same-origin",
        signal: controller.signal,
      });
      const json = (await res.json()) as ApiResponse<DocDetailDTO>;
      if (seq !== selectSeqRef.current) return;
      if (!res.ok || !json.ok) {
        setFeedback({ type: "error", text: !json.ok ? json.error.message : "加载文档失败" });
        return;
      }
      const d = json.data;
      const joinedTags = d.tags.join(", ");
      setActiveSlug(d.slug);
      setActiveAuthorId(d.authorId);
      setTitle(d.title);
      setCustomSlug(d.slug);
      setTagsText(joinedTags);
      setIsPublic(d.isPublic);
      setTeamId(d.teamId);
      setContentMd(d.contentMd);
      setSavedSnapshot({
        title: d.title,
        customSlug: d.slug,
        tagsText: joinedTags,
        isPublic: d.isPublic,
        teamId: d.teamId,
        contentMd: d.contentMd,
      });
      const editable = currentUser.role === "ADMIN" || d.authorId === currentUser.id;
      setTab(editable ? "edit" : "preview");
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      if (seq === selectSeqRef.current) {
        setFeedback({ type: "error", text: "网络异常，加载文档详情失败" });
      }
    } finally {
      if (seq === selectSeqRef.current) {
        setLoadingDoc(false);
      }
    }
  }

  function requestStartCreate() {
    if (writing.current) return;
    if (isDirty) {
      setPendingSwitch({ kind: "create" });
      return;
    }
    applyStartCreate();
  }

  function requestSelectDoc(slug: string) {
    if (writing.current) return;
    if (slug === activeSlug && !loadingDoc) return;
    if (isDirty) {
      setPendingSwitch({ kind: "select", slug });
      return;
    }
    void applySelectDoc(slug);
  }

  function confirmDiscardSwitch() {
    if (writing.current) return;
    const action = pendingSwitch;
    setPendingSwitch(null);
    if (!action) return;
    if (action.kind === "create") {
      applyStartCreate();
    } else {
      void applySelectDoc(action.slug);
    }
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!canEditActive || writing.current || loadingDoc) return;

    const trimmedTitle = title.trim();
    if (trimmedTitle.length < 2) {
      setFeedback({ type: "error", text: "文档标题至少需要 2 个非空白字符" });
      return;
    }
    if (!contentMd.trim()) {
      setFeedback({ type: "error", text: "文档正文不能为空白内容" });
      return;
    }

    writing.current = true;
    onWritingChange?.(true);
    setSaving(true);
    setFeedback(null);
    try {
      const isEdit = activeSlug !== null;
      const url = isEdit ? `/api/v1/docs/${encodeURIComponent(activeSlug)}` : "/api/v1/docs";
      const method = isEdit ? "PATCH" : "POST";
      const payload = isEdit
        ? { title: trimmedTitle, contentMd, tags: tagsText, isPublic }
        : {
            title: trimmedTitle,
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

      const d = json.data;
      const normalizedTags = d.tags.join(", ");
      setActiveSlug(d.slug);
      setActiveAuthorId(d.authorId);
      setTitle(d.title);
      setCustomSlug(d.slug);
      setContentMd(d.contentMd);
      setTagsText(normalizedTags);
      setIsPublic(d.isPublic);
      setTeamId(d.teamId);
      setSavedSnapshot({
        title: d.title,
        customSlug: d.slug,
        tagsText: normalizedTags,
        isPublic: d.isPublic,
        teamId: d.teamId,
        contentMd: d.contentMd,
      });

      const listOk = await loadDocs();
      if (listOk) {
        setFeedback({
          type: "ok",
          text: isEdit ? "文档已保存更新" : `已发布文档（slug: ${d.slug}）`,
        });
      }
    } catch {
      setFeedback({ type: "error", text: "网络异常，保存失败" });
    } finally {
      writing.current = false;
      onWritingChange?.(false);
      setSaving(false);
    }
  }

  async function confirmDeleteDoc() {
    if (!pendingDelete || writing.current || loadingDoc) return;
    writing.current = true;
    onWritingChange?.(true);
    const doc = pendingDelete;
    setDeletingSlug(doc.slug);
    setDeleteError(null);
    setFeedback(null);
    try {
      const res = await fetch(`/api/v1/docs/${encodeURIComponent(doc.slug)}`, {
        method: "DELETE",
        credentials: "same-origin",
      });
      const json = (await res.json()) as ApiResponse<unknown>;
      if (!res.ok || !json.ok) {
        setDeleteError(!json.ok ? json.error.message : "删除失败");
        return;
      }
      setPendingDelete(null);
      setDeleteError(null);
      if (activeSlug === doc.slug) {
        applyStartCreate();
      }
      const listOk = await loadDocs();
      if (listOk) {
        setFeedback({ type: "ok", text: `已删除文档《${doc.title}》` });
      }
    } catch {
      setDeleteError("网络异常，删除失败，请重试");
    } finally {
      writing.current = false;
      onWritingChange?.(false);
      setDeletingSlug(null);
    }
  }

  const showTeamSelect = currentUser.role === "ADMIN" && !activeSlug;

  return (
    <div className="grid gap-5 lg:grid-cols-12">
      {/* 左侧文档目录 */}
      <aside className="space-y-3 lg:col-span-4">
        <button
          type="button"
          disabled={busy}
          onClick={requestStartCreate}
          className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white shadow-xs transition hover:bg-indigo-700"
        >
          <Plus className="h-4 w-4" />
          撰写新文档
        </button>

        <div className="max-h-[380px] divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200 bg-white lg:max-h-[680px]">
          {loadingList ? (
            <div className="space-y-2 p-4">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-12 animate-pulse rounded-lg bg-slate-100" />
              ))}
            </div>
          ) : docs.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500">暂无文档，点击上方撰写</div>
          ) : (
            docs.map((doc) => {
              const canManage = currentUser.role === "ADMIN" || doc.authorId === currentUser.id;
              const selected = activeSlug === doc.slug;
              return (
                <div
                  key={doc.id}
                  className={`flex items-start justify-between gap-2 p-3.5 transition ${
                    selected ? "bg-indigo-50/75" : "hover:bg-slate-50"
                  }`}
                >
                  <button
                    type="button"
                    disabled={busy}
                    aria-current={selected ? "true" : undefined}
                    onClick={() => requestSelectDoc(doc.slug)}
                    className="flex-1 text-left"
                  >
                    <div
                      className={`flex flex-wrap items-center gap-1.5 text-[11px] ${
                        selected ? "text-slate-600" : "text-slate-500"
                      }`}
                    >
                      <span className="font-mono font-semibold text-indigo-700">
                        {doc.team?.code}
                      </span>
                      {!doc.isPublic && (
                        <span className="inline-flex items-center">
                          <Lock className="h-3 w-3 text-amber-600" aria-hidden="true" />
                          <span className="sr-only">组内私有</span>
                        </span>
                      )}
                      <span>· {doc.author?.name}</span>
                      {!canManage && (
                        <span className="rounded bg-slate-100 px-1 text-[10px] text-slate-600">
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
                      disabled={busy || loadingDoc}
                      onClick={() => {
                        setDeleteError(null);
                        setPendingDelete(doc);
                      }}
                      aria-label={`删除文档：${doc.title}`}
                      className="rounded-md p-1.5 text-slate-500 transition hover:bg-rose-50 hover:text-rose-600 disabled:opacity-40"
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
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-sm font-bold text-slate-900">
              {activeSlug ? `编辑文档：${title || activeSlug}` : "新建知识文档"}
            </h2>
            {isDirty && (
              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-800">
                有未保存修改
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div
              role="tablist"
              onKeyDown={navigateTabs}
              aria-label="文档编辑与预览切换"
              className="inline-flex rounded-lg bg-slate-100 p-1 text-xs font-semibold"
            >
              {canEditActive && (
                <button
                  type="button"
                  role="tab"
                  id="doc-edit-tab"
                  aria-controls="doc-content-panel"
                  tabIndex={tab === "edit" ? 0 : -1}
                  aria-selected={tab === "edit"}
                  onClick={() => setTab("edit")}
                  className={`inline-flex items-center gap-1 rounded-md px-3 py-1.5 transition ${
                    tab === "edit" ? "bg-white text-indigo-700 shadow-2xs" : "text-slate-600"
                  }`}
                >
                  <Pencil className="h-3.5 w-3.5" />
                  Markdown 编辑
                </button>
              )}
              <button
                type="button"
                role="tab"
                id="doc-preview-tab"
                aria-controls="doc-content-panel"
                tabIndex={tab === "preview" || !canEditActive ? 0 : -1}
                aria-selected={tab === "preview" || !canEditActive}
                onClick={() => setTab("preview")}
                className={`inline-flex items-center gap-1 rounded-md px-3 py-1.5 transition ${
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
        </div>

        {!canEditActive && (
          <div className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs text-amber-900">
            <ShieldAlert className="h-4 w-4 shrink-0 text-amber-600" />
            当前为只读模式：仅文档作者或系统管理员（ADMIN）可编辑或删除该文档。
          </div>
        )}

        {feedback && (
          <div
            role={feedback.type === "error" ? "alert" : "status"}
            aria-live={feedback.type === "error" ? "assertive" : "polite"}
            className={`rounded-lg border px-3.5 py-2 text-xs ${
              feedback.type === "error"
                ? "border-rose-200 bg-rose-50 text-rose-700"
                : "border-emerald-200 bg-emerald-50 text-emerald-700"
            }`}
          >
            {feedback.text}
          </div>
        )}

        <div role="tabpanel" id="doc-content-panel" aria-labelledby={`doc-${tab}-tab`}>
          <fieldset className="min-w-0 space-y-4" disabled={busy}>
            <legend className="sr-only">文档内容与可见范围</legend>
            {loadingDoc ? (
              <div className="h-72 animate-pulse rounded-lg bg-slate-100" />
            ) : (
              <>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="sm:col-span-2">
                    <label htmlFor="doc-title" className="mb-1 block text-xs font-semibold text-slate-700">
                      文档标题 *
                    </label>
                    <input
                      id="doc-title"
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
                    <label htmlFor="doc-slug" className="mb-1 block text-xs font-semibold text-slate-700">
                      URL Slug {activeSlug ? "（创建后冻结不可变）" : "（可选，留空自动生成）"}
                    </label>
                    <input
                      id="doc-slug"
                      type="text"
                      disabled={activeSlug !== null || !canEditActive}
                      minLength={3}
                      maxLength={80}
                      pattern="[a-z0-9]+(?:-[a-z0-9]+)*"
                      title="仅允许小写字母、数字与连字符（3-80 字符），例如 nextjs-guide"
                      value={customSlug}
                      onChange={(e) => setCustomSlug(e.target.value)}
                      placeholder="如：prisma-wal-notes"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs outline-none focus:border-indigo-500 disabled:bg-slate-100 disabled:text-slate-500"
                    />
                  </div>

                  <div>
                    <label htmlFor="doc-tags" className="mb-1 block text-xs font-semibold text-slate-700">
                      标签（逗号分隔，最多 10 个）
                    </label>
                    <input
                      id="doc-tags"
                      type="text"
                      disabled={!canEditActive}
                      maxLength={300}
                      value={tagsText}
                      onChange={(e) => setTagsText(e.target.value)}
                      placeholder="Next.js, Prisma, 实验记录"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500 disabled:bg-slate-50 disabled:text-slate-600"
                    />
                  </div>

                  {showTeamSelect && (
                    <div>
                      <label
                        htmlFor="doc-team"
                        className="mb-1 block text-xs font-semibold text-slate-700"
                      >
                        归属课题组
                      </label>
                      <select
                        id="doc-team"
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

                  <div className={`flex items-center ${showTeamSelect ? "sm:pt-5" : "sm:col-span-2"}`}>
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
                    <div className="mb-1 flex items-center justify-between gap-2">
                      <label htmlFor="doc-content" className="text-xs font-semibold text-slate-700">
                        Markdown 正文 *（支持 GFM 表格与代码块）
                      </label>
                      <span className="font-mono text-[11px] text-slate-500">
                        {contentMd.length.toLocaleString()} / 50,000 字符
                      </span>
                    </div>
                    <textarea
                      id="doc-content"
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
                      <MarkdownView content={contentMd} shiftHeadings="always" />
                    ) : (
                      <p className="text-xs text-slate-500">暂无正文内容可预览</p>
                    )}
                  </div>
                )}

                {canEditActive && (
                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={saving}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white shadow-xs transition hover:bg-indigo-700 disabled:opacity-60"
                    >
                      <Save className="h-4 w-4" />
                      {saving ? "保存中..." : activeSlug ? "保存修改" : "发布文档"}
                    </button>
                  </div>
                )}
              </>
            )}
          </fieldset>
        </div>
      </form>

      <ConfirmDialog
        open={pendingDelete !== null}
        title="确认删除文档"
        description={
          pendingDelete
            ? `即将永久删除文档《${pendingDelete.title}》，此操作不可撤销。`
            : ""
        }
        confirmLabel="确认删除"
        tone="danger"
        loading={pendingDelete !== null && deletingSlug === pendingDelete.slug}
        error={deleteError}
        onConfirm={confirmDeleteDoc}
        onCancel={() => {
          setPendingDelete(null);
          setDeleteError(null);
        }}
      />

      <ConfirmDialog
        open={pendingSwitch !== null}
        title="放弃当前未保存修改？"
        description="当前文档草稿仍有未保存的编辑内容，切换后将丢失这些改动。"
        confirmLabel="放弃并切换"
        cancelLabel="继续编辑"
        tone="warning"
        onConfirm={confirmDiscardSwitch}
        onCancel={() => setPendingSwitch(null)}
      />
    </div>
  );
}
