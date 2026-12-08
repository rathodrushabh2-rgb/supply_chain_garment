import { ImportOrders } from "@/components/ImportOrders";
import { PageHeader } from "@/components/PageHeader";
import { requireAdmin } from "@/lib/auth";
import { today } from "@/lib/dates";
import { getCategories } from "@/lib/refs";

export const metadata = { title: "Import from Excel" };

export default async function ImportPage() {
  await requireAdmin();
  return (
    <>
      <PageHeader title="Import orders from Excel" sub="Bring your existing order sheet in as pending orders. Import each tab (category) separately." />
      <ImportOrders categories={await getCategories()} today={today()} />
    </>
  );
}
