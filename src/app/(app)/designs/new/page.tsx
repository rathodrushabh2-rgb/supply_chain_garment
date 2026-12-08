import { DesignForm } from "@/components/DesignForm";
import { PageHeader } from "@/components/PageHeader";
import { requireUser } from "@/lib/auth";
import { sql } from "@/lib/db";
import { getCategories } from "@/lib/refs";

export const metadata = { title: "New design" };

export default async function NewDesignPage({ searchParams }: { searchParams: Promise<{ saved?: string }> }) {
  const me = await requireUser();
  const { saved } = await searchParams;
  const [[{ n }], categories] = await Promise.all([sql`SELECT coalesce(max(design_no), 0) + 1 AS n FROM designs`, getCategories()]);
  return (
    <>
      <PageHeader title="New design" sub="The next free number is filled in. Change it if you already use another number." back={{ href: "/designs", label: "Designs" }} />
      {saved && <p className="mb-4 rounded-lg border border-brand-200 bg-brand-50 px-3 py-2 text-sm text-brand-800">✓ Design {saved} created.</p>}
      <div className="card-pad">
        <DesignForm key={n} nextNo={n} categories={categories} admin={me.role === "admin"} />
      </div>
    </>
  );
}
