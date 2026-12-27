import { cache } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Calendar, Lock, ShieldAlert, User as UserIcon } from "lucide-react";
import { AppError } from "@/lib/api-response";
import { getServerCookieUser } from "@/lib/auth";
import { makeExcerpt, docLookupSchema } from "@/lib/validators";
import { getDocBySlug } from "@/services/doc.service";
import { MarkdownView } from "@/components/MarkdownView";
import type { DocDetailDTO } from "@/types/api";

export const dynamic = "force-dynamic";

interface DocDetailPageProps {
  params: Promise<{ slug: string }>;
}

type DocLoadResult =
  | { kind: "ok"; doc: DocDetailDTO }
  | { kind: "not_found" }
  | { kind: "denied"; status: 401 | 403; message: string };

/**
 * 请求级 React.cache() 去重：generateMetadata 与页面渲染共享同一次鉴权与 SQLite 查询。
 */
const loadDocForRequest = cache(async (rawSlug: string): Promise<DocLoadResult> => {
  const parsedSlug = docLookupSchema.safeParse(rawSlug);
  if (!parsedSlug.success) {
    return { kind: "not_found" };
  }

  const user = await getServerCookieUser();
  try {
    const doc = await getDocBySlug(user, parsedSlug.data);
    return { kind: "ok", doc };
  } catch (err) {
    if (err instanceof AppError && err.status === 404) {
      return { kind: "not_found" };
    }
    if (err instanceof AppError && (err.status === 401 || err.status === 403)) {
      return { kind: "denied", status: err.status, message: err.message };
    }
    throw err;
  }
});

export async function generateMetadata({ params }: DocDetailPageProps): Promise<Metadata> {
  const { slug } = await params;
  const result = await loadDocForRequest(slug);
  if (result.kind === "ok") {
    return {
      title: result.doc.title,
      description: makeExcerpt(result.doc.contentMd, 160),
    };
  }
  if (result.kind === "denied") {
    return { title: "访问受限" };
  }
  return { title: "文档不存在" };
}

export default async function DocDetailPage({ params }: DocDetailPageProps) {
  const { slug } = await params;
  const result = await loadDocForRequest(slug);

  if (result.kind === "not_found") {
    notFound();
  }

  if (result.kind === "denied") {
    return (
      <div className="mx-auto max-w-lg rounded-2xl border border-amber-200 bg-amber-50 p-8 text-center">
        <ShieldAlert className="mx-auto h-8 w-8 text-amber-600" />
        <h1 className="mt-3 text-lg font-bold text-amber-950">访问受限</h1>
        <p className="mt-2 text-sm text-amber-900">{result.message}</p>
        <div className="mt-5 flex justify-center gap-3">
          {result.status === 401 && (
            <Link
              href={`/login?next=/docs/${encodeURIComponent(slug)}`}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"
            >
              去登录
            </Link>
          )}
          <Link
            href="/docs"
            className="rounded-lg border border-amber-300 bg-white px-4 py-2 text-sm font-medium text-amber-900 hover:bg-amber-100"
          >
            返回文档列表
          </Link>
        </div>
      </div>
    );
  }

  const { doc } = result;

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          href="/docs"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-indigo-700"
        >
          <ArrowLeft className="h-4 w-4" />
          返回知识文档广场
        </Link>
        <span className="font-mono text-xs break-all text-slate-500">
          docId={doc.id} · slug={doc.slug}
        </span>
      </div>

      <article className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs sm:p-10">
        <header className="mb-6 border-b border-slate-200 pb-5">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            {doc.team && (
              <span className="rounded bg-indigo-50 px-2.5 py-0.5 font-mono font-semibold text-indigo-700">
                [{doc.team.code}] {doc.team.name}
              </span>
            )}
            {!doc.isPublic && (
              <span className="inline-flex items-center gap-1 rounded bg-amber-100 px-2.5 py-0.5 font-semibold text-amber-800">
                <Lock className="h-3 w-3" />
                组内私有文档
              </span>
            )}
          </div>

          <h1 className="mt-3 text-2xl font-bold text-slate-900 sm:text-3xl">{doc.title}</h1>

          <div className="mt-3 flex flex-wrap items-center gap-4 text-xs text-slate-500">
            <span className="inline-flex items-center gap-1">
              <UserIcon className="h-3.5 w-3.5" />
              {doc.author?.name ?? "未知作者"}
            </span>
            <span className="inline-flex items-center gap-1">
              <Calendar className="h-3.5 w-3.5" />
              最后更新：
              {new Date(doc.updatedAt).toLocaleString("zh-CN", {
                timeZone: "Asia/Shanghai",
              })}
            </span>
          </div>

          {doc.tags.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-1.5">
              {doc.tags.map((t) => (
                <Link
                  key={t}
                  href={`/docs?tag=${encodeURIComponent(t)}`}
                  className="rounded bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700 hover:bg-indigo-50 hover:text-indigo-700"
                >
                  #{t}
                </Link>
              ))}
            </div>
          )}
        </header>

        <MarkdownView content={doc.contentMd} />
      </article>
    </div>
  );
}
