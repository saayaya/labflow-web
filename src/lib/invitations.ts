import "server-only";
import { createHash } from "node:crypto";

export function invitationHash(teamId: number, email: string, code: string) {
  return createHash("sha256").update(JSON.stringify([teamId, email, code])).digest("hex");
}
