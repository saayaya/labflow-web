import type { Metadata } from "next";
import Link from "next/link";
import { BookOpen, FolderKanban, MapPin, Search, Users } from "lucide-react";
import { MAX_SEARCH_QUERY_LENGTH } from "@/lib/validators";
import { readCursor } from "@/lib/pagination";
import { listTeams } from "@/services/team.service";

// 必须显式声明 force-dynamic，避免 Next.js 16 在 next build 时把课题组列表冻结成静态快照
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "课题组与项目小组",
  description: "实时服务端渲染（SSR）展示全部课题组信息、成员规模与公开文档计数。",
};

interface TeamsPageProps {
  searchParams: Promise<{ q?: string; cursor?: string }>;
}

export default async function TeamsPage({ searchParams }: TeamsPageProps) {
  const { q, cursor: raw } = await searchParams;
  const keyword = typeof q === "string" ? q.trim().slice(0, MAX_SEARCH_QUERY_LENGTH) : "";
  const cursor = readCursor("teams", raw, true);
  const { teams, nextCursor } = await listTeams(keyword || undefined, cursor?.id, 50);
  const href = `/teams?q=${encodeURIComponent(keyword)}`;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="mb-1 inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700">
            实时 SSR · force-dynamic
          </div>
          <h1 className="text-2xl font-bold text-slate-900">课题组与项目小组</h1>
          <p className="mt-1 text-sm text-slate-600">
            本页在服务端直查 SQLite 并输出完整 HTML（右键“查看网页源代码”可直接验证）。
          </p>
        </div>

        <form key={keyword} method="GET" action="/teams" className="flex flex-wrap items-center gap-2">
          <div className="relative w-full sm:w-56">
            <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
            <input
              type="text"
              name="q"
              aria-label="搜索课题组编号、名称或地点"
              defaultValue={keyword}
              placeholder="搜索编号、名称或地点..."
              className="w-full rounded-lg border border-slate-300 bg-white py-2 pr-3 pl-9 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
            />
          </div>
          <button
            type="submit"
            className="rounded-lg bg-slate-900 px-3.5 py-2 text-sm font-medium text-white transition hover:bg-slate-800"
          >
            筛选
          </button>
          {keyword && (
            <Link
              href="/teams"
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-600 hover:bg-slate-50"
            >
              重置
            </Link>
          )}
        </form>
      </div>

      {teams.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
          未找到匹配的课题组。请更换关键词，或登录后由管理员创建新课题组。
        </div>
      ) : (
        <div className="grid gap-5 md:grid-cols-2">
          {teams.map((team) => (
            <article
              key={team.id}
              className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-6 shadow-2xs transition hover:border-indigo-200"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="rounded-md bg-indigo-50 px-2.5 py-1 font-mono text-xs font-semibold text-indigo-700">
                    {team.code}
                  </span>
                  <span className="inline-flex items-center gap-1 text-xs text-slate-500">
                    <MapPin className="h-3.5 w-3.5" />
                    {team.location}
                  </span>
                </div>

                <h2 className="mt-3 text-lg font-bold text-slate-900">{team.name}</h2>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">
                  {team.description || "暂无简介"}
                </p>
              </div>

              <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4 text-xs text-slate-600">
                <div className="flex flex-wrap items-center gap-4">
                  <span className="inline-flex items-center gap-1">
                    <Users className="h-3.5 w-3.5 text-slate-400" />
                    {team.counts?.members ?? 0} 名成员
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <FolderKanban className="h-3.5 w-3.5 text-slate-400" />
                    {team.counts?.tasks ?? 0} 条任务
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <BookOpen className="h-3.5 w-3.5 text-slate-400" />
                    {team.counts?.publicDocs ?? 0} 篇公开文档
                  </span>
                </div>

                <Link
                  href={`/docs?teamId=${team.id}`}
                  className="font-medium text-indigo-600 hover:text-indigo-800"
                >
                  查看公开文档 →
                </Link>
              </div>
            </article>
          ))}
        </div>
      )}
      {(cursor || nextCursor) && (
        <nav aria-label="课题组分页" className="flex justify-end gap-6 text-sm font-semibold text-indigo-700">
          {cursor && <Link href={href}>回到首页</Link>}
          {nextCursor && <Link href={`${href}&cursor=${nextCursor}`}>下一页 →</Link>}
        </nav>
      )}
    </div>
  );
}
