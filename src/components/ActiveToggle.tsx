"use client";

import { useTransition } from "react";

export function ActiveToggle({ active, action, label = "customer" }: { active: boolean; action: (active: boolean) => Promise<void>; label?: string }) {
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      className="btn-secondary btn-sm"
      onClick={() => {
        if (active && !confirm(`Hide this ${label} from lists? Old records stay.`)) return;
        start(() => action(!active));
      }}
    >
      {active ? "Deactivate" : "Activate again"}
    </button>
  );
}
