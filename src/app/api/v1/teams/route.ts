import {
  handleApiError,
  okResponse,
  parseBoundedTextParam,
  parseJsonBody,
} from "@/lib/api-response";
import { requireAdmin } from "@/lib/auth";
import { teamCreateSchema } from "@/lib/validators";
import { createTeam, listTeams } from "@/services/team.service";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const q = parseBoundedTextParam(url.searchParams.get("q"), "q");
    const teams = await listTeams(q);
    return okResponse(teams, { meta: { total: teams.length } });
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
