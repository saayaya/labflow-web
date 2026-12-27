import { randomBytes } from "node:crypto";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { AppError, handleApiError, okResponse, parseJsonBody, parsePositiveIntId } from "@/lib/api-response";
import { invitationHash } from "@/lib/invitations";
import { ensureSqlitePragmas, prisma } from "@/lib/prisma";
import { emailSchema } from "@/lib/validators";

export async function POST(req: Request, context: { params: Promise<{ id: string }> }) {
  try {
    await requireAdmin(req);
    const teamId = parsePositiveIntId((await context.params).id);
    const { email } = z.object({ email: emailSchema }).parse(await parseJsonBody(req));
    await ensureSqlitePragmas();
    if (await prisma.user.findUnique({ where: { email }, select: { id: true } })) {
      throw new AppError(409, "CONFLICT", "邮箱已注册，不能重复邀请");
    }
    const invitationCode = randomBytes(24).toString("hex");
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
    await prisma.team.update({
      where: { id: teamId },
      data: {
        invitationHash: invitationHash(teamId, email, invitationCode),
        invitationExpiresAt: expiresAt,
      },
      select: { id: true },
    });
    return okResponse({ invitationCode, expiresAt: expiresAt.toISOString() }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
