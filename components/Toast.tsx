"use client";

import { AlertCircle, CheckCircle2, X } from "lucide-react";

export interface ToastMessage {
  id: string;
  type: "success" | "error";
  title: string;
  description?: string;
}

export function ToastBanner({
  toast,
  onDismiss,
}: {
  toast: ToastMessage | null;
  onDismiss: () => void;
}) {
  if (!toast) return null;

  const isSuccess = toast.type === "success";

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-4 right-4 z-50 w-full max-w-sm px-4 sm:px-0"
    >
      <div
        className={`flex items-start gap-3 rounded-xl border p-3.5 shadow-2xl backdrop-blur-md ${
          isSuccess
            ? "border-emerald-500/25 bg-[#0f1714]/95 text-emerald-100"
            : "border-rose-500/25 bg-[#190f12]/95 text-rose-100"
        }`}
      >
        {isSuccess ? (
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
        ) : (
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
        )}
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold">{toast.title}</p>
          {toast.description && (
            <p className="mt-0.5 text-[11px] opacity-80">{toast.description}</p>
          )}
        </div>
        <button
          type="button"
          onClick={onDismiss}
          className="rounded p-0.5 opacity-70 hover:opacity-100"
          aria-label="Dismiss notification"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
