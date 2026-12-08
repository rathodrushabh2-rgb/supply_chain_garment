import { CustomerForm } from "@/components/CustomerForm";
import { DataTable, type Column } from "@/components/DataTable";
import { PageHeader } from "@/components/PageHeader";
import { requireUser } from "@/lib/auth";
import { customerSummary } from "@/lib/queries";

export const metadata = { title: "Customers" };

export default async function CustomersPage() {
  const me = await requireUser();
  const admin = me.role === "admin";
  const rows = (await customerSummary()).map((r) => ({ ...r, href: `/customers/${r.id}`, status: r.active ? "" : "Inactive" }));
  const cols: Column[] = [
    { key: "name", label: "Customer", hrefKey: "href", width: 200, bold: true },
    { key: "city", label: "City" },
    { key: "phone", label: "Phone" },
    { key: "orders", label: "Open orders", type: "int", sum: true, blankZero: true },
    { key: "ordered", label: "Ordered pcs", type: "int", sum: true, blankZero: true },
    { key: "dispatched", label: "Dispatched", type: "int", sum: true, blankZero: true },
    { key: "pending", label: "Pending", type: "int", sum: true, blankZero: true, bold: true },
    { key: "ready", label: "Ready to send", type: "int", sum: true, blankZero: true },
    ...(admin
      ? ([
          { key: "billed", label: "Billed", type: "money", sum: true, blankZero: true },
          { key: "paid", label: "Paid", type: "money", sum: true, blankZero: true },
          { key: "balance", label: "Balance", type: "money", sum: true, blankZero: true, bold: true },
        ] as Column[])
      : []),
    { key: "status", label: "", type: "badge", tones: { Inactive: "gray" } },
  ];
  return (
    <>
      <PageHeader title="Customers" sub="Parties you take orders from." />
      <details className="card-pad mb-4">
        <summary className="cursor-pointer text-sm font-semibold text-brand-700">+ Add customer</summary>
        <div className="mt-3">
          <CustomerForm />
        </div>
      </details>
      <DataTable columns={cols} rows={rows} fileName="customers" />
    </>
  );
}
