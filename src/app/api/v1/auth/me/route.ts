import { handleApiError, okResponse } from "@/lib/api-response";
import { requireAuth } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const { user } = await requireAuth(req);
    return okResponse(user);
  } catch (err) {
    return handleApiError(err);
  }
}
