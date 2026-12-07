import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getServerCookieUser } from "@/lib/auth";
import { WorkspaceClient } from "@/components/WorkspaceClient";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "协作工作台",
  description: "管理课题组任务看板、课题组资料与 Markdown 知识文档。",
};

export default async function WorkspacePage() {
  const user = await getServerCookieUser();
  if (!user) {
    redirect("/login?next=/workspace");
  }
  return <WorkspaceClient currentUser={user} />;
}
