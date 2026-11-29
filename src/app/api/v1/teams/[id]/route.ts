import {
  handleApiError,
  okResponse,
  parseJsonBody,
  parsePositiveIntId,
} from "@/lib/api-response";
import { requireAdmin } from "@/lib/auth";
import { teamUpdateSchema } from "@/lib/validators";
import { deleteTeam, updateTeam } from "@/services/team.service";

export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function PUT(req: Request, context: RouteContext) {
  try {
    await requireAdmin(req);
    const { id: rawId } = await context.params;
    const id = parsePositiveIntId(rawId, "teamId");
    const raw = await parseJsonBody<unknown>(req);
    const input = teamUpdateSchema.parse(raw);
    const updated = await updateTeam(id, input);
    return okResponse(updated);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(req: Request, context: RouteContext) {
  try {
    await requireAdmin(req);
    const { id: rawId } = await context.params;
    const id = parsePositiveIntId(rawId, "teamId");
    const receipt = await deleteTeam(id);
    return okResponse(receipt);
  } catch (err) {
    return handleApiError(err);
  }
}
