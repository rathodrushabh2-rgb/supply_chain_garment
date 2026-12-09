import Link from "next/link";

export function PageHeader({ title, sub, back, children }: { title: React.ReactNode; sub?: React.ReactNode; back?: { href: string; label: string }; children?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        {back && (
          <Link href={back.href} className="mb-1.5 inline-block text-sm font-medium text-muted hover:text-brand-700">
            ← {back.label}
          </Link>
        )}
        <h1 className="h1">{title}</h1>
        {sub && <p className="mt-1 text-sm text-muted">{sub}</p>}
      </div>
      {children && <div className="no-print flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}

export function Stat({ label, value, tone = "default", href, sub }: { label: string; value: React.ReactNode; tone?: "default" | "red" | "amber" | "green" | "blue"; href?: string; sub?: string }) {
  const tones = {
    default: "text-ink",
    red: "text-red-600",
    amber: "text-amber-600",
    green: "text-brand-700",
    blue: "text-sky-700",
  };
  const body = (
    <>
      <p className="text-[13px] font-medium text-muted">{label}</p>
      <p className={`mt-1.5 text-[26px] font-semibold leading-tight tabular-nums ${tones[tone]}`}>{value}</p>
      {sub && <p className="mt-0.5 text-xs text-muted">{sub}</p>}
    </>
  );
  return href ? (
    <Link href={href} className="card-pad block transition hover:border-brand-200 hover:shadow-sm">
      {body}
    </Link>
  ) : (
    <div className="card-pad">{body}</div>
  );
}

export function Field({ label, children, className = "" }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={className}>
      <label className="label">{label}</label>
      {children}
    </div>
  );
}
