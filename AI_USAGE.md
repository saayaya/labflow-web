# AI使用声明

> 本声明依据《Internet应用开发》（23306046）课程官方模板编写，随作业 1 仓库提交。  
> 课程原则：**可用AI、须声明、能解释**。

## 一、基本信息

| 项目 | 内容 |
| :--- | :--- |
| 作业名称 | 作业1 — LabFlow Web（校园课题组与课程项目协作知识平台） |
| 学号 | 23124001 |
| 姓名 | 邵俊霖 |
| 提交日期 | 2026-12-27（初版提交：2026-12-07） |

## 二、总体声明

以下两项请勾选且仅勾选一项：

- [ ] 本次作业我**未使用**任何AI工具。
- [x] 本次作业我**使用了**AI工具，已在下方如实、完整声明，并能解释所提交的代码与设计。

## 三、所用AI工具清单

| 工具名称 | 提供方/来源 | 用途概述 |
| :--- | :--- | :--- |
| Antigravity（AI 编程协作助手） | Google DeepMind | 架构细化、分阶段代码初稿生成与重构、单元测试与端到端脚本编写、文档整理与终版实机复验 |
| Antigravity（独立只读代码审查会话） | Google DeepMind | 编码前设计红队审查与编码后多轮安全、交互、无障碍及工程规范交叉复核 |
| Antigravity（内置浏览器巡检工具） | Google DeepMind | 本地生产服务实机交互回归检查与统一视口截图采集 |
| OpenAI Codex | OpenAI | 终版交付前跨仓库异构盲审、安全边界加固（邀请注册、游标分页、版本乐观锁、CSP/限流与浏览器测试）及截图更新 |

## 四、使用明细

> 说明：以下模块均在本人确立的需求边界、架构约束与安全红线下由 AI 辅助起草；标注“修改后采用”的模块均经过实机运行、多轮独立审查或跨模型复审后反复修订定稿，标注“直接采用”的为标准工程配置文件。

| 对应模块/文件 | 用途（解决了什么问题） | 提示词或交互要点 | 采用程度 |
| :--- | :--- | :--- | :--- |
| `.gitignore`, `.env.example`, `eslint.config.mjs`, `.github/workflows/ci.yml` | 搭建版本忽略规则、环境变量模板、ESLint 9 Flat Config 与双平台 GitHub Actions CI | 要求对齐 Next.js 16 / React 19 官方规则与 Node 22 环境，CI 串联 `typecheck`、`lint`、`test`、`build` 与 Chromium 浏览器 E2E | 直接采用 |
| 架构设计方案与 `docs/ai-audit-log.md` | 制定四表协同架构、API 契约与多轮审查留痕 | 要求先审设计再写代码，对照讲义 3.7 节与作业 2 对接契约逐条核验外键策略、渲染边界与安全模型 | 修改后采用 |
| `package.json`, `next.config.ts`, `src/app/layout.tsx`, `src/app/page.tsx`, `src/app/globals.css`, `src/components/Navbar.tsx`, `src/components/NavLinks.tsx` | 工程脚手架、HTTP 安全响应头、无障碍全局样式、纯 SSG 首页与路由高亮岛 | 要求锁定 `prisma@6.19.3`；根布局不调 `cookies()` 保卫 `/` 的 `○ (Static)`；补齐安全头、Skip Link 与 `:focus-visible` | 修改后采用 |
| `prisma/schema.prisma`, `prisma/migrations/*`, `prisma/seed.ts`, `src/lib/prisma.ts`, `src/app/api/v1/health/route.ts` | 四表 `Restrict` 模型、3 条迁移历史、RBAC 索引、幂等种子数据、单飞 WAL 锁与健康探针 | 要求核心外键全用 `Restrict` 防误删，补齐复合索引、旧 slug 兼容迁移、单飞 WAL 锁与生产环境防误播保护 | 修改后采用 |
| `src/lib/auth.ts`, `src/lib/security-core.ts`, `src/lib/rate-limit.ts`, `src/lib/validators.ts`, `src/lib/api-response.ts`, `src/app/api/v1/auth/*`, `src/components/LoginForm.tsx` | 身份认证、双层抗驱逐限流、双通道鉴权、封闭式 CSRF、流式限体与登录注册页 | 经多轮红队审计要求：恒定时间验密、流式 `256KB` 限体、`TRUST_PROXY=false` 隔离、非本机 `APP_ORIGIN` 独占白名单、UTF-8 72 字节口令与 Int32 边界校验 | 修改后采用 |
| `src/services/*`, `src/app/api/v1/teams/*`, `src/app/api/v1/users/route.ts`, `src/app/api/v1/tasks/*`, `src/app/api/v1/docs/*` | 课题组、脱敏成员、任务看板与知识文档服务端业务与 RESTful 路由 | 要求关键读写入 `prisma.$transaction`；修复 SQLite `dueDate NULLS LAST`、跨组 `403` 一致性、失效 Cookie 安全降级与线性时间 ReDoS 防护摘要 | 修改后采用 |
| `src/components/TaskBoard.tsx`, `src/components/tasks/*`, `src/components/DocEditor.tsx`, `src/components/TeamManager.tsx`, `src/components/WorkspaceClient.tsx`, `src/components/useModalDialog.ts`, `src/components/ConfirmDialog.tsx`, `src/components/ToastBanner.tsx`, `src/components/AuthNavStatus.tsx` | 协作工作台三列任务看板、统计概览、课题组管理与 Markdown 编辑器 | 要求拆分 800 行看板并抽离 `useModalDialog` 修复焦点抖动；`ConfirmDialog` 内联报错并达 WCAG AA 对比度；补齐文档慢保存互锁与跨 Tab 草稿提醒 | 修改后采用 |
| `src/lib/markdown-url.ts`, `src/components/MarkdownView.tsx`, `src/app/teams/*`, `src/app/docs/*`, `src/app/workspace/page.tsx`, `src/app/error.tsx`, `src/app/not-found.tsx` | SSR 页面、安全 Markdown 渲染、动态 `metadata` 与容错边界 | 要求阻断 `//evil.com`/`/\evil.com`/`/%5Cevil.com`/`/.//evil.com` 点段折叠、自适应标题降级；`/docs/[slug]` 用 `React.cache` 消双查库并保障真实 HTTP `404`/`307` | 修改后采用 |
| `src/proxy.ts`, `src/lib/invitations.ts`, `src/lib/pagination.ts`, `src/app/api/v1/teams/[id]/invitations/route.ts`, `scripts/serve.mjs`, `scripts/migrate.mjs`, `scripts/verify-ui.mjs` | 2026-12-27 跨模型复审加固：生产 CSP、管理员一次性邀请码注册、游标分页、任务乐观锁、真 socket 限流包装与 Playwright 浏览器回归 | 引入异构模型 OpenAI Codex 开展跨仓源码复审并落地修复，由本人逐项核验并通过本地全量回归与双仓库联调复测 | 修改后采用 |
| `scripts/unit.test.ts`, `scripts/verify-e2e.mjs`, `docs/api.http`, `README.md`, `docs/screenshots/*` | 16 项单元测试、27 组实机 E2E 回归、HTTP 契约集、技术文档与 6 张统一截图 | 要求补齐流式限体、CSRF 源隔离、抗驱逐限流、点段归一化、游标分页、邀请注册、CSP 与 RBAC 全量断言，统一 `1440×900` 实机截图并核对 README 与实际代码一致 | 修改后采用 |

