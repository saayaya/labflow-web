import "server-only";
import { z } from "zod";
import { AppError, parsePositiveIntId } from "@/lib/api-response";
import { MAX_PRISMA_INT32 } from "@/lib/validators";

const stamp = z.string().datetime().transform((s) => new Date(s));
const cursorSchema = z.object({
  resource: z.enum(["tasks", "docs", "teams", "users"]),
  id: z.number().int().positive().max(MAX_PRISMA_INT32),
  updatedAt: stamp.optional(),
  dueDate: stamp.nullable().optional(),
});
type Cursor = z.infer<typeof cursorSchema>;

// 页边界只表达排序键。权限和筛选每页重新组合，不接受来自游标的查询条件。
export function readCursor(resource: Cursor["resource"], raw: unknown, soft = false): Cursor | undefined {
  if (raw == null) return;
  if (typeof raw === "string" && /^[a-zA-Z0-9_-]{1,256}$/.test(raw)) {
    try {
      const value = cursorSchema.parse(JSON.parse(Buffer.from(raw, "base64url").toString("utf8")));
      if (
        value.resource === resource &&
        (resource === "tasks") === (value.dueDate !== undefined) &&
        (resource === "tasks" || resource === "docs") === (value.updatedAt !== undefined)
      ) return value;
    } catch {
      // 非法 API 查询统一返回 400，SSR 直接展示第一页。
    }
  }
  if (!soft) throw new AppError(400, "VALIDATION_ERROR", "分页游标无效，请从第一页开始");
}

export function pageMeta(total: number, limit: number, next: Cursor | null) {
  return {
    total, limit, hasMore: next !== null,
    nextCursor: next ? Buffer.from(JSON.stringify(next)).toString("base64url") : null,
  };
}

export function parseListLimit(sp: URLSearchParams, fallback: number, cap: number) {
  const raw = sp.get("limit");
  return raw === null ? fallback : Math.min(parsePositiveIntId(raw, "limit"), cap);
}

/** 先按更新时间降序，再按唯一主键升序。 */
export function afterUpdate(cursor: Cursor) {
  return {
    OR: [
      { updatedAt: { lt: cursor.updatedAt! } },
      { updatedAt: cursor.updatedAt!, id: { gt: cursor.id } },
    ],
  };
}
