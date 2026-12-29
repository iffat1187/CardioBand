import { useEffect, useId, useRef, useState } from "react";
import { Link } from "react-router";

const FOCUS = "focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus";
const VARIANTS = {
  primary: "bg-teal-700 text-white hover:bg-teal-800",
  secondary: "border border-control bg-surface text-ink hover:bg-hover",
  danger: "bg-red-700 text-white hover:bg-red-800",
};
const buttonClass = (variant, disabled) =>
  `inline-block rounded-lg px-4 py-2 text-center font-semibold ${FOCUS} ${
    disabled ? "cursor-not-allowed bg-disabled text-ink-muted" : `cursor-pointer ${VARIANTS[variant]}`
  }`;

// aria-disabled keeps keyboard focus on a button that stops being usable.
export function Button({ variant = "primary", disabled = false, onClick, className = "", type = "button", ...props }) {
  return (
    <button
      type={type}
      aria-disabled={disabled || undefined}
      onClick={(event) => (disabled ? event.preventDefault() : onClick?.(event))}
      className={`${buttonClass(variant, disabled)} ${className}`}
      {...props}
    />
  );
}

export function ButtonLink({ variant = "primary", ...props }) {
  return <Link className={buttonClass(variant, false)} {...props} />;
}

export const TextLink = (props) => (
  <Link className={`font-medium text-link underline underline-offset-2 ${FOCUS}`} {...props} />
);

export function Field({ label, error, hint, type = "text", ...props }) {
  const id = useId();
  const [visible, setVisible] = useState(false);
  const isPassword = type === "password";
  return (
    <div>
      <label htmlFor={id} className="mb-1 block font-medium">{label}</label>
      <div className="relative">
        <input
          id={id}
          type={isPassword && visible ? "text" : type}
          aria-invalid={error ? true : undefined}
          aria-describedby={error || hint ? `${id}-note` : undefined}
          className={`w-full rounded-lg border bg-surface px-3 py-2 ${isPassword ? "pr-16" : ""} ${error ? "border-error-line" : "border-control"} ${FOCUS}`}
          {...props}
        />
        {isPassword && (
          <button
            type="button"
            aria-label={visible ? "Hide password" : "Show password"}
            onClick={() => setVisible(!visible)}
            className={`absolute inset-y-0 right-0 cursor-pointer rounded-lg px-3 text-sm font-medium text-ink-soft ${FOCUS}`}
          >
            {visible ? "Hide" : "Show"}
          </button>
        )}
      </div>
      {(error || hint) && (
        <p id={`${id}-note`} className={`mt-1 text-sm ${error ? "text-danger" : "text-ink-muted"}`}>{error || hint}</p>
      )}
    </div>
  );
}

const NOTES = {
  error: { icon: "!", className: "border-error-line bg-error-fill text-error-ink", role: "alert" },
  warning: { icon: "!", className: "border-warning-line bg-warning-fill text-warning-ink", role: "status" },
  busy: { icon: "…", className: "border-control bg-busy-fill text-ink", role: "status" },
  ok: { icon: "✓", className: "border-ok-line bg-ok-fill text-ok-ink", role: "status" },
};

export function Note({ tone = "ok", children, action, ...props }) {
  const { icon, className, role } = NOTES[tone];
  return (
    <div className={`flex flex-wrap items-center justify-between gap-3 rounded-lg border-l-4 px-4 py-3 ${className}`}>
      <p role={role} className="flex" {...props}>
        <span aria-hidden="true" className="mr-3 w-3 shrink-0 text-center font-bold">{icon}</span>
        <span>{children}</span>
      </p>
      {action}
    </div>
  );
}

export function Card({ children, className = "", ...props }) {
  return <section className={`rounded-lg border border-line bg-surface p-5 ${className}`} {...props}>{children}</section>;
}

/** A confirmation dialog. It is open while it is rendered. */
export function ConfirmDialog({ title, children, confirmLabel, onConfirm, onCancel }) {
  const ref = useRef(null);
  const id = useId();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  async function confirm() {
    setBusy(true);
    setError(null);
    try {
      await onConfirm();
    } catch (problem) {
      setError(problem.message);
      setBusy(false);
    }
  }

  return (
    <dialog
      ref={ref}
      aria-labelledby={id}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onCancel();
      }}
      className="m-auto w-[min(28rem,calc(100vw-2rem))] rounded-lg border border-line bg-surface p-6 text-ink backdrop:bg-slate-900/50"
    >
      <h2 id={id} className="text-lg font-semibold">{title}</h2>
      <div className="mt-2 space-y-2">{children}</div>
      {error && <div className="mt-3"><Note tone="error">{error}</Note></div>}
      <div className="mt-5 flex justify-end gap-3">
        <Button variant="secondary" disabled={busy} onClick={onCancel}>Cancel</Button>
        <Button variant="danger" disabled={busy} onClick={confirm}>{confirmLabel}</Button>
      </div>
    </dialog>
  );
}

/** Loads data for a page and shows the waiting and failed states. */
export function useLoad(load, deps) {
  const [state, setState] = useState({ data: null, error: null });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let current = true;
    setState((previous) => ({ ...previous, error: null }));
    load().then(
      (data) => current && setState({ data, error: null }),
      (error) => current && setState({ data: null, error }),
    );
    return () => { current = false; };
  }, [...deps, attempt]);
  return { ...state, reload: () => setAttempt((n) => n + 1) };
}

export function LoadState({ error, reload }) {
  if (!error) return <Note tone="busy">Loading…</Note>;
  return <Note tone="error" action={<Button variant="secondary" onClick={reload}>Try again</Button>}>{error.message}</Note>;
}
