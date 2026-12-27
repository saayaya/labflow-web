import { parseListLimit, readCursor } from "@/lib/pagination";
import {
  handleApiError,
  okResponse,
  parseBoundedTextParam,
  parseJsonBody,
  parsePositiveIntId,
  parseStrictIsoDateParam,
  parseTagParam,
} from "@/lib/api-response";
import { getOptionalAuth, requireAuth } from "@/lib/auth";
import { docCreateSchema } from "@/lib/validators";
import { createDoc, listDocs } from "@/services/doc.service";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    // 公开文档列表允许浏览器过期 Cookie 降级为访客视角（Authorization: Bearer 仍严格 401 绝不回退）
    const authCtx = await getOptionalAuth(req, {
      enforceCsrf: false,
      ignoreInvalidCookie: true,
    });
    const sp = new URL(req.url).searchParams;

    const rawTeamId = sp.get("teamId");

    const { docs, ...meta } = await listDocs(authCtx?.user ?? null, {
      q: parseBoundedTextParam(sp.get("q"), "q"),
      tag: parseTagParam(sp.get("tag")),
      teamId: rawTeamId ? parsePositiveIntId(rawTeamId, "teamId") : undefined,
      updatedAfter: parseStrictIsoDateParam(sp.get("updatedAfter"), "updatedAfter"),
      cursor: readCursor("docs", sp.get("cursor")),
      limit: parseListLimit(sp, 20, 100),
    });

    return okResponse(docs, { meta });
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
