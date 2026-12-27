# AI 使用声明

> 《Internet应用开发》（课程号 `23306046`）作业 1 随仓提交声明。  
> 课程原则：**可用 AI、须声明、能解释**。

## 一、基本信息

| 项目 | 内容 |
| :--- | :--- |
| 作业名称 | 作业 1 — LabFlow Web 全栈动态网站 |
| 学号 | 23124001 |
| 姓名 | 邵俊霖 |
| 提交日期 | 2026-12-07 |

## 二、总体声明

以下两项请勾选且仅勾选一项：

- [ ] 本次作业我**未使用**任何 AI 工具。
- [x] 本次作业我**使用了** AI 工具，已在下方如实、完整声明，并能解释所提交的代码与设计。

## 三、所用 AI 工具清单

| 工具名称 | 提供方/来源 | 用途概述 |
| :--- | :--- | :--- |
| Antigravity（AI 编程协作助手） | Google DeepMind | 架构细化、分阶段代码初稿生成与重构、单元测试与端到端脚本编写、文档整理 |
| Antigravity（独立只读代码审查会话） | Google DeepMind | 编码前设计红队审查与编码后多轮安全、交互、无障碍及工程规范交叉复核 |
| Antigravity（内置浏览器巡检工具） | Google DeepMind | 本地生产服务实机交互回归检查与统一视口截图采集 |

### 后续修订记录 · 2026-12-27

OpenAI Codex 参与了本轮双仓库源码审计、修复、回归和文档更新。代码改动涉及文档编辑锁定、slug 迁移、邀请注册、可连续分页、任务版本校验、限流、CSP、键盘操作及测试隔离。Codex 使用临时 SQLite、实际本机服务和浏览器生成 6 张新截图并执行跨作业验证。下方原有署名和勾选保留其原日期，不能作为学生已复核本轮新增内容的证明。

## 四、本人主导的工程决策与过程把关

本项目全部源代码、测试脚本与文档初稿均在本人明确指令与约束下由 AI 辅助生成并多轮迭代完成（包括按本人授权配置本地 Git 环境并分阶段推送至本人 GitHub 仓库 `saayaya/labflow-web`）。在整个开发周期中，本人负责以下核心工程决策与验收把关：

1. **选题定位与技术栈拍板**：结合课程讲义 3.7 节演进路径及后续作业 2（AI Agent / MCP 工具链）衔接目标，确定采用 **Next.js 16 (App Router) + React 19 + TypeScript (`strict: true`) + Prisma 6 + SQLite** 单体全栈方案，明确划分首页 SSG、列表/详情实时 SSR 与工作台 CSR 交互岛的渲染边界。
2. **版本管理与仓库合规约束**：按课程过程化开发要求，坚持采用 `main` + `feature/*` 功能分支与约定式提交按阶段推进；主动排查并移除了不适合入仓的个人答辩辅助材料，确保公开仓库仅保留规范的工程代码、迁移脚本、测试与文档，并隔离 `.env` 与本地数据库文件。
3. **多轮独立对抗审查与验收门槛**：为避免单一上下文盲区，要求在编码前与编码后分别开启全新独立会话，从后端安全、前端交互无障碍与课程评分标准多维度交叉挑错，设定“零高危安全漏洞、静态检查（`typecheck` + `eslint`）与端到端回归全绿、界面截图与实机代码一致”的最终发布标准，推动多轮闭环修复落地。
4. **核心实现核验与答辩责任**：核验四表 `Restrict` 关系模型、瘦身 JWT 实时回表与 CSRF 校验、SQLite 并发/排序策略、Markdown 安全渲染及自动化测试覆盖范围，对全部提交物承担责任并可在答辩抽查中独立复现与解释。

## 五、分模块 AI 辅助使用明细

> 说明：下表各模块的初始代码/配置稿由 AI 辅助生成；标注“修改后采用”的模块均经过实机运行或多轮独立审查发现问题后反复修订定稿，标注“直接采用”的为标准工程配置文件。

