import { redirect } from "next/navigation";
import { getServerCookieUser } from "@/lib/auth";
import { WorkspaceClient } from "@/components/WorkspaceClient";

export const dynamic = "force-dynamic";

export default async function WorkspacePage() {
  const user = await getServerCookieUser();
  if (!user) {
    redirect("/login?next=/workspace");
  }
  return <WorkspaceClient currentUser={user} />;
}
