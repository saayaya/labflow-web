import { ensureSqlitePragmas, prisma } from "@/lib/prisma";
import { AppError, handleApiError, okResponse, parsePositiveIntId } from "@/lib/api-response";
import { requireAuth } from "@/lib/auth";
import type { SafeUserDTO, UserRole } from "@/types/api";

export const dynamic = "force-dynamic";

/**
 * 脱敏成员列表（供任务指派下拉框与作业 2 Agent 使用）：
 * - ADMIN 可查看全部成员（支持 ?teamId= 筛选）
 * - MEMBER 仅可查看同组成员最小投影；若显式传跨组 teamId 直接返回 403（与 /tasks 语义一致）
 */
export async function GET(req: Request) {
  try {
    await ensureSqlitePragmas();
    const { user } = await requireAuth(req);
    const url = new URL(req.url);
    const rawTeamId = url.searchParams.get("teamId");

    let targetTeamId: number | undefined;
    if (user.role === "ADMIN") {
      if (rawTeamId) {
        targetTeamId = parsePositiveIntId(rawTeamId, "teamId");
      }
    } else {
      if (rawTeamId) {
        const requested = parsePositiveIntId(rawTeamId, "teamId");
        if (requested !== user.teamId) {
          throw new AppError(403, "FORBIDDEN", "普通成员无权查看其他课题组的成员名单");
        }
      }
      targetTeamId = user.teamId;
    }

    const MAX_USERS = 200;
    const rows = await prisma.user.findMany({
      where: targetTeamId ? { teamId: targetTeamId } : undefined,
      orderBy: { id: "asc" },
      take: MAX_USERS + 1,
      select: {
        id: true,
        name: true,
        role: true,
        teamId: true,
        ...(user.role === "ADMIN" ? { email: true } : {}),
        team: { select: { id: true, code: true, name: true } },
      },
    });

    const hasMore = rows.length > MAX_USERS;
    const sliced = hasMore ? rows.slice(0, MAX_USERS) : rows;

    const data: SafeUserDTO[] = sliced.map((u) => ({
      id: u.id,
      ...(user.role === "ADMIN" && "email" in u && typeof u.email === "string"
        ? { email: u.email }
        : {}),
      name: u.name,
      role: u.role as UserRole,
      teamId: u.teamId,
      team: u.team,
    }));

    return okResponse(data, { meta: { total: data.length, limit: MAX_USERS, hasMore } });
  } catch (err) {
    return handleApiError(err);
  }
}
