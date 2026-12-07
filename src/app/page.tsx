import Link from "next/link";
import {
  ArrowRight,
  BookOpen,
  Cpu,
  FolderKanban,
  ShieldCheck,
  Users,
} from "lucide-react";

const CODE_CLS = "rounded bg-slate-100 px-1 py-0.5 font-mono text-xs text-slate-800";

/**
 * 首页严格保持纯静态生成（SSG: ○ Static），构建期一次产出 HTML，首屏零数据库等待。
 */
export default function HomePage() {
  return (
    <div className="space-y-12">
      {/* Hero */}
      <section className="rounded-2xl border border-slate-200 bg-white px-6 py-12 shadow-xs sm:px-10">
        <div className="max-w-3xl space-y-5">
          <div className="inline-flex items-center gap-2 rounded-full border border-indigo-200 bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700">
            <span>Internet 应用开发 · 2026 秋</span>
            <span className="text-indigo-300">|</span>
            <span>Next.js 16 + Prisma + SQLite</span>
          </div>

          <h1 className="text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">
            把课题组任务看板与 Markdown 知识库，收进同一座轻量全栈工作台
          </h1>

          <p className="text-base leading-relaxed text-slate-600">
            LabFlow 面向高校课程小组与科研课题组：访客可无门槛阅读公开课题组与技术文档（实时
            SSR），成员登录后进入三列任务看板与安全 Markdown 编辑器（CSR 交互岛），并向后续作业
            2 的 AI Agent / MCP 工具链开放标准 RESTful API 契约。
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <Link
              href="/workspace"
              className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-indigo-700"
            >
              进入协作工作台
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              href="/teams"
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition hover:border-indigo-300 hover:text-indigo-700"
            >
              <Users className="h-4 w-4" />
              浏览课题组 (SSR)
            </Link>
            <Link
              href="/docs"
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition hover:border-indigo-300 hover:text-indigo-700"
            >
              <BookOpen className="h-4 w-4" />
              查阅公开文档 (SSR)
            </Link>
          </div>
        </div>
      </section>

      {/* 核心能力矩阵 */}
      <section aria-labelledby="features-heading" className="space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="features-heading" className="text-xl font-bold text-slate-900">
            工程架构亮点（精准对齐课程主线）
          </h2>
          <span className="text-xs text-slate-500">本页采用 SSG 静态预渲染</span>
        </div>

        <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-4">
          <article className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs">
            <div className="mb-3 inline-flex rounded-lg bg-indigo-50 p-2 text-indigo-600">
              <Users className="h-5 w-5" />
            </div>
            <h3 className="font-semibold text-slate-900">多策略混合渲染</h3>
            <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
              首页 SSG 极速直出，<code className={CODE_CLS}>/teams</code> 与{" "}
              <code className={CODE_CLS}>/docs</code> 显式{" "}
              <code className={CODE_CLS}>force-dynamic</code> 实时 SSR，工作台仅对交互岛水合。
            </p>
          </article>

          <article className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs">
            <div className="mb-3 inline-flex rounded-lg bg-emerald-50 p-2 text-emerald-600">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <h3 className="font-semibold text-slate-900">纵深安全防线</h3>
            <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
              bcrypt 恒定时间验证、瘦身 JWT 实时回表、登录限流、封闭式 Origin CSRF 校验与 Prisma{" "}
              <code className={CODE_CLS}>Restrict</code> 防误删。
            </p>
          </article>

          <article className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs">
            <div className="mb-3 inline-flex rounded-lg bg-amber-50 p-2 text-amber-600">
              <FolderKanban className="h-5 w-5" />
            </div>
            <h3 className="font-semibold text-slate-900">看板 + 知识沉淀</h3>
            <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
              三列任务看板支持统计概览与逾期追踪；Markdown 文档默认禁原始 HTML 并白名单校验链接协议，防存储型 XSS。
            </p>
          </article>

          <article className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs">
            <div className="mb-3 inline-flex rounded-lg bg-sky-50 p-2 text-sky-600">
              <Cpu className="h-5 w-5" />
            </div>
            <h3 className="font-semibold text-slate-900">作业 2 Agent 就绪</h3>
            <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
              冻结 <code className={CODE_CLS}>/api/v1/*</code> 契约与错误码，支持 Bearer Token、
              <code className={CODE_CLS}>dueBefore</code>、
              <code className={CODE_CLS}>updatedAfter</code> 与删除审计回执。
            </p>
          </article>
        </div>
      </section>
    </div>
  );
}
