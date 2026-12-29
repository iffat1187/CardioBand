import { lazy, Suspense } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router";
import { AppLayout, AuthLayout } from "./components/Layout.jsx";
import { Note } from "./components/ui/index.jsx";
import AddDevice from "./pages/AddDevice.jsx";
import AllReports from "./pages/AllReports.jsx";
import BeltSettings from "./pages/BeltSettings.jsx";
import Comparisons from "./pages/Comparisons.jsx";
import Dashboard from "./pages/Dashboard.jsx";
import ForgotPassword from "./pages/ForgotPassword.jsx";
import Login from "./pages/Login.jsx";
import Register from "./pages/Register.jsx";
import ReportDetail from "./pages/ReportDetail.jsx";
import ResetPassword from "./pages/ResetPassword.jsx";
import { AuthProvider } from "./services/auth.jsx";

const ComparisonDetail = lazy(() => import("./pages/ComparisonDetail.jsx")); // brings in the chart library

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Suspense fallback={<Note tone="busy">Loading…</Note>}>
          <Routes>
            <Route element={<AuthLayout />}>
              <Route path="/login" element={<Login />} />
              <Route path="/register" element={<Register />} />
              <Route path="/forgot-password" element={<ForgotPassword />} />
              <Route path="/reset-password" element={<ResetPassword />} />
            </Route>
            <Route element={<AppLayout />}>
              <Route index element={<Dashboard />} />
              <Route path="/add-device" element={<AddDevice />} />
              <Route path="/belt" element={<BeltSettings />} />
              <Route path="/reports" element={<AllReports />} />
              <Route path="/reports/:id" element={<ReportDetail />} />
              <Route path="/comparisons" element={<Comparisons />} />
              <Route path="/comparisons/:id" element={<ComparisonDetail />} />
            </Route>
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </AuthProvider>
    </BrowserRouter>
  );
}