| 对应模块 / 文件 | 用途（解决了什么问题） | 关键约束与迭代修订要点 | 采用程度 |
| :--- | :--- | :--- | :--- |
| `.gitignore`, `.env.example`, `eslint.config.mjs`, `.github/workflows/ci.yml` | 搭建版本忽略规则、环境变量模板、ESLint 9 Flat Config 与 GitHub Actions CI 流水线 | 对齐 Next.js 16 / React 19 官方规则与 Node 22 运行环境，CI 串联 `typecheck`、`lint`、`test`、`migrate`、`build` 与实机 `test:e2e` | 直接采用 |
| 架构设计方案与 `docs/ai-audit-log.md` | 制定四表协同架构、API 契约与多轮审查留痕 | 经编码前红队审查与多轮代码复核持续修订，将外键策略、渲染边界、安全模型逐条对齐落地 | 修改后采用 |
| `package.json`, `next.config.ts`, `src/app/layout.tsx`, `src/app/page.tsx`, `src/app/globals.css`, `src/components/Navbar.tsx`, `src/components/NavLinks.tsx` | 工程脚手架、HTTP 安全响应头、无障碍全局样式、纯 SSG 首页与路由高亮岛 | 锁定 `prisma@6.19.3`；根布局不调用 `cookies()` 保卫 `/` 的 `○ (Static)`；补齐全局安全头、Skip Link 与 `:focus-visible` | 修改后采用 |
| `prisma/schema.prisma`, `prisma/migrations/*`, `prisma/seed.ts`, `src/lib/prisma.ts`, `src/app/api/v1/health/route.ts` | 四表 `Restrict` 模型、RBAC 查询索引、幂等种子数据、单飞 WAL 锁与健康探针 | 将核心外键由 `Cascade` 改 `Restrict`；补齐 `creatorId`/`assigneeId`/`authorId` 等索引、单飞 WAL 锁与生产环境防误播保护 | 修改后采用 |
| `src/lib/auth.ts`, `src/lib/security-core.ts`, `src/lib/rate-limit.ts`, `src/lib/validators.ts`, `src/lib/api-response.ts`, `src/app/api/v1/auth/*`, `src/components/LoginForm.tsx` | 身份认证、双层限流、双通道鉴权、封闭式 CSRF、流式限体与登录注册页 | 多轮实机排障与安全加固：恒定时间验密、独立双层抗驱逐限流、`ReadableStream` 流式 `256KB` 限体、`TRUST_PROXY=false` 隔离与非本机 `APP_ORIGIN` 独占白名单、UTF-8 72 字节密码与 Int32 边界校验 | 修改后采用 |
| `src/services/*`, `src/app/api/v1/teams/*`, `src/app/api/v1/users/route.ts`, `src/app/api/v1/tasks/*`, `src/app/api/v1/docs/*` | 课题组、脱敏成员、任务看板与知识文档服务端业务与 RESTful 路由 | 关键读写包入 `prisma.$transaction`；修复 SQLite `dueDate NULLS LAST` 排序、跨组 `403` 一致性、失效 Cookie 安全降级与线性时间 ReDoS 防护摘要 | 修改后采用 |
| `src/components/TaskBoard.tsx`, `src/components/tasks/*`, `src/components/DocEditor.tsx`, `src/components/TeamManager.tsx`, `src/components/WorkspaceClient.tsx`, `src/components/useModalDialog.ts`, `src/components/ConfirmDialog.tsx`, `src/components/ToastBanner.tsx`, `src/components/AuthNavStatus.tsx` | 协作工作台三列任务看板、统计概览、课题组管理与 Markdown 编辑器 | 拆分 800 行看板为独立子模块；抽离 `useModalDialog` 修复弹窗焦点抖动与加载期焦点逃逸；`ConfirmDialog` 支持内联报错并满足 WCAG AA 对比度；修复防抖重置状态卡死与跨 Tab 草稿丢失 | 修改后采用 |
| `src/lib/markdown-url.ts`, `src/components/MarkdownView.tsx`, `src/app/teams/*`, `src/app/docs/*`, `src/app/workspace/page.tsx`, `src/app/error.tsx`, `src/app/not-found.tsx` | SSR 页面、安全 Markdown 渲染、动态 `metadata` 与容错边界 | 阻断 `//evil.com`/`/\evil.com`/`/%5Cevil.com`/`/.//evil.com` 点段折叠、剥离 HAST `node` 属性、自适应标题降级消除 `h1->h3` 跳级；`/docs/[slug]` 引入 `React.cache` 消除双查库并确保真实 HTTP `404`/`307` | 修改后采用 |
| `scripts/unit.test.ts`, `scripts/verify-e2e.mjs`, `docs/api.http`, `README.md`, `docs/screenshots/*` | 早期版本的单元测试、实机 E2E 回归、HTTP 契约集、技术文档与统一截图 | 补齐流式限体、CSRF 源隔离、抗驱逐限流、点段归一化、安全头与 RBAC 全量断言，统一 `1440×900` 实机截图并核对 README 与实际功能 | 修改后采用 |

## 六、可解释性确认

- [x] 我能说明本作业的整体设计、各模块作用与关键代码的实现思路；
- [x] 教师抽查答辩时，我能复现并回答与 AI 生成内容相关的问题。

本人确认以上声明真实、准确。

学号/姓名：23124001 / 邵俊霖　日期：2026-12-07
