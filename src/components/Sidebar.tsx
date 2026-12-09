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
      <Link href="/" className="flex items-center gap-2.5 px-5 pb-5 pt-5">
        <img src="/icon.svg" alt="" className="h-8 w-8" />
        <span>
          <span className="block text-[15px] font-semibold leading-tight text-ink">Logass Ethnic</span>
          <span className="block text-xs text-muted">Supply chain</span>
        </span>
      </Link>
      <div className="flex-1 space-y-5 overflow-y-auto px-3 pb-4">
        {groups.map((g, gi) => (
          <div key={gi}>
            {g.title && <p className="px-3 pb-1.5 text-[11px] font-medium uppercase tracking-wider text-[#98A2B3]">{g.title}</p>}
            {g.items.map((i) => {
              const on = i.href === active;
              return (
                <Link
                  key={i.href}
                  href={i.href}
                  className={`flex h-9 items-center gap-3 rounded-lg px-3 text-[14px] transition ${on ? "bg-brand-50 font-medium text-brand-800" : "text-[#344054] hover:bg-faint"}`}
                >
                  <Icon name={i.icon} size={17} className={`shrink-0 ${on ? "text-brand-600" : "text-[#98A2B3]"}`} />
                  <span className="flex-1 truncate">{i.label}</span>
                  {!!i.badge && (
                    <span className={`min-w-5 rounded-full px-1.5 text-center text-[11px] font-medium leading-[18px] ${i.tone === "red" ? "bg-red-50 text-red-700" : i.tone === "amber" ? "bg-amber-50 text-amber-700" : "bg-faint text-[#475467]"}`}>
                      {i.badge}
                    </span>
                  )}
                </Link>
              );
            })}
          </div>
        ))}
      </div>
      <div className="border-t border-line p-4">
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-full bg-brand-50 text-sm font-semibold text-brand-700">{user.name.slice(0, 1).toUpperCase()}</span>
          <Link href="/account" className="min-w-0 flex-1">
            <span className="block truncate text-[13px] font-medium text-ink">{user.name}</span>
            <span className="block text-xs capitalize text-muted">{user.role}</span>
          </Link>
          <form action={logout}>
            <button className="rounded-md p-1.5 text-[#98A2B3] hover:bg-faint hover:text-ink" title="Log out" aria-label="Log out">
              <Icon name="logout" size={16} />
            </button>
          </form>
        </div>
      </div>
    </nav>
  );

  return (
    <>
      <aside className="no-print fixed inset-y-0 left-0 z-30 hidden w-60 border-r border-line bg-white lg:block">{nav}</aside>
      <div className="no-print sticky top-0 z-30 flex h-12 items-center gap-3 border-b border-line bg-white px-3 lg:hidden">
        <button onClick={() => setOpen(true)} className="rounded-md p-1.5 hover:bg-ground" aria-label="Menu">
          <Icon name="menu" />
        </button>
        <span className="font-bold">Logass Ethnic</span>
      </div>
      {open && (
        <div className="no-print fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-black/40" onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-64 bg-white">{nav}</aside>
        </div>
      )}
    </>
  );
}
