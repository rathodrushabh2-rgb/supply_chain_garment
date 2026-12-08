import { ActionForm, SubmitButton } from "@/components/ActionForm";
import { PageHeader } from "@/components/PageHeader";
import { changeMyPassword } from "@/app/actions/auth";
import { requireUser } from "@/lib/auth";

export const metadata = { title: "My account" };

export default async function AccountPage() {
  const me = await requireUser();
  return (
    <>
      <PageHeader title="My account" sub={`${me.name} · ${me.role}`} />
      <section className="card-pad max-w-md">
        <h2 className="h2 mb-3">Change password</h2>
        <ActionForm action={changeMyPassword} resetOnOk className="space-y-3">
          <div>
            <label className="label">Current password</label>
            <input name="old" type="password" className="input" required />
          </div>
          <div>
            <label className="label">New password</label>
            <input name="password" type="password" className="input" autoComplete="new-password" required />
          </div>
          <SubmitButton>Change password</SubmitButton>
        </ActionForm>
      </section>
    </>
  );
}
