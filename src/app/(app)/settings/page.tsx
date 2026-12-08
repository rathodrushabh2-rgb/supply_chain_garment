import { ActionForm, SubmitButton } from "@/components/ActionForm";
import { PageHeader } from "@/components/PageHeader";
import { saveCategory, saveUser } from "@/app/actions/masters";
import { requireAdmin } from "@/lib/auth";
import { sql } from "@/lib/db";

export const metadata = { title: "Settings & users" };

export default async function SettingsPage() {
  const me = await requireAdmin();
  const [cats, users] = await Promise.all([
    sql`SELECT * FROM categories ORDER BY sort, name`,
    sql`SELECT id, name, username, role, active FROM users ORDER BY role, name`,
  ]);
  return (
    <>
      <PageHeader title="Settings & users" sub="Logins and product categories." />
      <div className="grid gap-6 xl:grid-cols-2">
        <section className="card-pad">
          <h2 className="h2">Logins</h2>
          <p className="muted mb-3">Admin sees everything. Staff see pending work, can enter orders and production, but never see rates, amounts or payments.</p>
          <div className="space-y-2">
            {users.map((u) => (
              <details key={u.id} className="rounded-lg border border-line">
                <summary className="flex cursor-pointer items-center justify-between px-3 py-2 text-sm">
                  <span>
                    <b>{u.name}</b> <span className="text-muted">@{u.username}</span>
                  </span>
                  <span className="flex gap-1.5">
                    <span className={`badge ${u.role === "admin" ? "bg-brand-100 text-brand-800" : "bg-sky-100 text-sky-800"}`}>{u.role}</span>
                    {!u.active && <span className="badge bg-slate-100 text-slate-600">inactive</span>}
                  </span>
                </summary>
                <ActionForm action={saveUser} className="grid gap-3 border-t border-line p-3 sm:grid-cols-2">
                  <input type="hidden" name="id" value={u.id} />
                  <div>
                    <label className="label">Name</label>
                    <input name="name" defaultValue={u.name} className="input" required />
                  </div>
                  <div>
                    <label className="label">Role</label>
                    <select name="role" defaultValue={u.role} className="input">
                      <option value="staff">Staff</option>
                      <option value="admin">Admin</option>
                    </select>
                  </div>
                  <div>
                    <label className="label">New password (leave empty to keep)</label>
                    <input name="password" type="password" className="input" autoComplete="new-password" />
                  </div>
                  <label className="flex items-end gap-2 pb-2 text-sm">
                    <input type="checkbox" name="active" defaultChecked={u.active} disabled={u.id === me.id} /> Can log in
                  </label>
                  <div className="sm:col-span-2">
                    <SubmitButton>Save</SubmitButton>
                  </div>
                </ActionForm>
              </details>
            ))}
          </div>
          <details className="mt-4">
            <summary className="cursor-pointer text-sm font-semibold text-brand-700">+ Add login</summary>
            <ActionForm action={saveUser} resetOnOk className="mt-3 grid gap-3 sm:grid-cols-2">
              <div>
                <label className="label">Name</label>
                <input name="name" className="input" required />
              </div>
              <div>
                <label className="label">Username</label>
                <input name="username" className="input" autoCapitalize="none" required />
              </div>
              <div>
                <label className="label">Password</label>
                <input name="password" type="password" className="input" autoComplete="new-password" required />
              </div>
              <div>
                <label className="label">Role</label>
                <select name="role" className="input" defaultValue="staff">
                  <option value="staff">Staff</option>
                  <option value="admin">Admin</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <SubmitButton>Add login</SubmitButton>
              </div>
            </ActionForm>
          </details>
        </section>

        <section className="card-pad">
          <h2 className="h2">Categories</h2>
          <p className="muted mb-3">What gets made from a design: Kurta, Jacket … Sizes are 30 to 50 for every category.</p>
          <div className="space-y-2">
            {cats.map((c) => (
              <ActionForm key={c.id} action={saveCategory} className="flex flex-wrap items-center gap-2">
                <input type="hidden" name="id" value={c.id} />
                <input name="name" defaultValue={c.name} className="input w-48" required />
                <input name="sort" defaultValue={c.sort} className="input w-16" inputMode="numeric" title="Order in lists" />
                <label className="flex items-center gap-1.5 text-sm">
                  <input type="checkbox" name="active" defaultChecked={c.active} /> In use
                </label>
                <SubmitButton className="btn-secondary btn-sm">Save</SubmitButton>
              </ActionForm>
            ))}
          </div>
          <ActionForm action={saveCategory} resetOnOk className="mt-4 flex flex-wrap items-center gap-2 border-t border-line pt-4">
            <input name="name" placeholder="New category" className="input w-48" required />
            <input name="sort" placeholder="Order" className="input w-16" inputMode="numeric" />
            <SubmitButton className="btn-primary btn-sm">Add</SubmitButton>
          </ActionForm>
        </section>
      </div>
    </>
  );
}
