import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { sql } from "./db";
import { SESSION_COOKIE, SESSION_DAYS, signSession, verifySession, type SessionUser } from "./session";

export type { SessionUser };

export async function startSession(u: SessionUser) {
  (await cookies()).set(SESSION_COOKIE, await signSession(u), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_DAYS * 24 * 3600,
  });
}

export async function endSession() {
  (await cookies()).delete(SESSION_COOKIE);
}

/** Current user, re-checked against the DB so a deactivated login loses access at once. */
export const getUser = cache(async (): Promise<SessionUser | null> => {
  const s = await verifySession((await cookies()).get(SESSION_COOKIE)?.value);
  if (!s) return null;
  const rows = await sql`SELECT id, name, role FROM users WHERE id = ${s.id} AND active`;
  if (!rows.length) return null;
  return { id: rows[0].id, name: rows[0].name, role: rows[0].role };
});

export async function requireUser() {
  const u = await getUser();
  if (!u) redirect("/login");
  return u;
}

export async function requireAdmin() {
  const u = await requireUser();
  if (u.role !== "admin") redirect("/");
  return u;
}

export const isAdmin = (u: SessionUser) => u.role === "admin";
