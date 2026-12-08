import { ActionForm, SubmitButton } from "./ActionForm";
import { saveVendor } from "@/app/actions/masters";

type V = { id?: number; kind?: string; name?: string; phone?: string | null; address?: string | null; gstin?: string | null; notes?: string | null };

export const KIND_LABEL: Record<string, string> = { cloth: "Cloth vendor", design: "Design vendor (job work)", tailor: "Tailor / master" };

export function VendorForm({ v = {}, kind }: { v?: V; kind?: string }) {
  return (
    <ActionForm action={saveVendor} resetOnOk={!v.id} className="grid gap-3 sm:grid-cols-6">
      {v.id && <input type="hidden" name="id" value={v.id} />}
      {v.id ? (
        <input type="hidden" name="kind" value={v.kind} />
      ) : (
        <div>
          <label className="label">Type *</label>
          <select name="kind" defaultValue={kind ?? "cloth"} className="input">
            {Object.entries(KIND_LABEL).map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </select>
        </div>
      )}
      <div className="sm:col-span-2">
        <label className="label">Name *</label>
        <input name="name" defaultValue={v.name} className="input" required />
      </div>
      <div>
        <label className="label">Phone</label>
        <input name="phone" defaultValue={v.phone ?? ""} className="input" inputMode="tel" />
      </div>
      <div>
        <label className="label">GSTIN</label>
        <input name="gstin" defaultValue={v.gstin ?? ""} className="input" />
      </div>
      <div className="flex items-end">
        <SubmitButton className="btn-primary w-full">{v.id ? "Save" : "Add"}</SubmitButton>
      </div>
      <div className="sm:col-span-3">
        <label className="label">Address</label>
        <input name="address" defaultValue={v.address ?? ""} className="input" />
      </div>
      <div className="sm:col-span-3">
        <label className="label">Notes</label>
        <input name="notes" defaultValue={v.notes ?? ""} className="input" />
      </div>
    </ActionForm>
  );
}
