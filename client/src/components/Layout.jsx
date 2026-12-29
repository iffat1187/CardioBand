import { Navigate, NavLink, Outlet, useLocation } from "react-router";
import { useAuth } from "../services/auth.jsx";
import { DISCLAIMER } from "../services/format.js";
import { LoadState } from "./ui/index.jsx";

const FOCUS = "focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-slate-900";
const navClass = ({ isActive }) =>
  `rounded px-1 py-1 ${FOCUS} ${isActive ? "font-semibold text-teal-800 underline decoration-2 underline-offset-4" : "text-slate-700 hover:underline"}`;

/** Pages for people who are logged in. */
export function AppLayout() {
  const { login, device, loadError, refreshDevice, signOut } = useAuth();
  if (!login) return <Navigate to="/login" replace />;
  return (
    <div className="mx-auto flex min-h-screen max-w-5xl flex-col px-4 py-6">
      <header className="mb-6 flex flex-wrap items-center justify-between gap-x-8 gap-y-3 border-b border-slate-200 pb-4">
        <p className="text-xl font-semibold">CardioBand</p>
        <nav aria-label="Main" className="flex flex-wrap gap-x-5 gap-y-1">
          <NavLink to="/" end className={navClass}>Record</NavLink>
          <NavLink to="/reports" className={navClass}>Reports</NavLink>
          <NavLink to="/comparisons" className={navClass}>Comparisons</NavLink>
          <NavLink to="/belt" className={navClass}>Belt</NavLink>
          <button type="button" onClick={() => signOut()} className={`cursor-pointer rounded px-1 py-1 text-slate-700 hover:underline ${FOCUS}`}>
            Log out
          </button>
        </nav>
      </header>
      <main className="grow space-y-5">
        {device === undefined ? <LoadState error={loadError} reload={refreshDevice} /> : <Outlet />}
      </main>
      <footer className="mt-10 text-sm text-slate-600">{DISCLAIMER}</footer>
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
      <p className="mb-6 text-xl font-semibold">CardioBand</p>
      <Outlet />
      <p className="mt-10 text-sm text-slate-600">{DISCLAIMER}</p>
    </main>
  );
}
