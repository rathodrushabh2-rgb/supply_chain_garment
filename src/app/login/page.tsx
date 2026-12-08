import { redirect } from "next/navigation";
import { ActionForm, SubmitButton } from "@/components/ActionForm";
import { AuthCard } from "@/components/AuthCard";
import { login } from "@/app/actions/auth";
import { getUser } from "@/lib/auth";
import { sql } from "@/lib/db";

export const dynamic = "force-dynamic";
export const metadata = { title: "Login" };

export default async function LoginPage() {
  if (await getUser()) redirect("/");
  const [{ n }] = await sql`SELECT count(*)::int AS n FROM users`;
  if (n === 0) redirect("/setup");
  return (
    <AuthCard title="Logass Ethnic" sub="Supply chain · orders · dispatch">
      <ActionForm action={login} className="space-y-4">
        <div>
          <label className="label">Username</label>
          <input name="username" className="input" autoCapitalize="none" autoComplete="username" autoFocus required />
        </div>
        <div>
          <label className="label">Password</label>
          <input name="password" type="password" className="input" autoComplete="current-password" required />
        </div>
        <SubmitButton className="btn-primary w-full">Log in</SubmitButton>
      </ActionForm>
    </AuthCard>
  );
}
