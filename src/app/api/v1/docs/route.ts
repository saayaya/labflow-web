import {
  AppError,
  handleApiError,
  okResponse,
  parseJsonBody,
  parsePositiveIntId,
} from "@/lib/api-response";
import { getOptionalAuth, requireAuth } from "@/lib/auth";
import { docCreateSchema } from "@/lib/validators";
import { createDoc, listDocs } from "@/services/doc.service";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const authCtx = await getOptionalAuth(req, { enforceCsrf: false });
    const sp = new URL(req.url).searchParams;

    const rawTeamId = sp.get("teamId");
    const rawLimit = sp.get("limit");
    const rawUpdatedAfter = sp.get("updatedAfter");

    let updatedAfter: Date | undefined;
    if (rawUpdatedAfter) {
      const parsed = new Date(rawUpdatedAfter);
      if (Number.isNaN(parsed.getTime())) {
        throw new AppError(400, "VALIDATION_ERROR", "updatedAfter 不是合法的 ISO-8601 时间");
      }
      updatedAfter = parsed;
    }

    const { docs, limit } = await listDocs(authCtx?.user ?? null, {
      q: sp.get("q") ?? undefined,
      tag: sp.get("tag") ?? undefined,
      teamId: rawTeamId ? parsePositiveIntId(rawTeamId, "teamId") : undefined,
      updatedAfter,
      limit: rawLimit ? parsePositiveIntId(rawLimit, "limit") : undefined,
    });

    return okResponse(docs, { meta: { total: docs.length, limit } });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: Request) {
  try {
    const { user } = await requireAuth(req);
    const raw = await parseJsonBody<unknown>(req);
    const input = docCreateSchema.parse(raw);
    const created = await createDoc(user, input);
    return okResponse(created, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
