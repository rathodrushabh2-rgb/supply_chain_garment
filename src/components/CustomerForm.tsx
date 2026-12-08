import { ActionForm, SubmitButton } from "./ActionForm";
import { saveCustomer } from "@/app/actions/masters";

type C = { id?: number; name?: string; city?: string | null; phone?: string | null; gstin?: string | null; notes?: string | null };

export function CustomerForm({ c = {} }: { c?: C }) {
  return (
    <ActionForm action={saveCustomer} resetOnOk={!c.id} className="grid gap-3 sm:grid-cols-6">
      {c.id && <input type="hidden" name="id" value={c.id} />}
      <div className="sm:col-span-2">
        <label className="label">Name *</label>
        <input name="name" defaultValue={c.name} className="input" required />
      </div>
      <div>
        <label className="label">City</label>
        <input name="city" defaultValue={c.city ?? ""} className="input" />
      </div>
      <div>
        <label className="label">Phone</label>
        <input name="phone" defaultValue={c.phone ?? ""} className="input" inputMode="tel" />
      </div>
      <div>
        <label className="label">GSTIN</label>
        <input name="gstin" defaultValue={c.gstin ?? ""} className="input" />
      </div>
      <div className="flex items-end">
        <SubmitButton className="btn-primary w-full">{c.id ? "Save" : "Add customer"}</SubmitButton>
      </div>
      <div className="sm:col-span-6">
        <label className="label">Notes</label>
        <input name="notes" defaultValue={c.notes ?? ""} className="input" />
      </div>
    </ActionForm>
  );
}
