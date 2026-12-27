import {
  handleApiError,
  okResponse,
  parseBoundedTextParam,
  parseJsonBody,
} from "@/lib/api-response";
import { parseListLimit, readCursor } from "@/lib/pagination";
import { requireAdmin } from "@/lib/auth";
import { teamCreateSchema } from "@/lib/validators";
import { createTeam, listTeams } from "@/services/team.service";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const q = parseBoundedTextParam(url.searchParams.get("q"), "q");
    const { teams, ...meta } = await listTeams(
      q, readCursor("teams", url.searchParams.get("cursor"))?.id, parseListLimit(url.searchParams, 200, 200)
    );
    return okResponse(teams, { meta });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: Request) {
  try {
    await requireAdmin(req);
    const raw = await parseJsonBody<unknown>(req);
    const input = teamCreateSchema.parse(raw);
    const created = await createTeam(input);
    return okResponse(created, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
