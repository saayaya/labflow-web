import { randomBytes } from "node:crypto";
import { z } from "zod";

export const RESERVED_SLUGS = new Set(["new", "edit"]);

/**
 * 严格正整数校验器：
 * 允许合法安全正整数或纯数字字符串，彻底拒绝 boolean（规避 z.coerce.number() 将 true 转为 1 的漏洞）、
 * 空字符串、NaN、浮点数与负数。
 */
export function strictPositiveIntSchema(message = "参数必须为正整数") {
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
      .positive(message)
      .refine((n) => Number.isSafeInteger(n), message)
  );
}

export const slugSchema = z
  .string()
  .trim()
  .min(3, "文档标识长度须为 3-80 个字符")
  .max(80, "文档标识长度须为 3-80 个字符")
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "文档标识仅允许小写字母、数字与连字符（如 nextjs-guide）")
  .refine((v) => !RESERVED_SLUGS.has(v), "该文档标识为系统保留词，请换一个");

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .email("请输入合法的邮箱地址")
  .max(120, "邮箱长度不能超过 120 字符");

export const registerSchema = z.object({
  email: emailSchema,
  name: z.string().trim().min(2, "姓名至少 2 个字符").max(40, "姓名最多 40 个字符"),
  password: z.string().min(8, "密码至少 8 位").max(72, "密码最多 72 位"),
  teamId: strictPositiveIntSchema("请选择有效的所属课题组"),
});

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, "请输入密码").max(72, "密码长度异常"),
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
  dueDate: z
    .string()
    .datetime({ offset: true, message: "截止日期必须为合法的 ISO-8601 时间字符串" })
    .nullable()
    .optional(),
  teamId: strictPositiveIntSchema("teamId 必须为正整数").optional(),
  assigneeId: strictPositiveIntSchema("assigneeId 必须为正整数").nullable().optional(),
});

export const taskUpdateSchema = z
  .object({
    title: z.string().trim().min(2, "任务标题至少 2 个字符").max(120, "任务标题最多 120 个字符").optional(),
    description: z.string().trim().max(2000, "任务描述最多 2000 个字符").optional(),
    status: taskStatusEnum.optional(),
    priority: taskPriorityEnum.optional(),
    dueDate: z
      .string()
      .datetime({ offset: true, message: "截止日期必须为合法的 ISO-8601 时间字符串" })
      .nullable()
      .optional(),
    assigneeId: strictPositiveIntSchema("assigneeId 必须为正整数").nullable().optional(),
  })
  .refine((obj) => Object.keys(obj).length > 0, "至少提供一个需要更新的字段");

export const docCreateSchema = z.object({
  title: z.string().trim().min(2, "文档标题至少 2 个字符").max(120, "文档标题最多 120 个字符"),
  slug: slugSchema.optional(),
  contentMd: z
    .string()
    .min(1, "文档正文不能为空")
    .max(50_000, "单篇文档正文上限为 50,000 字符"),
  tags: z.union([z.array(z.string()), z.string()]).optional().default([]),
  isPublic: z.boolean().optional().default(true),
  teamId: strictPositiveIntSchema("teamId 必须为正整数").optional(),
});

export const docUpdateSchema = z
  .object({
    title: z.string().trim().min(2, "文档标题至少 2 个字符").max(120, "文档标题最多 120 个字符").optional(),
    contentMd: z
      .string()
      .min(1, "文档正文不能为空")
      .max(50_000, "单篇文档正文上限为 50,000 字符")
      .optional(),
    tags: z.union([z.array(z.string()), z.string()]).optional(),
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
        .filter((t) => t.length > 0 && t.length <= 24)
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
    .slice(0, 48);
  const suffix = randomBytes(3).toString("hex");
  const prefix = base.length >= 2 && !RESERVED_SLUGS.has(base) ? base : "doc";
  return `${prefix}-${suffix}`;
}
