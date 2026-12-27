import { randomBytes } from "node:crypto";
import { z } from "zod";

export const RESERVED_SLUGS = new Set(["new", "edit"]);
export const MAX_PRISMA_INT32 = 2_147_483_647;
export const MAX_SEARCH_QUERY_LENGTH = 100;
export const MAX_TAG_LENGTH = 24;

/**
 * 严格正 32 位整数校验器（对齐 Prisma SQLite Int 上限）：
 * 拒绝 boolean（防 z.coerce.number() 将 true 强转 1）、空串、NaN、浮点数、负数及 Int32 溢出。
 */
export function strictPositiveIntSchema(message = "参数必须为合法正整数") {
  return z.preprocess(
    (val) => {
      if (typeof val === "number") return val;
      if (typeof val === "string" && /^\d+$/.test(val.trim())) {
        return Number(val.trim());
      }
      return val;
    },
    z
      .number({ invalid_type_error: message, required_error: message })
      .int(message)
      .min(1, message)
      .max(MAX_PRISMA_INT32, message)
  );
}

/**
 * 供 SSR 页面安全解析可选正 Int32 参数，非法或溢出值静默返回 undefined 避免 SSR 500。
 */
export function parseOptionalSafeInt32(raw: unknown): number | undefined {
  if (typeof raw !== "string") return undefined;
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) return undefined;
  const num = Number(trimmed);
  if (!Number.isSafeInteger(num) || num < 1 || num > MAX_PRISMA_INT32) return undefined;
  return num;
}

export const isoDatetimeSchema = z
  .string()
  .datetime({ offset: true, message: "时间参数必须为合法的 ISO-8601 字符串（含时区）" })
  .refine((value) => Number.isFinite(Date.parse(value)), "时间或时区偏移量无效");

export const slugSchema = z
  .string()
  .trim()
  .min(3, "文档标识长度须为 3-80 个字符")
  .max(80, "文档标识长度须为 3-80 个字符")
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "文档标识仅允许小写字母、数字与连字符（如 nextjs-guide）")
  .refine((v) => !RESERVED_SLUGS.has(v), "该文档标识为系统保留词，请换一个");

// 旧标识仅用于解析历史链接。创建路径仍严格使用 slugSchema。
export const docLookupSchema = z.union([
  slugSchema,
  z.string().regex(/^[a-z0-9-]{47}--[a-f0-9]{6}$/),
]);

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .email("请输入合法的邮箱地址")
  .max(120, "邮箱长度不能超过 120 字符");

const utf8PasswordByteGuard = (s: string) => Buffer.byteLength(s, "utf8") <= 72;

export const registerSchema = z.object({
  invitationCode: z.string().trim().regex(/^[a-f0-9]{48}$/, "请输入管理员签发的 48 位邀请码"),
  email: emailSchema,
  name: z.string().trim().min(2, "姓名至少 2 个字符").max(40, "姓名最多 40 个字符"),
  password: z
    .string()
    .min(8, "密码至少 8 位")
    .max(72, "密码最多 72 个字符")
    .refine(utf8PasswordByteGuard, "密码 UTF-8 编码不能超过 72 字节（防 bcrypt 截断）"),
  teamId: strictPositiveIntSchema("请选择有效的所属课题组"),
});

export const loginSchema = z.object({
  email: emailSchema,
  password: z
    .string()
    .min(1, "请输入密码")
    .max(72, "密码长度异常")
    .refine(utf8PasswordByteGuard, "密码长度异常"),
  includeToken: z.boolean().optional().default(false),
});

export const teamCreateSchema = z.object({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .min(2, "课题组编号至少 2 位")
    .max(24, "课题组编号最多 24 位")
    .regex(/^[A-Z0-9-]+$/, "编号仅允许大写字母、数字与连字符（如 COMM-01）"),
  name: z.string().trim().min(2, "课题组名称至少 2 个字符").max(60, "课题组名称最多 60 个字符"),
  location: z.string().trim().max(80, "地点最多 80 个字符").optional().default("未指定"),
  description: z.string().trim().max(500, "简介最多 500 个字符").optional().default(""),
});

export const teamUpdateSchema = teamCreateSchema;

export const taskStatusEnum = z.enum(["TODO", "IN_PROGRESS", "DONE"]);
export const taskPriorityEnum = z.enum(["LOW", "MEDIUM", "HIGH"]);

