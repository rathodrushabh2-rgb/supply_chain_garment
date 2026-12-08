"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Icon } from "./Icon";
import { logout } from "@/app/actions/auth";

export type NavItem = { href: string; label: string; icon: string; badge?: number; tone?: "red" | "amber" };
export type NavGroup = { title?: string; items: NavItem[] };

function isActive(path: string, href: string) {
  if (href === "/") return path === "/";
  return path === href || path.startsWith(href + "/");
}

export function Sidebar({ groups, user }: { groups: NavGroup[]; user: { name: string; role: string } }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [path]);
  // The most specific matching link wins (so /orders/new does not also light up /orders).
  const all = groups.flatMap((g) => g.items.map((i) => i.href));
  const active = all.filter((h) => isActive(path, h)).sort((a, b) => b.length - a.length)[0];

  const nav = (
    <nav className="flex h-full flex-col">
      <Link href="/" className="flex items-center gap-2.5 px-4 pb-4 pt-4">
        <img src="/icon.svg" alt="" className="h-8 w-8" />
        <span>
          <span className="block text-[15px] font-bold leading-tight text-white">Logass Ethnic</span>
          <span className="block text-[11px] text-brand-200/80">Supply chain</span>
        </span>
      </Link>
      <div className="flex-1 space-y-4 overflow-y-auto px-2 pb-4">
        {groups.map((g, gi) => (
          <div key={gi}>
            {g.title && <p className="px-2.5 pb-1 text-[10.5px] font-semibold uppercase tracking-wider text-brand-200/60">{g.title}</p>}
            {g.items.map((i) => {
              const on = i.href === active;
              return (
                <Link
                  key={i.href}
                  href={i.href}
                  className={`flex h-8 items-center gap-2.5 rounded-md px-2.5 text-[13.5px] ${on ? "bg-white/15 font-semibold text-white" : "text-brand-50/85 hover:bg-white/10 hover:text-white"}`}
                >
                  <Icon name={i.icon} size={16} className="shrink-0 opacity-90" />
                  <span className="flex-1 truncate">{i.label}</span>
                  {!!i.badge && (
                    <span className={`min-w-5 rounded-full px-1.5 text-center text-[10.5px] font-bold leading-[18px] ${i.tone === "red" ? "bg-red-500 text-white" : i.tone === "amber" ? "bg-amber-400 text-amber-950" : "bg-white/20 text-white"}`}>
                      {i.badge}
                    </span>
                  )}
                </Link>
              );
            })}
          </div>
        ))}
      </div>
      <div className="border-t border-white/10 p-3">
        <div className="flex items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-white/15 text-sm font-bold text-white">{user.name.slice(0, 1).toUpperCase()}</span>
          <Link href="/account" className="min-w-0 flex-1">
            <span className="block truncate text-[13px] font-semibold text-white">{user.name}</span>
            <span className="block text-[11px] capitalize text-brand-200/70">{user.role}</span>
          </Link>
          <form action={logout}>
            <button className="rounded-md p-1.5 text-brand-100/80 hover:bg-white/10 hover:text-white" title="Log out" aria-label="Log out">
              <Icon name="logout" size={16} />
            </button>
          </form>
        </div>
      </div>
    </nav>
  );

  return (
    <>
      <aside className="no-print fixed inset-y-0 left-0 z-30 hidden w-56 bg-brand-900 lg:block">{nav}</aside>
      <div className="no-print sticky top-0 z-30 flex h-12 items-center gap-3 border-b border-line bg-white px-3 lg:hidden">
        <button onClick={() => setOpen(true)} className="rounded-md p-1.5 hover:bg-ground" aria-label="Menu">
          <Icon name="menu" />
        </button>
        <span className="font-bold">Logass Ethnic</span>
      </div>
      {open && (
        <div className="no-print fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-black/40" onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-64 bg-brand-900">{nav}</aside>
        </div>
      )}
    </>
  );
}
