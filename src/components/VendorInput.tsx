"use client";

import { useState } from "react";

/** Type-ahead vendor picker; a new name is added to the vendor list on save. */
export function VendorInput({ name, vendors, defaultName = "", label, required, kindLabel }: { name: string; vendors: { id: number; name: string }[]; defaultName?: string; label: string; required?: boolean; kindLabel: string }) {
  const [v, setV] = useState(defaultName);
  const known = vendors.find((x) => x.name.toLowerCase() === v.trim().toLowerCase());
  return (
    <div>
      <label className="label">
        {label}
        {required ? " *" : ""}
      </label>
      <input name={name} list={`dl-${name}`} value={v} onChange={(e) => setV(e.target.value)} className="input" autoComplete="off" required={required} placeholder="Type to search…" />
      <input type="hidden" name={`${name}_id`} value={known?.id ?? ""} />
      <datalist id={`dl-${name}`}>
        {vendors.map((x) => (
          <option key={x.id} value={x.name} />
        ))}
      </datalist>
      {v.trim() && !known && <p className="mt-1 text-xs font-medium text-amber-700">New {kindLabel} — will be added.</p>}
    </div>
  );
}
