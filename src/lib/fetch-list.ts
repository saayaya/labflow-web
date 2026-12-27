import type { ApiResponse } from "@/types/api";

/** 收集当前筛选下的完整列表。中途出错不能把半张列表展示成完整结果。 */
export async function fetchList<T extends { id: number }>(
  path: string, signal?: AbortSignal
): Promise<ApiResponse<T[]>> {
  const url = new URL(path, window.location.origin);
  const seen = new Set<string>();
  const rows = new Map<number, T>();
  for (;;) {
    const res = await fetch(url, { credentials: "same-origin", signal });
    const page = (await res.json()) as ApiResponse<T[]>;
    if (!page.ok) return page;
    if (!res.ok) throw new Error("列表请求失败");
    for (const row of page.data) rows.set(row.id, row);
    if (!page.meta?.hasMore) {
      if (page.meta?.total !== undefined && page.meta.total !== rows.size) {
        return { ok: false, error: { code: "CONFLICT", message: "列表在加载期间发生变化，请刷新重试" } };
      }
      return { ok: true, data: [...rows.values()], meta: page.meta };
    }
    const cursor = page.meta.nextCursor;
    if (!cursor || seen.has(cursor)) throw new Error("分页游标缺失或重复");
    seen.add(cursor);
    url.searchParams.set("cursor", cursor);
  }
}
