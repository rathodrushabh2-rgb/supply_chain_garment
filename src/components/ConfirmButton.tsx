"use client";

import { useTransition } from "react";

export function ConfirmButton({ action, children, confirm: text, className = "btn-secondary" }: { action: () => Promise<string | void>; children: React.ReactNode; confirm?: string; className?: string }) {
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      className={className}
      onClick={() => {
        if (text && !window.confirm(text)) return;
        start(async () => {
          const msg = await action();
          if (msg) window.alert(msg);
        });
      }}
    >
      {pending ? "…" : children}
    </button>
  );
}

export function PrintButton({ label = "Print" }: { label?: string }) {
  return (
    <button type="button" className="btn-secondary" onClick={() => window.print()}>
      {label}
    </button>
  );
}
