# AI 使用声明

> 《Internet应用开发》（课程号 `23306046`）作业 1 随仓提交声明。  
> 课程原则：**可用 AI、须声明、能解释**。

## 一、基本信息

| 项目 | 内容 |
| :--- | :--- |
| 作业名称 | 作业 1 — LabFlow Web 全栈动态网站 |
| 学号 | 23124001 |
| 姓名 | 邵俊霖 |
| 提交日期 | 2026-12-27（初版提交：2026-12-07） |

## 二、总体声明

以下两项请勾选且仅勾选一项：

- [ ] 本次作业我**未使用**任何 AI 工具。
- [x] 本次作业我**使用了** AI 工具，已在下方如实、完整声明，并能解释所提交的代码与设计。

## 三、所用 AI 工具清单

| 工具名称 | 提供方/来源 | 用途概述 |
| :--- | :--- | :--- |
| Antigravity（AI 编程协作助手） | Google DeepMind | 架构细化、分阶段代码初稿生成与重构、单元测试与端到端脚本编写、文档整理与终版实机复验 |
| Antigravity（独立只读代码审查会话） | Google DeepMind | 编码前设计红队审查与编码后多轮安全、交互、无障碍及工程规范交叉复核 |
| Antigravity（内置浏览器巡检工具） | Google DeepMind | 本地生产服务实机交互回归检查与统一视口截图采集 |
| OpenAI Codex | OpenAI | 终版交付前跨仓库异构盲审、安全边界加固（邀请注册、游标分页、版本乐观锁、CSP/限流与浏览器测试）及截图更新 |

### 后续修订与复核记录 · 2026-12-27

为避免单一 AI 模型的审查盲区，本人在首轮多视角审查与 CI 验收通过后，进一步引入异构工具 **OpenAI Codex** 对作业 1 与作业 2 开展跨仓库对抗式源码复审与边界加固，修订涉及：管理员按课题组与邮箱签发一次性邀请码注册、旧 slug 迁移兼容（第 3 条迁移）、游标翻页（`nextCursor`）与 `GET /api/v1/tasks/[id]`、删除任务乐观锁版本校验（`X-Expected-Updated-At`）、Node HTTP 包装真 socket 限流（`scripts/serve.mjs`）、`src/proxy.ts` 生产 CSP（静态页构建哈希与动态页 per-request nonce）、文档慢保存互锁及独立浏览器回归。

本人已完成上述全部新增改动的理解与人工复核，并通过独立验证环境重新执行了全套静态检查、生产构建、16 项单元测试、27 组 HTTP 安全回归、Playwright 真机浏览器测试与双仓库联调复验。

## 四、本人主导的工程决策、架构把关与质量控制

本项目在遵守课程规范的前提下合理采用 AI 辅助编码与多工具交叉审查，所有需求边界、技术选型、安全红线、审查流程与最终验收均由本人主导拍板并全程把关：

1. **选题演进与全栈技术架构拍板**：对照课程讲义 3.7 节“部门管理（`dept`）”演进路径，并提前统筹后续作业 2（AI Agent / MCP 工具链）的跨项目联调需求，确定采用 **Next.js 16 (App Router) + React 19 + TypeScript (`strict: true`) + Prisma 6 + SQLite** 全栈方案；明确划分首页/登录页 SSG（`○ Static`）、课题组与知识文档实时 SSR（`ƒ Dynamic`）及工作台 CSR 交互岛的混合渲染边界。
2. **业务权限边界与产品细节定型**：主导定义了访客、`MEMBER`、`ADMIN` 三级 RBAC 边界与核心资产外键 `onDelete: Restrict` 防误删约束；面向作业 2 实机对接审定统一 `/api/v1/*` 契约、双通道鉴权（浏览器 HttpOnly Cookie + Agent Bearer JWT）、管理员一次性邀请码准入注册与任务版本乐观锁防误删机制。
3. **过程化开发规范与仓库合规管理**：按课程对开发过程留痕的要求，采用 `main` + `feature/*` 功能分支与约定式提交分阶段推进；主动排查并清理不适合入仓的个人答辩辅助材料，确保公开仓库仅保留规范工程代码、迁移脚本、测试与文档，严格隔离 `.env` 与本地数据库文件。
4. **多轮独立盲审 + 跨模型对抗复审质量门禁**：本人主导建立了严苛的四阶段质量把关流程——“编码前红队审设计 → 多轮全新独立会话分维度交叉审计（后端安全、前端无障碍、课程综合评分）→ 引入异构工具 OpenAI Codex 开展双仓库跨服安全复审与加固 → 回到独立会话重跑全套本地构建/测试/浏览器/双服联调复验”，以硬验证全绿作为最终合并与发布门槛。
5. **核心实现核验与答辩责任**：本人已逐项核验四表 `Restrict` 模型、管理员一次性邀请注册事务、瘦身 JWT 实时回表、真 socket 限流与封闭式 CSRF、生产 CSP（静态哈希 + 动态 nonce）、游标分页、Markdown 安全渲染及自动化测试覆盖，对全部提交物承担责任并可在答辩抽查中独立演示与解释。

## 五、分模块 AI 辅助使用明细

> 说明：下表各模块均在本人确定的架构约束与验收标准下由 AI 辅助起草；标注“修改后采用”的模块均经过实机排障、多轮独立审查或跨模型复审后反复修订定稿，标注“直接采用”的为标准工程配置文件。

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
| `src/proxy.ts`, `src/lib/invitations.ts`, `src/lib/pagination.ts`, `src/app/api/v1/teams/[id]/invitations/route.ts`, `prisma/migrations/20261227000000_invites_slug_alias/*`, `scripts/serve.mjs`, `scripts/migrate.mjs`, `scripts/verify-ui.mjs` | 2026-12-27 跨模型复审新增：生产 CSP、一次性邀请码注册、游标分页、旧 slug 迁移、真 socket 限流包装与 Playwright 浏览器回归 | 经 OpenAI Codex 审计修复后由本人逐项核验并通过本地全量回归与跨仓库实机联调复测 | 修改后采用 |
| `scripts/unit.test.ts`, `scripts/verify-e2e.mjs`, `docs/api.http`, `README.md`, `docs/screenshots/*` | 16 项单元测试、27 组实机 E2E 回归、HTTP 契约集、技术文档与 6 张统一截图 | 补齐流式限体、CSRF 源隔离、抗驱逐限流、点段归一化、游标分页、邀请注册、CSP 与 RBAC 全量断言，统一 `1440×900` 实机截图并核对 README 与实际功能 | 修改后采用 |

## 六、可解释性确认

- [x] 我能说明本作业的整体设计、各模块作用与关键代码的实现思路；
- [x] 教师抽查答辩时，我能复现并回答与 AI 生成内容相关的问题。

本人确认以上声明真实、准确。

学号/姓名：23124001 / 邵俊霖　复核与提交日期：2026-12-27
