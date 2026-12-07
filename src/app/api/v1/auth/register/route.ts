import { ensureSqlitePragmas, prisma } from "@/lib/prisma";
import { AppError, handleApiError, okResponse, parseJsonBody } from "@/lib/api-response";
import { attachAuthCookie, getClientIp, hashPassword, signAuthToken } from "@/lib/auth";
import { registerAccountRateLimiter, registerIpRateLimiter } from "@/lib/rate-limit";
import { registerSchema } from "@/lib/validators";
import type { SafeUserDTO, UserRole } from "@/types/api";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const clientIp = getClientIp(req);
    const ipLimit = registerIpRateLimiter.check(`register-ip:${clientIp}`);
    if (!ipLimit.allowed) {
      throw new AppError(
        429,
        "TOO_MANY_REQUESTS",
        `当前来源注册请求过于频繁，请 ${ipLimit.retryAfterSeconds} 秒后再试`,
        undefined,
        { "Retry-After": String(ipLimit.retryAfterSeconds) }
      );
    }

    const raw = await parseJsonBody<unknown>(req);
    const input = registerSchema.parse(raw);

    const accountLimit = registerAccountRateLimiter.check(
      `register-acct:${clientIp}:${input.email}`
    );
    if (!accountLimit.allowed) {
      throw new AppError(
        429,
        "TOO_MANY_REQUESTS",
        `该邮箱注册请求过于频繁，请 ${accountLimit.retryAfterSeconds} 秒后再试`,
        undefined,
        { "Retry-After": String(accountLimit.retryAfterSeconds) }
      );
    }

    await ensureSqlitePragmas();

    // 先校验课题组与邮箱唯一性，再执行高开销 bcrypt.hash，防御重复注册 CPU 饥饿 DoS
    const [team, existingUser] = await Promise.all([
      prisma.team.findUnique({
        where: { id: input.teamId },
        select: { id: true, code: true, name: true },
      }),
      prisma.user.findUnique({
        where: { email: input.email },
        select: { id: true },
      }),
    ]);

    if (!team) {
      throw new AppError(400, "VALIDATION_ERROR", "所选课题组不存在");
    }
    if (existingUser) {
      throw new AppError(409, "CONFLICT", "该邮箱已注册，请直接登录");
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
