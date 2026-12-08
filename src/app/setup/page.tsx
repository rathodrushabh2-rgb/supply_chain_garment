import { redirect } from "next/navigation";
import { ActionForm, SubmitButton } from "@/components/ActionForm";
import { AuthCard } from "@/components/AuthCard";
import { setupAdmin } from "@/app/actions/auth";
import { sql } from "@/lib/db";

export const dynamic = "force-dynamic";
export const metadata = { title: "First-time setup" };

export default async function SetupPage() {
  const [{ n }] = await sql`SELECT count(*)::int AS n FROM users`;
  if (n > 0) redirect("/login");
  return (
    <AuthCard title="First-time setup" sub="Create the admin login. Staff logins are added later.">
      <ActionForm action={setupAdmin} className="space-y-4">
        <div>
          <label className="label">Your name</label>
          <input name="name" className="input" required />
        </div>
        <div>
          <label className="label">Username</label>
          <input name="username" className="input" autoCapitalize="none" required />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label">Password</label>
            <input name="password" type="password" className="input" required />
          </div>
          <div>
            <label className="label">Again</label>
            <input name="password2" type="password" className="input" required />
          </div>
        </div>
        <SubmitButton className="btn-primary w-full">Create admin</SubmitButton>
      </ActionForm>
    </AuthCard>
  );
}
