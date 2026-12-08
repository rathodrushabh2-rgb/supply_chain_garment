"use server";

import bcrypt from "bcryptjs";
import { redirect } from "next/navigation";
import { auditQuery, sql } from "@/lib/db";
import { endSession, requireUser, startSession } from "@/lib/auth";
import type { ActionResult } from "@/components/ActionForm";
import { validPassword, validUsername } from "@/lib/validate";

const MAX_TRIES = 5;
const LOCK_MINUTES = 15;

export async function login(_: ActionResult, fd: FormData): Promise<ActionResult> {
  const username = String(fd.get("username") ?? "").trim().toLowerCase();
  const password = String(fd.get("password") ?? "");
  const rows = await sql`SELECT id, name, role, pass_hash, active, failed_logins, locked_until FROM users WHERE username = ${username}`;
  const u = rows[0];
  const wrong = { error: "Wrong username or password." };
  if (!u || !u.active) return wrong;
  if (u.locked_until && new Date(u.locked_until) > new Date()) return { error: `Too many wrong tries. Try again in ${LOCK_MINUTES} minutes.` };
  if (!(await bcrypt.compare(password, u.pass_hash))) {
    const fails = u.failed_logins + 1;
    if (fails >= MAX_TRIES) {
      await sql`UPDATE users SET failed_logins = 0, locked_until = now() + make_interval(mins => ${LOCK_MINUTES}) WHERE id = ${u.id}`;
      await auditQuery(u.id, "login_locked", "user", u.id);
    } else {
      await sql`UPDATE users SET failed_logins = ${fails} WHERE id = ${u.id}`;
    }
    return wrong;
  }
  await sql`UPDATE users SET failed_logins = 0, locked_until = NULL WHERE id = ${u.id}`;
  await startSession({ id: u.id, name: u.name, role: u.role });
  await auditQuery(u.id, "login", "user", u.id);
  redirect("/");
}

export async function logout() {
  await endSession();
  redirect("/login");
}

/** First run only: creates the admin login. */
export async function setupAdmin(_: ActionResult, fd: FormData): Promise<ActionResult> {
  const name = String(fd.get("name") ?? "").trim();
  const username = String(fd.get("username") ?? "").trim().toLowerCase();
  const password = String(fd.get("password") ?? "");
  if (!name) return { error: "Enter your name." };
  if (!validUsername(username)) return { error: "Username: 3–20 letters/numbers, no spaces." };
  if (!validPassword(password)) return { error: "Password must be at least 6 characters." };
  if (password !== fd.get("password2")) return { error: "The two passwords do not match." };
  const hash = await bcrypt.hash(password, 10);
  const rows = await sql`INSERT INTO users (name, username, pass_hash, role)
                         SELECT ${name}, ${username}, ${hash}, 'admin'
                         WHERE NOT EXISTS (SELECT 1 FROM users) RETURNING id`;
  if (!rows.length) redirect("/login");
  await auditQuery(rows[0].id, "setup_admin", "user", rows[0].id);
  await startSession({ id: rows[0].id, name, role: "admin" });
  redirect("/");
}

export async function changeMyPassword(_: ActionResult, fd: FormData): Promise<ActionResult> {
  const me = await requireUser();
  const old = String(fd.get("old") ?? "");
  const password = String(fd.get("password") ?? "");
  const [u] = await sql`SELECT pass_hash FROM users WHERE id = ${me.id}`;
  if (!(await bcrypt.compare(old, u.pass_hash))) return { error: "Current password is wrong." };
  if (!validPassword(password)) return { error: "Password must be at least 6 characters." };
  await sql`UPDATE users SET pass_hash = ${await bcrypt.hash(password, 10)} WHERE id = ${me.id}`;
  await auditQuery(me.id, "change_password", "user", me.id);
  return { ok: "Password changed." };
}
