import { ensureSqlitePragmas, prisma } from "@/lib/prisma";
import { handleApiError, okResponse, parsePositiveIntId } from "@/lib/api-response";
import { requireAuth } from "@/lib/auth";
import type { SafeUserDTO, UserRole } from "@/types/api";

export const dynamic = "force-dynamic";

/**
 * 脱敏成员列表（供任务指派下拉框与作业 2 Agent 使用）：
 * - ADMIN 可查看全部成员（支持 ?teamId= 筛选）
 * - MEMBER 仅可查看同组成员最小投影（严禁返回 passwordHash）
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
      targetTeamId = user.teamId;
    }

    const rows = await prisma.user.findMany({
      where: targetTeamId ? { teamId: targetTeamId } : undefined,
      orderBy: { id: "asc" },
      select: {
        id: true,
        name: true,
        role: true,
        teamId: true,
        ...(user.role === "ADMIN" ? { email: true } : {}),
        team: { select: { id: true, code: true, name: true } },
      },
    });

    const data: SafeUserDTO[] = rows.map((u) => ({
      id: u.id,
      ...(user.role === "ADMIN" && "email" in u && typeof u.email === "string"
        ? { email: u.email }
        : {}),
      name: u.name,
      role: u.role as UserRole,
      teamId: u.teamId,
      team: u.team,
    }));

    return okResponse(data, { meta: { total: data.length } });
  } catch (err) {
    return handleApiError(err);
  }
}
