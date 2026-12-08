import { ActionForm, SubmitButton } from "./ActionForm";
import { savePayment } from "@/app/actions/dispatch";

export function PaymentForm({ customers, customerId, today }: { customers?: { id: number; name: string }[]; customerId?: number; today: string }) {
  return (
    <ActionForm action={savePayment} resetOnOk className="grid items-end gap-3 sm:grid-cols-12">
      {customerId ? (
        <input type="hidden" name="customer_id" value={customerId} />
      ) : (
        <div className="sm:col-span-3">
          <label className="label">Customer *</label>
          <select name="customer_id" className="input" required defaultValue="">
            <option value="" disabled>
              Choose…
            </option>
            {customers?.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
      )}
      <div className="sm:col-span-2">
        <label className="label">Date</label>
        <input name="pay_date" type="date" defaultValue={today} className="input" required />
      </div>
      <div className="sm:col-span-2">
        <label className="label">Amount ₹ *</label>
        <input name="amount" inputMode="decimal" className="input text-right font-semibold" required />
      </div>
      <div className="sm:col-span-2">
        <label className="label">Mode</label>
        <select name="mode" className="input">
          <option>Bank / NEFT</option>
          <option>UPI</option>
          <option>Cheque</option>
          <option>Cash</option>
          <option>Adjustment</option>
        </select>
      </div>
      <div className={customerId ? "sm:col-span-4" : "sm:col-span-2"}>
        <label className="label">Ref / cheque no</label>
        <input name="ref" className="input" />
      </div>
      <div className="sm:col-span-1">
        <SubmitButton className="btn-primary w-full">Save</SubmitButton>
      </div>
    </ActionForm>
  );
}
