"use client";

import { createContext, startTransition, useActionState, useContext, useEffect, useRef } from "react";

export type ActionResult = { error?: string; ok?: string } | void;
type Action = (prev: ActionResult, fd: FormData) => Promise<ActionResult>;

const PendingCtx = createContext(false);

/** Form for a server action; shows the returned message and keeps inputs on error. */
export function ActionForm({ action, children, className, resetOnOk, id }: { action: Action; children: React.ReactNode; className?: string; resetOnOk?: boolean; id?: string }) {
  const [state, formAction, pending] = useActionState(action, undefined);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (resetOnOk && state?.ok) ref.current?.reset();
  }, [state, resetOnOk]);
  return (
    <form
      id={id}
      ref={ref}
      className={className}
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter);
        startTransition(() => formAction(fd));
      }}
    >
      <PendingCtx.Provider value={pending}>{children}</PendingCtx.Provider>
      {state?.error && <p className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{state.error}</p>}
      {state?.ok && <p className="mt-3 rounded-lg border border-brand-200 bg-brand-50 px-3 py-2 text-sm text-brand-800">{state.ok}</p>}
    </form>
  );
}

export function SubmitButton({ children, className = "btn-primary", confirm, name, value }: { children: React.ReactNode; className?: string; confirm?: string; name?: string; value?: string }) {
  const pending = useContext(PendingCtx);
  return (
    <button
      type="submit"
      name={name}
      value={value}
      className={className}
      disabled={pending}
      onClick={(e) => {
        if (confirm && !window.confirm(confirm)) e.preventDefault();
      }}
    >
      {pending ? "Saving…" : children}
    </button>
  );
}
