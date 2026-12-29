import { Navigate, NavLink, Outlet, useLocation } from "react-router";
import { useAuth } from "../services/auth.jsx";
import { DISCLAIMER } from "../services/format.js";
import { useTheme } from "../services/theme.js";
import { LoadState } from "./ui/index.jsx";

const FOCUS = "focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus";
const navClass = ({ isActive }) =>
  `rounded px-1 py-1 ${FOCUS} ${isActive ? "font-semibold text-link underline decoration-2 underline-offset-4" : "text-ink-soft hover:underline"}`;

const navButton = `cursor-pointer rounded px-1 py-1 text-ink-soft hover:underline ${FOCUS}`;

function ThemeButton() {
  const [theme, setTheme] = useTheme();
  const other = theme === "dark" ? "light" : "dark";
  return (
    <button type="button" onClick={() => setTheme(other)} className={navButton}>
      {other === "dark" ? "Dark mode" : "Light mode"}
    </button>
  );
}

/** Pages for people who are logged in. */
export function AppLayout() {
  const { login, device, loadError, refreshDevice, signOut } = useAuth();
  if (!login) return <Navigate to="/login" replace />;
  return (
    <div className="mx-auto flex min-h-screen max-w-5xl flex-col px-4 py-6">
      <header className="mb-6 flex flex-wrap items-center justify-between gap-x-8 gap-y-3 border-b border-line pb-4">
        <p className="text-xl font-semibold">CardioBand</p>
        <nav aria-label="Main" className="flex flex-wrap gap-x-5 gap-y-1">
          <NavLink to="/" end className={navClass}>Record</NavLink>
          <NavLink to="/reports" className={navClass}>Reports</NavLink>
          <NavLink to="/comparisons" className={navClass}>Comparisons</NavLink>
          <NavLink to="/belt" className={navClass}>Belt</NavLink>
          <ThemeButton />
          <button type="button" onClick={() => signOut()} className={navButton}>
            Log out
          </button>
        </nav>
      </header>
      <main className="grow space-y-5">
        {device === undefined ? <LoadState error={loadError} reload={refreshDevice} /> : <Outlet />}
      </main>
      <footer className="mt-10 text-sm text-ink-muted">{DISCLAIMER}</footer>
    </div>
  );
}

/** Pages for people who are not logged in. */
export function AuthLayout() {
  const { login } = useAuth();
  const { pathname } = useLocation();
  // A reset link has to work in a browser that is still logged in.
  if (login && pathname !== "/reset-password") return <Navigate to="/" replace />;
  return (
    <main className="mx-auto max-w-[420px] px-4 py-10">
      <div className="mb-6 flex items-center justify-between gap-3">
        <p className="text-xl font-semibold">CardioBand</p>
        <ThemeButton />
      </div>
      <Outlet />
      <p className="mt-10 text-sm text-ink-muted">{DISCLAIMER}</p>
    </main>
  );
}
