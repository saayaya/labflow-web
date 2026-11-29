# AI使用声明

> 本模板适用于《Internet应用开发》（23306046）两次课外作业。请将本文件复制到你的作业仓库根目录（保持文件名 `AI_USAGE.md`），如实填写后随代码一并提交。
>
> 课程原则：**可用AI、须声明、能解释**。未声明或声明不实，一经查实按学术不端处理。

## 一、基本信息

| 项目 | 内容 |
| --- | --- |
| 作业名称 | 作业1 |
| 学号 | 23124001 |
| 姓名 | 邵俊霖 |
| 提交日期 | 2026-11-29 |

## 二、总体声明

以下两项请勾选且仅勾选一项：

- [ ] 本次作业我**未使用**任何AI工具。
- [x] 本次作业我**使用了**AI工具，已在下方如实、完整声明，并能解释所提交的代码与设计。

## 三、所用AI工具清单

| 工具名称 | 提供方/来源 | 用途概述 |
| --- | --- | --- |
| Antigravity（主协作 Agent） | Google DeepMind | 需求分析与方案设计、分阶段代码初稿生成与重构、构建/单测/端到端回归验证、文档撰写 |
| Antigravity 独立对抗评审子代理（`adversarial_design_reviewer` / `adversarial_course_grader`） | Google DeepMind | 编码前设计红队审查与编码后全库严苛代码/安全/交互对抗审查与评分 |
| Antigravity 浏览器子代理（`browser`） | Google DeepMind | 本地生产服务实机交互巡检与界面截图采集 |

## 四、使用明细

| 对应模块/文件 | 用途（解决了什么问题） | 提示词或交互要点 | 采用程度 |
| --- | --- | --- | --- |
| 工程设计蓝图与 `docs/ai-audit-log.md` | **AI 生成初稿**：制定 LabFlow Web 架构，经独立红队子代理多轮对抗审查后持续修订定稿 | 结合 2026 课程讲义做工程设计，显式要求拉起对抗式子代理挑毛病并逐轮闭环修复 | 修改后采用 |
| `package.json`, `next.config.ts`, `src/app/layout.tsx`, `src/app/page.tsx`, `src/components/Navbar.tsx`, `src/components/NavLinks.tsx` | **AI 生成初稿**：搭建 Next.js 16 + TS 严格模式 + Tailwind v4 基础工程、纯 SSG 首页与客户端路由高亮岛 | 锁定 `prisma@6.19.3`，根布局不调 `cookies()`，将导航激活态与登录态隔离进微型客户端岛以保卫 `/` 的 `○ (Static)` | 修改后采用 |
| `prisma/schema.prisma`, `prisma/seed.ts`, `src/lib/prisma.ts`, `src/app/api/v1/health/route.ts` | **AI 生成初稿**：建立 4 表 `Restrict` 模型、幂等种子数据、单飞 SQLite WAL 锁与健康探针 | 经红队审查将核心外键由 `Cascade` 改 `Restrict`，补齐冷启动单飞锁并清洗演示文案 | 修改后采用 |
| `src/lib/auth.ts`, `src/lib/validators.ts`, `src/app/api/v1/auth/*`, `src/components/LoginForm.tsx` | **AI 生成初稿**：实现 bcrypt 加盐、瘦身 JWT 实时回表、双通道鉴权、封闭式 CSRF 与 `/login` | 经实机 E2E 与 Round 1 代码对抗审计两次加固：按 `TRUST_PROXY` 隔离反代头、无条件保护 `/logout` CSRF、严格正整数防布尔强转 | 修改后采用 |
| `src/services/team.service.ts`, `src/services/task.service.ts`, `src/app/api/v1/teams/*`, `src/app/api/v1/users/route.ts`, `src/app/api/v1/tasks/*` | **AI 生成初稿**：实现课题组防误删 CRUD、脱敏同组成员接口、严格 RBAC 任务接口 | 修复 SQLite `dueDate NULLS LAST` 排序与 `/users` 跨组 `403` 一致性，删除接口返回审计回执 | 修改后采用 |
| `src/app/teams/page.tsx`, `src/app/workspace/page.tsx`, `src/components/TaskBoard.tsx`, `src/components/TeamManager.tsx`, `src/components/WorkspaceClient.tsx` | **AI 生成初稿**：实现实时 SSR `/teams` 与 `/workspace` 三列任务看板（含编辑弹窗/防抖搜索/管理员筛选） | 按 Round 1 审查补齐任务编辑弹窗、300ms 搜索防抖 + `AbortController`、防连点锁、窄屏表格滚动与中文流转文案 | 修改后采用 |
| `src/services/doc.service.ts`, `src/app/api/v1/docs/*`, `src/lib/markdown-url.ts`, `src/components/MarkdownView.tsx`, `src/components/DocEditor.tsx`, `src/app/docs/*`, `src/app/not-found.tsx` | **AI 生成初稿**：实现私有文档隔离、加密随机 ASCII `slug`、安全 Markdown 渲染、编辑/预览工作台与中文 404 | 按 Round 1 审查补齐 `//evil.com` 协议相对外链拦截、标题降级保卫单页唯一 `<h1>`、非作者只读模式与 `/docs` 组合筛选 | 修改后采用 |
| `scripts/unit.test.ts`, `scripts/verify-e2e.mjs`, `docs/api.http`, `README.md` | **AI 生成初稿**：沉淀单元测试与 20 项实机端到端安全回归脚本，补齐接口测试集与实机截图文档 | 修正初稿 README 虚标“拖拽”描述，补全 `api.http` 缺失用例与 Windows 一键复现命令 | 修改后采用 |

### 关键路径多 Agent 交叉审核与实机验证说明（呼应讲义 1.5.4）
1. **三轮独立审查闭环**：完整审计记录见 [docs/ai-audit-log.md](docs/ai-audit-log.md)——涵盖编码前设计红队评审（拦截 8 项 P0 + 5 项 P1）、生产构建实机回归抓 Bug、以及编码后全库严苛对抗评分审查（Round 1 检出 1 项 P0 + 7 项 P1 并逐条落地修复）。
2. **可复现自动化验证**：测试代码已全部沉淀进仓库，评阅者可直接运行 `npm run typecheck`、`npm test`、`npm run build` 与 `npm run test:e2e`（20 项实机端到端校验）复现全部结果。
3. **开发与版本管理说明**：本项目代码初稿与分阶段集成均在本人明确指令与全程监督下借助 AI 协作完成（包括按本人授权配置 Git 并推送至本人 GitHub 仓库 `saayaya/labflow-web`）；本人已核验架构设计、安全防线与全部核心模块逻辑，对提交物承担全部责任并可在答辩抽查中逐一解释。

## 五、可解释性确认

- [x] 我能说明本作业的整体设计、各模块作用与关键代码的实现思路；
- [x] 教师抽查答辩时，我能复现并回答与AI生成内容相关的问题。

本人确认以上声明真实、准确。

学号/姓名：23124001 / 邵俊霖　日期：2026-11-29
