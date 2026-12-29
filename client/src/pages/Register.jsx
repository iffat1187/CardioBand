import { Button, Field, Note, TextLink } from "../components/ui/index.jsx";
import { api } from "../services/api.js";
import { useAuth } from "../services/auth.jsx";
import { useForm } from "../services/useForm.js";

export default function Register() {
  const { signIn } = useAuth();
  const form = useForm(
    { username: "", email: "", phone: "", password: "", confirmPassword: "" },
    async (values) => signIn(await api("POST", "/auth/register", values)),
  );
  return (
    <form onSubmit={form.onSubmit} noValidate className="space-y-4">
      <h1 className="text-2xl font-semibold">Create an account</h1>
      {form.error && <Note tone="error">{form.error.message}</Note>}
      <Field label="Username" autoComplete="username" {...form.field("username")} />
      <Field label="Email" type="email" autoComplete="email" {...form.field("email")} />
      <Field label="Phone" type="tel" autoComplete="tel" {...form.field("phone")} />
      <Field label="Password" type="password" autoComplete="new-password" hint="At least 8 characters" {...form.field("password")} />
      <Field label="Confirm password" type="password" autoComplete="new-password" {...form.field("confirmPassword")} />
      <Button type="submit" disabled={form.busy} className="w-full">Create account</Button>
      <p>Already have an account? <TextLink to="/login">Log in</TextLink></p>
    </form>
  );
}
