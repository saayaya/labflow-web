import { ensureSqlitePragmas, prisma } from "@/lib/prisma";
import { AppError, handleApiError, okResponse, parseJsonBody } from "@/lib/api-response";
import {
  attachAuthCookie,
  DUMMY_PASSWORD_HASH,
  getClientIp,
  signAuthToken,
  verifyPassword,
} from "@/lib/auth";
import { authRateLimiter } from "@/lib/rate-limit";
import { loginSchema } from "@/lib/validators";
import type { SafeUserDTO, UserRole } from "@/types/api";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    await ensureSqlitePragmas();
    const raw = await parseJsonBody<unknown>(req);
    const input = loginSchema.parse(raw);

    const rateKey = `login:${getClientIp(req)}:${input.email}`;
    const limitCheck = authRateLimiter.check(rateKey);
    if (!limitCheck.allowed) {
      throw new AppError(
        429,
        "TOO_MANY_REQUESTS",
        `登录尝试过于频繁，请 ${limitCheck.retryAfterSeconds} 秒后再试`,
        undefined,
        { "Retry-After": String(limitCheck.retryAfterSeconds) }
      );
    }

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

    // 无论邮箱是否存在均执行等耗时 bcrypt 校验，防御耗时侧信道账号枚举
    const passwordMatches = await verifyPassword(
      input.password,
      user?.passwordHash ?? DUMMY_PASSWORD_HASH
    );

    if (!user || !passwordMatches) {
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

    const payload = input.includeToken ? { user: userDto, token } : { user: userDto };
    const res = okResponse(payload);
    attachAuthCookie(res, token, req);
    return res;
  } catch (err) {
    return handleApiError(err);
  }
}
