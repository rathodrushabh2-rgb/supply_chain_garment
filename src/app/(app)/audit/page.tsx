import { DataTable } from "@/components/DataTable";
import { PageHeader } from "@/components/PageHeader";
import { requireAdmin } from "@/lib/auth";
import { sql } from "@/lib/db";
import { dateTime } from "@/lib/format";

export const metadata = { title: "Activity log" };

export default async function AuditPage() {
  await requireAdmin();
  const rows = await sql`SELECT a.id, a.created_at, u.name AS who, a.action, a.entity, a.entity_id, a.details::text AS details
                         FROM audit_log a LEFT JOIN users u ON u.id = a.user_id ORDER BY a.id DESC LIMIT 1000`;
  return (
    <>
      <PageHeader title="Activity log" sub="Who did what (last 1000 entries)." />
      <DataTable
        columns={[
          { key: "when", label: "When" },
          { key: "who", label: "Who", bold: true },
          { key: "action", label: "Action" },
          { key: "entity", label: "On" },
          { key: "entity_id", label: "Id" },
          { key: "details", label: "Details" },
        ]}
        rows={rows.map((r) => ({ ...r, when: dateTime(r.created_at), action: r.action.replace(/_/g, " ") }))}
        fileName="activity"
      />
    </>
  );
}
