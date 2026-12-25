"use client";

import { startTransition, useActionState } from "react";

/** A form whose action returns an error message, or null when it worked. */
export function ActionForm({
  action,
  submit,
  className,
  children,
}: {
  action: (error: string | null, form: FormData) => Promise<string | null>;
  submit: string;
  className?: string;
  children?: React.ReactNode;
}) {
  const [error, formAction, pending] = useActionState(action, null);
  return (
    <form
      className={className}
      // Unlike `action`, this keeps what was typed when there is an error.
      onSubmit={(event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        startTransition(() => formAction(form));
      }}
    >
      {children}
      {error && (
        <p role="alert" className="text-danger">
          {error}
        </p>
      )}
      <button className="btn w-full" disabled={pending}>
        {submit}
      </button>
    </form>
  );
}
