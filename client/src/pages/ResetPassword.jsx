import { useEffect, useState } from "react";
import { Button, Field, Note, TextLink } from "../components/ui/index.jsx";
import { api } from "../services/api.js";
import { useForm } from "../services/useForm.js";

export default function ResetPassword() {
  const [token] = useState(() => new URLSearchParams(location.hash.slice(1)).get("token"));
  const [done, setDone] = useState(null);
  const form = useForm({ password: "", confirmPassword: "" }, async (values) => {
    setDone((await api("POST", "/auth/reset-password", { token, ...values })).message);
  });
  // Take the link's token out of the address bar and the browser history.
  useEffect(() => history.replaceState(history.state, "", location.pathname), []);

  return (
    <form onSubmit={form.onSubmit} noValidate className="space-y-4">
      <h1 className="text-2xl font-semibold">Choose a new password</h1>
      {form.error && <Note tone="error">{form.error.message}</Note>}
      {done && <Note>{done}</Note>}
      {!token && <Note tone="error">This reset link is not complete. Request a new one.</Note>}
      {token && !done && (
        <>
          <Field label="New password" type="password" autoComplete="new-password" hint="At least 8 characters" {...form.field("password")} />
          <Field label="Confirm new password" type="password" autoComplete="new-password" {...form.field("confirmPassword")} />
          <Button type="submit" disabled={form.busy} className="w-full">Change password</Button>
        </>
      )}
      <p className="flex flex-wrap justify-between gap-2">
        <TextLink to="/login">Back to login</TextLink>
        {!done && <TextLink to="/forgot-password">Request a new link</TextLink>}
      </p>
    </form>
  );
}
