import { useState } from "react";
import { Button, Field, Note, TextLink } from "../components/ui/index.jsx";
import { api } from "../services/api.js";
import { useForm } from "../services/useForm.js";

export default function ForgotPassword() {
  const [sent, setSent] = useState(null);
  const form = useForm({ email: "" }, async (values) => setSent((await api("POST", "/auth/forgot-password", values)).message));
  return (
    <form onSubmit={form.onSubmit} className="space-y-4">
      <h1 className="text-2xl font-semibold">Reset your password</h1>
      {form.error && <Note tone="error">{form.error.message}</Note>}
      {sent ? <Note>{sent} It works once, for 30 minutes.</Note> : (
        <>
          <Field label="Email" type="email" autoComplete="email" required {...form.field("email")} />
          <Button type="submit" disabled={form.busy} className="w-full">Send reset link</Button>
        </>
      )}
      <p><TextLink to="/login">Back to login</TextLink></p>
    </form>
  );
}
