import { Button, Field, Note, TextLink } from "../components/ui/index.jsx";
import { api } from "../services/api.js";
import { useAuth } from "../services/auth.jsx";
import { useForm } from "../services/useForm.js";

export default function Login() {
  const { signIn, notice } = useAuth();
  const form = useForm({ username: "", password: "" }, async (values) => signIn(await api("POST", "/auth/login", values)));
  return (
    <form onSubmit={form.onSubmit} className="space-y-4">
      <h1 className="text-2xl font-semibold">Log in</h1>
      {notice && !form.error && <Note tone="warning">{notice}</Note>}
      {form.error && <Note tone="error">{form.error.message}</Note>}
      <Field label="Username" autoComplete="username" required {...form.field("username")} />
      <Field label="Password" type="password" autoComplete="current-password" required {...form.field("password")} />
      <Button type="submit" disabled={form.busy} className="w-full">Log in</Button>
      <p className="flex flex-wrap justify-between gap-2">
        <TextLink to="/register">Create an account</TextLink>
        <TextLink to="/forgot-password">Forgot your password?</TextLink>
      </p>
    </form>
  );
}
