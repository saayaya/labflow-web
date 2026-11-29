import { ensureSqlitePragmas, prisma } from "@/lib/prisma";
import { AppError, handleApiError, okResponse, parseJsonBody } from "@/lib/api-response";
import { attachAuthCookie, hashPassword, signAuthToken } from "@/lib/auth";
import { registerSchema } from "@/lib/validators";
import type { SafeUserDTO, UserRole } from "@/types/api";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    await ensureSqlitePragmas();
    const raw = await parseJsonBody<unknown>(req);
    const input = registerSchema.parse(raw);

    // 校验所选课题组存在（防止非法外键）
    const team = await prisma.team.findUnique({
      where: { id: input.teamId },
      select: { id: true, code: true, name: true },
    });
    if (!team) {
      throw new AppError(400, "VALIDATION_ERROR", "所选课题组不存在");
    }

    const passwordHash = await hashPassword(input.password);

    // 强制写死 role = "MEMBER"，彻底杜绝 Mass Assignment 提权
    const created = await prisma.user.create({
      data: {
        email: input.email,
        name: input.name,
        passwordHash,
        role: "MEMBER",
        teamId: team.id,
      },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        teamId: true,
        team: { select: { id: true, code: true, name: true } },
      },
    });

    const token = await signAuthToken(created.id);
    const userDto: SafeUserDTO = {
      id: created.id,
      email: created.email,
      name: created.name,
      role: created.role as UserRole,
      teamId: created.teamId,
      team: created.team,
    };

    const res = okResponse({ user: userDto }, { status: 201 });
    attachAuthCookie(res, token, req);
    return res;
  } catch (err) {
    return handleApiError(err);
  }
}
