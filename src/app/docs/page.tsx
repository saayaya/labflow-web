import type { Metadata } from "next";
import Link from "next/link";
import { BookOpen, Lock, Search, Tag } from "lucide-react";
import { getServerCookieUser } from "@/lib/auth";
import {
  MAX_SEARCH_QUERY_LENGTH,
  MAX_TAG_LENGTH,
  parseOptionalSafeInt32,
} from "@/lib/validators";
import { listDocs, listVisibleTags } from "@/services/doc.service";
import { readCursor } from "@/lib/pagination";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "知识文档广场",
  description: "支持按课题组、标签与关键词检索公开与组内 Markdown 技术文档。",
};

interface DocsPageProps {
  searchParams: Promise<{ q?: string; tag?: string; teamId?: string; cursor?: string }>;
}

function buildDocsHref(params: { q?: string; tag?: string; teamId?: number; cursor?: string }): string {
  const sp = new URLSearchParams();
  if (params.cursor) sp.set("cursor", params.cursor);
  if (params.teamId) sp.set("teamId", String(params.teamId));
  if (params.q) sp.set("q", params.q);
  if (params.tag) sp.set("tag", params.tag);
  const qs = sp.toString();
  return qs ? `/docs?${qs}` : "/docs";
}

export default async function DocsPage({ searchParams }: DocsPageProps) {
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim().slice(0, MAX_SEARCH_QUERY_LENGTH) : "";
  const tag = typeof sp.tag === "string" ? sp.tag.trim().slice(0, MAX_TAG_LENGTH) : "";
  const teamId = parseOptionalSafeInt32(sp.teamId);

  const [user, teams] = await Promise.all([
    getServerCookieUser(),
    prisma.team.findMany({ select: { id: true, code: true, name: true }, orderBy: { id: "asc" } }),
  ]);
  const cursor = readCursor("docs", sp.cursor, true);
  const [{ docs, nextCursor }, allTags] = await Promise.all([
    listDocs(user, {
      q: q || undefined,
      tag: tag || undefined,
      teamId,
      limit: 50,
      cursor,
    }),
    listVisibleTags(user),
  ]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="mb-1 inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700">
            实时 SSR · 私有文档按组严格隔离
          </div>
          <h1 className="text-2xl font-bold text-slate-900">知识文档广场</h1>
          <p className="mt-1 text-sm text-slate-600">
            {user
              ? `当前以 ${user.name} 身份浏览，自动展示公开文档及所属课题组内部笔记。`
              : "未登录状态下仅展示公开文档（isPublic = true），登录后可查阅所属课题组私有笔记。"}
          </p>
        </div>

        <form
          key={`${teamId ?? ""}-${q}`}
          method="GET"
          action="/docs"
          className="flex flex-wrap items-center gap-2"
        >
          {/* 保留已选标签，避免提交搜索时冲掉 tag 过滤 */}
          {tag && <input type="hidden" name="tag" value={tag} />}

          <select
            name="teamId"
            aria-label="按课题组筛选文档"
            defaultValue={teamId ? String(teamId) : ""}
            className="w-full max-w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 sm:w-auto"
          >
            <option value="">全部课题组</option>
            {teams.map((t) => (
              <option key={t.id} value={t.id}>
                [{t.code}] {t.name}
              </option>
            ))}
          </select>

          <div className="relative w-full sm:w-52">
            <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
            <input
              type="text"
              name="q"
              aria-label="搜索文档标题、正文或标签"
              defaultValue={q}
              placeholder="搜索标题、正文或标签..."
              className="w-full rounded-lg border border-slate-300 bg-white py-2 pr-3 pl-9 text-sm outline-none focus:border-indigo-500"
            />
          </div>

          <button
            type="submit"
            className="rounded-lg bg-slate-900 px-3.5 py-2 text-sm font-medium text-white transition hover:bg-slate-800"
          >
            检索
          </button>

          {(q || tag || teamId) && (
            <Link
              href="/docs"
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-600 hover:bg-slate-50"
            >
              重置
            </Link>
          )}
        </form>
      </div>

      {/* 全量可见标签快速组合过滤（保留当前 teamId 与 q） */}
      {allTags.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-500">
            <Tag className="h-3.5 w-3.5" />
            标签筛选：
          </span>
          {allTags.map((t) => {
            const active = tag === t;
            return (
              <Link
                key={t}
                aria-current={active ? "true" : undefined}
                href={buildDocsHref({
                  teamId,
                  q: q || undefined,
                  tag: active ? undefined : t,
                })}
                className={`rounded-full px-2.5 py-0.5 text-xs font-medium transition ${
                  active
                    ? "bg-indigo-600 text-white"
                    : "border border-slate-200 bg-white text-slate-600 hover:border-indigo-300 hover:text-indigo-700"
                }`}
              >
                #{t}
              </Link>
            );
          })}
        </div>
      )}

      {docs.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
          没有匹配的文档记录。你可以调整筛选条件，或进入工作台撰写新文档。
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {docs.map((doc) => (
            <article
              key={doc.id}
              className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 shadow-2xs transition hover:border-indigo-200"
            >
              <div>
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  {doc.team && (
                    <span className="rounded bg-slate-100 px-2 py-0.5 font-mono font-semibold text-slate-700">
                      {doc.team.code}
                    </span>
                  )}
                  {!doc.isPublic && (
                    <span className="inline-flex items-center gap-1 rounded bg-amber-100 px-2 py-0.5 font-medium text-amber-800">
                      <Lock className="h-3 w-3" />
                      组内私有
                    </span>
                  )}
                  <span className="font-mono text-[11px] text-slate-500">#{doc.id}</span>
                </div>

                <h2 className="mt-2.5 text-lg font-bold text-slate-900">
                  <Link href={`/docs/${doc.slug}`} className="hover:text-indigo-700">
                    {doc.title}
                  </Link>
                </h2>

                <p className="mt-2 line-clamp-3 text-sm leading-relaxed text-slate-600">
                  {doc.excerpt}
                </p>
              </div>

              <div className="mt-4 space-y-3 border-t border-slate-100 pt-3">
                {doc.tags.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {doc.tags.map((t) => (
                      <Link
                        key={t}
                        href={buildDocsHref({ teamId, q: q || undefined, tag: t })}
                        className="rounded bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-700 hover:bg-indigo-100"
                      >
                        #{t}
                      </Link>
                    ))}
                  </div>
                )}

                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span>
                    作者：{doc.author?.name ?? "未知"} · 更新于{" "}
                    {new Date(doc.updatedAt).toLocaleDateString("zh-CN", {
                      timeZone: "Asia/Shanghai",
                    })}
                  </span>
                  <Link
                    href={`/docs/${doc.slug}`}
                    className="inline-flex items-center gap-1 font-medium text-indigo-600 hover:text-indigo-800"
                  >
                    <BookOpen className="h-3.5 w-3.5" />
                    阅读全文
                  </Link>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
      {(cursor || nextCursor) && (
        <nav aria-label="文档分页" className="flex justify-end gap-6 text-sm font-semibold text-indigo-700">
          {cursor && <Link href={buildDocsHref({ q, tag, teamId })}>回到首页</Link>}
          {nextCursor && <Link href={buildDocsHref({ q, tag, teamId, cursor: nextCursor })}>下一页 →</Link>}
        </nav>
      )}
    </div>
  );
}
