# LabFlow Web — 校园课题组与课程项目协作知识平台

> 《Internet应用开发》（课程号 `23306046`，2026 年秋季学期）作业 1 全栈动态网站项目（初始工程骨架，按阶段增量迭代中）。

## 项目简介

`LabFlow Web` 基于课程第 3 章现代全栈主线技术栈（**Next.js 16 App Router + TypeScript 严格模式 + Prisma 6 + SQLite + Tailwind CSS**）构建，从讲义 3.7 节“部门管理系统”演化而来，面向高校课题组与课程小组提供：

- **课题组管理（Team）**：公开只读展示（SSR）+ 管理员安全增改删（`Restrict` 防误删）
- **任务看板（Task）**：登录后三列看板（待办 / 进行中 / 已完成）、优先级、逾期与 48 小时内到期提醒
- **Markdown 知识文档库（KnowledgeDoc）**：安全渲染（防 XSS 与协议注入）、标签与关键词检索、公开/组内私有隔离
- **双通道认证与作业 2 契约**：浏览器侧采用 `HttpOnly` Cookie + 封闭式 CSRF 校验；外部测试脚本与后续作业 2（AI Agent / MCP Server）通过 `Authorization: Bearer <JWT>` 调用标准 `/api/v1/*` 接口

## 迭代路线

- [x] Stage 0：仓库初始化、环境模板、MIT 协议、AI 使用声明与设计红队审计留痕
- [x] Stage 1（`feature/foundation-db`）：Next.js 16 脚手架、SSG 首页、Prisma 4 表迁移与幂等 Seed、`/api/v1/health`
- [ ] Stage 2（`feature/auth`）：bcrypt + 瘦身 JWT 实时回表 + 双通道鉴权 + CSRF 防线 + `/login`
- [ ] Stage 3（`feature/teams-tasks`）：课题组/成员/任务 API + SSR `/teams` + CSR `/workspace` 看板
- [ ] Stage 4（`feature/docs-polish`）：文档 API + SSR `/docs` & `/docs/[slug]` + 编辑器 + `docs/api.http` + 终版文档