export const taskCreateSchema = z.object({
  title: z.string().trim().min(2, "任务标题至少 2 个字符").max(120, "任务标题最多 120 个字符"),
  description: z.string().trim().max(2000, "任务描述最多 2000 个字符").optional().default(""),
  status: taskStatusEnum.optional().default("TODO"),
  priority: taskPriorityEnum.optional().default("MEDIUM"),
  dueDate: isoDatetimeSchema.nullable().optional(),
  teamId: strictPositiveIntSchema("teamId 必须为合法正整数").optional(),
  assigneeId: strictPositiveIntSchema("assigneeId 必须为合法正整数").nullable().optional(),
});

export const taskUpdateSchema = z
  .object({
    title: z.string().trim().min(2, "任务标题至少 2 个字符").max(120, "任务标题最多 120 个字符").optional(),
    description: z.string().trim().max(2000, "任务描述最多 2000 个字符").optional(),
    status: taskStatusEnum.optional(),
    priority: taskPriorityEnum.optional(),
    dueDate: isoDatetimeSchema.nullable().optional(),
    assigneeId: strictPositiveIntSchema("assigneeId 必须为合法正整数").nullable().optional(),
  })
  .refine((obj) => Object.keys(obj).length > 0, "至少提供一个需要更新的字段");

const tagsInputSchema = z.union([
  z
    .array(z.string().trim().min(1, "标签不能为空").max(MAX_TAG_LENGTH, `单个标签最多 ${MAX_TAG_LENGTH} 个字符`))
    .max(10, "单篇文档最多设置 10 个标签"),
  z.string().max(300, "标签总长度不能超过 300 字符"),
]);

const nonBlankMarkdownSchema = z
  .string()
  .min(1, "文档正文不能为空")
  .max(50_000, "单篇文档正文上限为 50,000 字符")
  .refine((s) => s.trim().length > 0, "文档正文不能仅包含空白字符");

export const docCreateSchema = z.object({
  title: z.string().trim().min(2, "文档标题至少 2 个字符").max(120, "文档标题最多 120 个字符"),
  slug: slugSchema.optional(),
  contentMd: nonBlankMarkdownSchema,
  tags: tagsInputSchema.optional().default([]),
  isPublic: z.boolean().optional().default(true),
  teamId: strictPositiveIntSchema("teamId 必须为合法正整数").optional(),
});

export const docUpdateSchema = z
  .object({
    title: z.string().trim().min(2, "文档标题至少 2 个字符").max(120, "文档标题最多 120 个字符").optional(),
    contentMd: nonBlankMarkdownSchema.optional(),
    tags: tagsInputSchema.optional(),
    isPublic: z.boolean().optional(),
  })
  .refine((obj) => Object.keys(obj).length > 0, "至少提供一个需要更新的字段");

/**
 * 将标签数组或逗号分隔字符串规范化为包裹格式 ",tag1,tag2,"，防止 SQLite contains 模糊误匹配。
 */
export function normalizeWrapTags(input: string[] | string): string {
  const rawList = Array.isArray(input) ? input : input.split(/[,，]/);
  const cleaned = Array.from(
    new Set(
      rawList
        .map((t) => t.trim().replace(/[,，]/g, ""))
        .filter((t) => t.length > 0 && t.length <= MAX_TAG_LENGTH)
    )
  ).slice(0, 10);
  return cleaned.length > 0 ? `,${cleaned.join(",")},` : "";
}

export function unwrapTags(wrapped: string): string[] {
  if (!wrapped) return [];
  return wrapped
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean);
}

/**
 * 使用加密安全随机字节生成恒定 6 位十六进制后缀的纯 ASCII slug，
 * 永远满足 slugSchema 且兼容纯中文标题。
 */
export function generateSafeAsciiSlug(title: string): string {
  const base = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48)
    .replace(/-+$/, "");
  const suffix = randomBytes(3).toString("hex");
  const prefix = base.length >= 2 && !RESERVED_SLUGS.has(base) ? base : "doc";
  return slugSchema.parse(`${prefix}-${suffix}`);
}

/**
 * 线性时间安全摘要生成（前置截断 + 非嵌套字符类），根除大文档 ReDoS 回溯风险。
 */
export function makeExcerpt(md: string, maxLen = 200): string {
  const head = md.slice(0, maxLen * 8);
  const plain = head
    .replace(/```[\s\S]*?```/g, "[代码块]")
    .replace(/`([^`\n]{1,120})`/g, "$1")
    .replace(/!?\[([^\]\[\n]{0,200})\]\(([^)\n]{1,500})\)/g, "$1")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/[>*_~|]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return plain.length > maxLen ? `${plain.slice(0, maxLen)}…` : plain;
}