### 附：本人主导的工程决策、架构把关与质量控制

在整个开发与迭代周期中，本人主导了以下核心工程决策与验收把关：

1. **选题演进与全栈架构拍板**：对照课程讲义 3.7 节“部门管理（`dept`）”演进路径，并提前统筹后续作业 2（AI Agent / MCP 工具链）的跨项目联调需求，确定采用 **Next.js 16 (App Router) + React 19 + TypeScript (`strict: true`) + Prisma 6 + SQLite** 全栈方案；明确划分首页/登录页 SSG（`○ Static`）、课题组与知识文档实时 SSR（`ƒ Dynamic`）及工作台 CSR 交互岛的混合渲染边界。
2. **业务权限与安全边界定型**：定义了访客、`MEMBER`、`ADMIN` 三级 RBAC 边界与核心资产外键 `onDelete: Restrict` 防误删约束；面向作业 2 实机对接审定统一 `/api/v1/*` 契约、双通道鉴权（浏览器 HttpOnly Cookie + Agent Bearer JWT）、管理员一次性邀请码准入注册与任务版本乐观锁（`X-Expected-Updated-At`）防误删机制。
3. **过程化开发与仓库规范把关**：按课程对过程化开发留痕的要求，采用 `main` + `feature/*` 功能分支与约定式提交分阶段推进；主动排查并移除了不适合入仓的个人答辩辅助笔记，确保公开仓库仅保留规范工程代码、迁移脚本、测试与文档，严格隔离 `.env` 与本地数据库文件。
4. **多轮独立盲审 + 跨模型对抗复审门禁**：为避免单一 AI 模型的审查盲区，本人主导建立了四阶段验收流程——“编码前红队审设计 → 多轮全新独立会话三维度交叉审计（后端安全、前端无障碍、综合验收）→ 引入异构工具 OpenAI Codex 开展双仓库跨服安全复审与加固 → 回到独立会话重跑全套本地构建/单测/27 组 HTTP E2E/Playwright 浏览器回归与双仓库真机联调复验”，以双平台 GitHub Actions CI 全绿作为最终发布门槛。

## 五、可解释性确认

- [x] 我能说明本作业的整体设计、各模块作用与关键代码的实现思路；
- [x] 教师抽查答辩时，我能复现并回答与AI生成内容相关的问题。

本人确认以上声明真实、准确。

学号/姓名：23124001 / 邵俊霖　日期：2026-12-27
