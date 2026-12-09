"use client";

import { useMemo, useState } from "react";
import { ComboInput } from "./ComboInput";

/** Type-ahead vendor picker; a new name is added to the vendor list on save. */
export function VendorInput({ name, vendors, defaultName = "", label, required, kindLabel }: { name: string; vendors: { id: number; name: string }[]; defaultName?: string; label: string; required?: boolean; kindLabel: string }) {
  const [v, setV] = useState(defaultName ?? "");
  const opts = useMemo(() => vendors.map((x) => ({ value: x.name })), [vendors]);
  const known = vendors.find((x) => x.name.toLowerCase() === v.trim().toLowerCase());
  return (
    <div>
      <label className="label">
        {label}
        {required ? " *" : ""}
      </label>
      <ComboInput name={name} value={v} onValueChange={setV} options={opts} className="input" required={required} placeholder="Type name…" />
      <input type="hidden" name={`${name}_id`} value={known?.id ?? ""} />
      {v.trim() && !known && <p className="mt-1 text-xs font-medium text-amber-700">New {kindLabel} — will be added.</p>}
    </div>
  );
}
