import { handleApiError, okResponse } from "@/lib/api-response";
import { listTeams } from "@/services/team.service";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const q = url.searchParams.get("q") ?? undefined;
    const teams = await listTeams(q);
    return okResponse(teams, { meta: { total: teams.length } });
  } catch (err) {
    return handleApiError(err);
  }
}
