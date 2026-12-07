"use client";

import { useEffect, useRef } from "react";
import { CheckCircle2, X } from "lucide-react";

interface ToastBannerProps {
  message: string | null;
  onDismiss: () => void;
  autoHideMs?: number;
}

export function ToastBanner({ message, onDismiss, autoHideMs = 3500 }: ToastBannerProps) {
  const onDismissRef = useRef(onDismiss);

  useEffect(() => {
    onDismissRef.current = onDismiss;
  });

  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => {
      onDismissRef.current();
    }, autoHideMs);
    return () => clearTimeout(timer);
  }, [message, autoHideMs]);

  if (!message) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="flex items-center justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-800 shadow-2xs"
    >
      <span className="inline-flex items-center gap-2 font-medium">
        <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
        {message}
      </span>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="关闭提示"
        className="rounded p-1 text-emerald-700 transition hover:bg-emerald-100"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
