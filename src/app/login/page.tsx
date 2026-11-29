import { Suspense } from "react";
import { LoginForm } from "@/components/LoginForm";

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
