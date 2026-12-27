import { invitationHash } from "@/lib/invitations";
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

    const invitation = {
      id: input.teamId,
      invitationHash: invitationHash(input.teamId, input.email, input.invitationCode),
    };
    const invalid = new AppError(403, "FORBIDDEN", "邀请不匹配、已过期或已使用");
    if (await prisma.user.findUnique({ where: { email: input.email }, select: { id: true } })) {
      throw new AppError(409, "CONFLICT", "该邮箱已注册，请直接登录");
    }
    const valid = await prisma.team.findFirst({
      where: { ...invitation, invitationExpiresAt: { gt: new Date() } },
      select: { id: true },
    });
    if (!valid) throw invalid;

    const passwordHash = await hashPassword(input.password);
    const created = await prisma.$transaction(async (tx) => {
      // 在同一写事务中重新校验并消费，注册失败时自动回滚。
      const claim = await tx.team.updateMany({
        where: { ...invitation, invitationExpiresAt: { gt: new Date() } },
        data: { invitationHash: null, invitationExpiresAt: null },
      });
      if (claim.count !== 1) throw invalid;
      return tx.user.create({
        data: {
          email: input.email,
          name: input.name,
          passwordHash,
          role: "MEMBER",
          teamId: input.teamId,
        },
        select: {
          id: true, email: true, name: true, role: true, teamId: true,
          team: { select: { id: true, code: true, name: true } },
        },
      });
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
