import Link from "next/link";

export function Tabs({ tabs, active }: { tabs: { key: string; label: string; href: string; count?: number }[]; active: string }) {
  return (
    <div className="no-print mb-5 flex gap-1 overflow-x-auto border-b border-line">
      {tabs.map((t) => (
        <Link
          key={t.key}
          href={t.href}
          className={`-mb-px flex items-center gap-2 whitespace-nowrap border-b-2 px-3 pb-2.5 pt-1 text-sm font-medium ${
            t.key === active ? "border-brand-600 text-brand-700" : "border-transparent text-muted hover:border-line hover:text-ink"
          }`}
        >
          {t.label}
          {t.count !== undefined && <span className={`rounded-full px-2 py-px text-xs ${t.key === active ? "bg-brand-50 text-brand-700" : "bg-faint text-muted"}`}>{t.count}</span>}
        </Link>
      ))}
    </div>
  );
}
