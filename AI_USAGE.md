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
| Antigravity（主协作 Agent） | Google DeepMind | 需求分析与方案设计、分阶段代码实现、类型检查/构建/接口回归验证、文档撰写 |
| Antigravity 独立红队子代理（`adversarial_design_reviewer`） | Google DeepMind | 编码前独立对抗式交叉审查（RBAC/CSRF/JWT 安全、Next.js 16 与 SQLite 落地坑点、过度设计裁剪） |

## 四、使用明细

| 对应模块/文件 | 用途（解决了什么问题） | 提示词或交互要点 | 采用程度 |
| --- | --- | --- | --- |
| 设计蓝图与 `docs/ai-audit-log.md` | 制定 LabFlow Web 工程设计并通过独立红队子代理完成五维对抗交叉审查，修订 v2.0 架构 | 要求结合 2026 课程讲义做工程设计，并创建只读对抗子代理挑刺修复 P0/P1/P2 问题 | 修改后采用 |
| `package.json`, `next.config.ts`, `src/app/layout.tsx`, `src/app/page.tsx`, `src/components/Navbar.tsx` | 搭建 Next.js 16 + TS 严格模式 + Tailwind v4 基础工程与纯静态 SSG 首页 | 锁定 `prisma@6.19.3`，根布局不调 `cookies()`，登录态隔离至 `AuthNavStatus.tsx` 保卫 `/` 的 `○ (Static)` | 修改后采用 |
| `prisma/schema.prisma`, `prisma/seed.ts`, `src/lib/prisma.ts`, `src/app/api/v1/health/route.ts` | 建立 4 表 `Restrict` 关系模型、幂等 `upsert` 种子数据、SQLite WAL 模式初始化与健康探针 | 按红队建议将核心外键由 `Cascade` 改为 `Restrict`，防止级联误删课题组资产 | 修改后采用 |
| `src/lib/auth.ts`, `src/lib/validators.ts`, `src/app/api/v1/auth/*`, `src/components/LoginForm.tsx` | 实现 bcrypt 加盐哈希、瘦身 JWT 实时回表、无回退双通道鉴权、封闭式 Origin CSRF 与 `/login` | 落实红队 P0-5：默认仅种 `HttpOnly` Cookie、遇 `Authorization` 头绝不回退 Cookie、注册强制 `MEMBER` | 修改后采用 |
| `src/services/team.service.ts`, `src/services/task.service.ts`, `src/app/api/v1/teams/*`, `src/app/api/v1/users/route.ts`, `src/app/api/v1/tasks/*` | 实现课题组防误删 CRUD、脱敏同组成员接口、严格 RBAC 任务接口（含逾期/48h/增量筛选） | `GET /tasks` 强制登录，禁止普通成员跨组创建或非创建者删任务，删除返审计回执 | 修改后采用 |
| `src/app/teams/page.tsx`, `src/app/workspace/page.tsx`, `src/components/TaskBoard.tsx`, `src/components/TeamManager.tsx`, `src/components/WorkspaceClient.tsx` | 实现实时 SSR `/teams` 页面与 CSR `/workspace` 三列任务看板及管理员面板 | 显式导出 `dynamic = "force-dynamic"` 防构建期冻死数据，验证右键源码直出 HTML | 修改后采用 |
| `src/services/doc.service.ts`, `src/app/api/v1/docs/*`, `src/components/MarkdownView.tsx`, `src/components/DocEditor.tsx`, `src/app/docs/*` | 实现私有文档隔离检索、不可变 ASCII `slug`、安全 Markdown 渲染（防 XSS 与协议注入）与编辑/预览双 Tab 工作台 | 禁用 `rehype-raw` + `urlTransform` 协议白名单 + 正文限长 50k；采用精简编辑/预览双 Tab | 修改后采用 |
| `docs/api.http`, `README.md` | 编写覆盖全部安全与业务场景的 HTTP Client 验证集与含 Mermaid 图谱的完整项目文档 | 对齐《平时成绩与作业说明》三大必写章节（需求分析、方案设计、运行说明） | 修改后采用 |

### 关键路径多 Agent 交叉审核与实机验证说明（呼应讲义 1.5.4）
1. **编码前多 Agent 对抗审查**：详见 [docs/ai-audit-log.md](docs/ai-audit-log.md)，独立只读子代理提前拦截了 RBAC 越权、`Cascade` 与 `409` 冲突、JWT 脏权限与 CSRF 绕过、Next.js 16 假 SSR 及 Windows `standalone` 报错等 13 项高危问题。
2. **全链路构建与实机接口验证**：执行 `tsc --noEmit`、`next build` 验证路由表静态/动态分离，并针对运行中的服务执行了登录、Bearer/Cookie 隔离、CSRF 拦截、跨组写 `403`、非空课题组删除 `409`、私有文档隔离及 XSS 转义的实机自动化回归测试。
3. **版本提交说明**：按本人授权，AI 协助在本地按 5 个功能阶段完成分支代码生成与构建验证，并推送至本人 GitHub 仓库（`saayaya/labflow-web`）；本人已在提交课程云盘前逐一核验核心代码逻辑与提交记录并承担全部责任。

## 五、可解释性确认

- [ ] 我能说明本作业的整体设计、各模块作用与关键代码的实现思路；（提交前请本人逐项复核并勾选）
- [ ] 教师抽查答辩时，我能复现并回答与AI生成内容相关的问题。（提交前请本人逐项复核并勾选）

本人确认以上声明真实、准确。

学号/姓名：＿＿＿＿＿＿＿＿　日期：＿＿＿＿＿＿＿＿
