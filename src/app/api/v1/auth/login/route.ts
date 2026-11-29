import { ensureSqlitePragmas, prisma } from "@/lib/prisma";
import { AppError, handleApiError, okResponse, parseJsonBody } from "@/lib/api-response";
import { attachAuthCookie, signAuthToken, verifyPassword } from "@/lib/auth";
import { loginSchema } from "@/lib/validators";
import type { SafeUserDTO, UserRole } from "@/types/api";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    await ensureSqlitePragmas();
    const raw = await parseJsonBody<unknown>(req);
    const input = loginSchema.parse(raw);

    const user = await prisma.user.findUnique({
      where: { email: input.email },
      select: {
        id: true,
        email: true,
        name: true,
        passwordHash: true,
        role: true,
        teamId: true,
        team: { select: { id: true, code: true, name: true } },
      },
    });

    // 统一反枚举错误提示，不区分邮箱不存在还是密码错误
    if (!user) {
      throw new AppError(401, "UNAUTHORIZED", "邮箱或密码错误");
    }

    const valid = await verifyPassword(input.password, user.passwordHash);
    if (!valid) {
      throw new AppError(401, "UNAUTHORIZED", "邮箱或密码错误");
    }

    const token = await signAuthToken(user.id);
    const userDto: SafeUserDTO = {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role as UserRole,
      teamId: user.teamId,
      team: user.team,
    };

    // 默认仅种 HttpOnly Cookie 不暴露明文 JWT；仅当显式 includeToken: true（供 curl/作业2 MCP）才返回 token
    const payload = input.includeToken ? { user: userDto, token } : { user: userDto };
    const res = okResponse(payload);
    attachAuthCookie(res, token, req);
    return res;
  } catch (err) {
    return handleApiError(err);
  }
}
