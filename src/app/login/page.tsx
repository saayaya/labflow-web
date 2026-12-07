import type { Metadata } from "next";
import { Suspense } from "react";
import { LoginForm } from "@/components/LoginForm";

export const metadata: Metadata = {
  title: "登录 / 注册",
  description: "使用 HttpOnly 安全会话登录 LabFlow 课题组协作工作台或注册新成员账号。",
};

export default function LoginPage() {
  return (
    <div className="py-4">
      <Suspense
        fallback={
          <div className="mx-auto h-96 max-w-md animate-pulse rounded-2xl border border-slate-200 bg-white" />
        }
      >
        <LoginForm />
      </Suspense>
    </div>
  );
}
