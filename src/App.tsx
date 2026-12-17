import { useEffect } from "react";
import { BrowserRouter, Navigate, Route, Routes, useNavigate } from "react-router-dom";
import { AppProvider, useApp } from "./context";
import { AppShell } from "./shell";
import { BoardPage, BillsPage, DashboardPage, ForgotPasswordPage, HelpiesPage, HouseholdPage, LoginPage, LostFoundPage, ModerationPage, NotificationsPage, PackagesPage, ProfilePage, ResetPasswordPage, SignupPage, WelcomePage } from "./pages";
import { LegalDocumentPage } from "./legal";
import { BrandLogo, Button, Toast } from "./components";

function GlobalToast() {
  const { toast, notify } = useApp();
  return toast ? <Toast message={toast.message} type={toast.type} onClose={() => notify("", "info")} /> : null;
}

function LoadingScreen() {
  return <div className="auth-page auth-page-simple"><main className="auth-main"><BrandLogo /><div className="auth-form-wrap loading-state" role="status"><span className="spinner" /><p>Loading your household…</p></div></main></div>;
}

function ConfigurationRequired() {
  return <div className="auth-page auth-page-simple"><main className="auth-main"><BrandLogo /><div className="auth-form-wrap"><div className="auth-form-heading"><div className="eyebrow">BACKEND SETUP</div><h1>Connect Supabase</h1><p>Dormies is ready, but its Supabase project details are not configured in this frontend yet.</p></div><div className="form-stack"><p>Copy <code>.env.example</code> to <code>.env.local</code>, then set <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code> from your Supabase project’s API settings.</p><p>Restart the Vite dev server after saving the file. Use only the public publishable/anon key here—never a service-role key.</p><Button type="button" onClick={() => window.location.reload()}>Check configuration again</Button></div></div></main></div>;
}

function HomeRedirect() {
  const { loading, authenticated, currentHousehold } = useApp();
  if (loading) return <LoadingScreen />;
  return <Navigate to={authenticated ? currentHousehold ? "/app/home" : "/app/household" : "/welcome"} replace />;
}

function RequireAuth({ children }: { children: React.ReactNode }) {
  const { loading, authenticated } = useApp();
  if (loading) return <LoadingScreen />;
  return authenticated ? children : <Navigate to="/login" replace />;
}

function RequireHousehold({ children }: { children: React.ReactNode }) {
  const { currentHousehold } = useApp();
  return currentHousehold ? children : <Navigate to="/app/household" replace />;
}

function ApplicationRoutes() {
  const { configured } = useApp();
  const navigate = useNavigate();
  useEffect(() => {
    const handleNotificationRoute = (event: Event) => {
      const route = (event as CustomEvent<unknown>).detail;
      if (typeof route === "string" && route.startsWith("/app/")) navigate(route);
    };
    window.addEventListener("dormies:notification-route", handleNotificationRoute);
    return () => window.removeEventListener("dormies:notification-route", handleNotificationRoute);
  }, [navigate]);
  return <Routes>
    <Route path="/terms-of-use" element={<LegalDocumentPage document="terms" />} />
    <Route path="/privacy-policy" element={<LegalDocumentPage document="privacy" />} />
    {configured ? <>
    <Route path="/" element={<HomeRedirect />} />
    <Route path="/welcome" element={<WelcomePage />} />
    <Route path="/login" element={<LoginPage />} />
    <Route path="/signup" element={<SignupPage />} />
    <Route path="/forgot-password" element={<ForgotPasswordPage />} />
    <Route path="/reset-password" element={<RequireAuth><ResetPasswordPage /></RequireAuth>} />
    <Route path="/app" element={<RequireAuth><AppShell /></RequireAuth>}>
      <Route index element={<Navigate to="home" replace />} />
      <Route path="home" element={<RequireHousehold><DashboardPage /></RequireHousehold>} />
      <Route path="board" element={<RequireHousehold><BoardPage /></RequireHousehold>} />
      <Route path="packages" element={<RequireHousehold><PackagesPage /></RequireHousehold>} />
      <Route path="bills" element={<RequireHousehold><BillsPage /></RequireHousehold>} />
      <Route path="lost-found" element={<RequireHousehold><LostFoundPage /></RequireHousehold>} />
      <Route path="helpies" element={<RequireHousehold><HelpiesPage /></RequireHousehold>} />
      <Route path="notifications" element={<NotificationsPage />} />
      <Route path="moderation" element={<ModerationPage />} />
      <Route path="terms-of-use" element={<LegalDocumentPage document="terms" inApp />} />
      <Route path="privacy-policy" element={<LegalDocumentPage document="privacy" inApp />} />
      <Route path="profile" element={<RequireHousehold><ProfilePage /></RequireHousehold>} />
      <Route path="household" element={<HouseholdPage />} />
      <Route path="*" element={<Navigate to="/app/home" replace />} />
    </Route>
    <Route path="*" element={<HomeRedirect />} />
    </> : <Route path="*" element={<ConfigurationRequired />} />}
  </Routes>;
}

function AppRoutes() {
  return <BrowserRouter><AppProvider><ApplicationRoutes /><GlobalToast /></AppProvider></BrowserRouter>;
}

export default function App() { return <AppRoutes />; }
