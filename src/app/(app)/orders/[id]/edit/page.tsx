import { notFound, redirect } from "next/navigation";
import { OrderForm } from "@/components/OrderForm";
import { PageHeader } from "@/components/PageHeader";
import { requireUser } from "@/lib/auth";
import { sql } from "@/lib/db";
import { orderGridRows } from "@/lib/orderRows";
import { getCategories, getCustomers, getRates, getVariants } from "@/lib/refs";

export const metadata = { title: "Edit order" };

export default async function EditOrderPage({ params }: { params: Promise<{ id: string }> }) {
  const me = await requireUser();
  const admin = me.role === "admin";
  const id = Number((await params).id);
  if (!Number.isInteger(id)) notFound();
  const [o] = await sql`SELECT o.*, c.name AS customer FROM customer_orders o JOIN customers c ON c.id = o.customer_id WHERE o.id = ${id}`;
  if (!o) notFound();
  if (o.status === "cancelled") redirect(`/orders/${id}`);
  const [rows, customers, variants, categories, rates] = await Promise.all([
    orderGridRows(id, admin),
    getCustomers(),
    getVariants(),
    getCategories(),
    admin ? getRates() : Promise.resolve({}),
  ]);
  return (
    <>
      <PageHeader title={`Edit order ${o.order_no}`} sub={o.customer} back={{ href: `/orders/${id}`, label: "Order" }} />
      <OrderForm
        order={{ id, order_no: o.order_no, order_date: o.order_date, customer_id: o.customer_id, customer: o.customer, notes: o.notes }}
        initialRows={rows}
        customers={customers}
        variants={variants}
        categories={categories}
        rates={rates}
        admin={admin}
      />
    </>
  );
}
