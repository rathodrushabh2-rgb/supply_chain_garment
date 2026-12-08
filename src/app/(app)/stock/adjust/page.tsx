import { PageHeader } from "@/components/PageHeader";
import { StockAdjustForm } from "@/components/StockAdjustForm";
import { requireUser } from "@/lib/auth";
import { getCategories, getVariants } from "@/lib/refs";

export const metadata = { title: "Opening stock / adjust" };

export default async function AdjustPage() {
  const me = await requireUser();
  const [variants, categories] = await Promise.all([getVariants(), getCategories()]);
  return (
    <>
      <PageHeader title="Opening stock / adjust" sub="Enter finished pieces you already have (not from a stitch slip), or correct the count." back={{ href: "/stock", label: "Stock" }} />
      <StockAdjustForm variants={variants} categories={categories} admin={me.role === "admin"} />
    </>
  );
}
