# AI使用声明

> 本模板适用于《Internet应用开发》（23306046）两次课外作业。请将本文件复制到你的作业仓库根目录（保持文件名 `AI_USAGE.md`），如实填写后随代码一并提交。
>
> 课程原则：**可用AI、须声明、能解释**。未声明或声明不实，一经查实按学术不端处理。

## 一、基本信息

| 项目 | 内容 |
| --- | --- |
| 作业名称 | 作业1 |
| 学号 | （提交云盘前请本人填写） |
| 姓名 | （提交云盘前请本人填写） |
| 提交日期 | 2026-11-29 |

## 二、总体声明

以下两项请勾选且仅勾选一项：

- [ ] 本次作业我**未使用**任何AI工具。
- [x] 本次作业我**使用了**AI工具，已在下方如实、完整声明，并能解释所提交的代码与设计。

## 三、所用AI工具清单

| 工具名称 | 提供方/来源 | 用途概述 |
| --- | --- | --- |
| Antigravity（主协作 Agent + 独立红队评审子代理） | Google DeepMind | 需求梳理、工程方案设计、多 Agent 对抗式架构与安全审查、分阶段代码实现、联调与测试验证 |

## 四、使用明细

| 对应模块/文件 | 用途（解决了什么问题） | 提示词或交互要点 | 采用程度 |
| --- | --- | --- | --- |
| 设计蓝图与 `docs/ai-audit-log.md` | 制定 LabFlow Web 全栈架构并通过独立对抗子代理执行安全、Next.js 16/SQLite 坑点与课程合规红队审查 | 结合 2026 课程讲义进行工程设计，并创建对抗式评审子代理挑刺修订 v2.0 | 修改后采用 |
| `package.json`, `next.config.ts`, `src/app/layout.tsx`, `src/app/page.tsx`, `src/components/Navbar.tsx` | 搭建 Next.js 16 + TS 严格模式 + Tailwind v4 基础工程与纯静态 SSG 首页 | 锁定 `prisma@6.19.3`，根布局不调 `cookies()`，登录态隔离至 `AuthNavStatus.tsx` 保卫 `/` 的 SSG | 修改后采用 |
| `prisma/schema.prisma`, `prisma/seed.ts`, `src/lib/prisma.ts`, `src/app/api/v1/health/route.ts` | 建立 4 表 `Restrict` 关系模型、幂等种子数据、SQLite WAL 初始化与健康探针 | 外键全部使用 `Restrict` 防误删，Seed 用 `upsert` 保证多次运行幂等 | 修改后采用 |
| `src/lib/auth.ts`, `src/lib/validators.ts`, `src/app/api/v1/auth/*`, `src/components/LoginForm.tsx` | 实现 bcrypt 加盐、瘦身 JWT 实时回表、无回退双通道鉴权、封闭式 CSRF 校验与 `/login` 双 Tab 登录注册页 | 落地红队 P0-5 全部加固：默认不返明文 token、遇 Authorization 头绝不回退 Cookie、注册强制 `role=MEMBER`、防 Open Redirect | 修改后采用 |
| `src/services/team.service.ts`, `src/services/task.service.ts`, `src/app/api/v1/teams/*`, `src/app/api/v1/users/route.ts`, `src/app/api/v1/tasks/*` | 实现课题组 Restrict 防误删 CRUD、同组脱敏成员列表、严格 RBAC 与防跨组投毒的任务接口（含逾期/48h/增量筛选） | `GET /tasks` 强制登录，普通成员禁止跨组新建任务或越权删除非本人任务；删除接口返回审计回执供作业 2 HITL 使用 | 修改后采用 |
| `src/app/teams/page.tsx`, `src/app/workspace/page.tsx`, `src/components/TaskBoard.tsx`, `src/components/TeamManager.tsx`, `src/components/WorkspaceClient.tsx` | 实现实时 SSR `/teams` 展示页、服务端鉴权 `/workspace` 与三列任务看板/管理员小组面板 | `/teams` 显式导出 `dynamic = "force-dynamic"`，确保构建期不冻死数据且网页源码直出 HTML | 修改后采用 |

> *(注：以下各功能模块将在对应 feature 分支完成并验证后增量补充)*

## 五、可解释性确认

- [ ] 我能说明本作业的整体设计、各模块作用与关键代码的实现思路；（提交前请本人逐项复核并勾选）
- [ ] 教师抽查答辩时，我能复现并回答与AI生成内容相关的问题。（提交前请本人逐项复核并勾选）

本人确认以上声明真实、准确。

学号/姓名：＿＿＿＿＿＿＿＿　日期：＿＿＿＿＿＿＿＿
