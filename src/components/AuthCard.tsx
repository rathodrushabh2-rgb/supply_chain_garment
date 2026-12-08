export function AuthCard({ title, sub, children }: { title: string; sub: string; children: React.ReactNode }) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-gradient-to-br from-brand-50 via-ground to-white p-6">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex items-center gap-3">
          <img src="/icon.svg" alt="" className="h-11 w-11" />
          <div>
            <h1 className="text-lg font-bold leading-tight">{title}</h1>
            <p className="muted">{sub}</p>
          </div>
        </div>
        <div className="card-pad shadow-sm">{children}</div>
      </div>
    </main>
  );
}
