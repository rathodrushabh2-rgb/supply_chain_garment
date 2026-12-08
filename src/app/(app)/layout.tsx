import { Sidebar, type NavGroup } from "@/components/Sidebar";
import { requireUser } from "@/lib/auth";
import { sql } from "@/lib/db";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const admin = user.role === "admin";
  const [[c]] = await Promise.all([
    sql`SELECT
          (SELECT count(DISTINCT s.id)::int FROM stitch_orders s JOIN stitch_status st ON st.stitch_order_id = s.id
             WHERE s.status = 'open' AND st.pending > 0 AND s.due_date < CURRENT_DATE) AS overdue,
          (SELECT coalesce(sum(ready), 0)::int FROM line_status) AS ready,
          (SELECT count(*)::int FROM cloth_orders WHERE status = 'at_designer') AS at_designer`,
  ]);
  const groups: NavGroup[] = [
    { items: [{ href: "/", label: "Dashboard", icon: "home" }] },
    {
      title: "Customer orders",
      items: [
        { href: "/orders/new", label: "New order", icon: "plus" },
        { href: "/orders", label: "All orders", icon: "orders" },
        { href: "/orders/by-design", label: "Design-wise sheet", icon: "grid" },
      ],
    },
    {
      title: "Production",
      items: [
        { href: "/cloth", label: "Cloth & design", icon: "cloth", badge: c.at_designer },
        { href: "/stitch", label: "Stitching", icon: "scissors", badge: c.overdue, tone: "red" },
        { href: "/stock", label: "Stock", icon: "box" },
        { href: "/allocate", label: "Reserve for orders", icon: "link" },
      ],
    },
    {
      title: "Dispatch",
      items: [
        { href: "/dispatch", label: "Dispatches", icon: "truck", badge: c.ready, tone: "amber" },
        ...(admin ? [{ href: "/payments", label: "Payments", icon: "rupee" }] : []),
      ],
    },
    { title: "Reports", items: [{ href: "/reports", label: "Reports", icon: "chart" }] },
    {
      title: "Masters",
      items: [
        { href: "/designs", label: "Designs", icon: "palette" },
        { href: "/customers", label: "Customers", icon: "store" },
        { href: "/vendors", label: "Vendors & tailors", icon: "users" },
        ...(admin
          ? [
              { href: "/settings", label: "Settings & users", icon: "settings" },
              { href: "/import", label: "Import from Excel", icon: "upload" },
              { href: "/audit", label: "Activity log", icon: "history" },
            ]
          : []),
      ],
    },
  ];
  return (
    <div className="min-h-screen">
      <Sidebar groups={groups} user={user} />
      <main className="min-w-0 px-4 py-5 lg:ml-56 lg:px-6 print:!ml-0 print:p-0">{children}</main>
    </div>
  );
}
