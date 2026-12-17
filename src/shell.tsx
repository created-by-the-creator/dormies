import { useEffect, useRef, useState } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { Bell, ChevronDown, Home, LayoutGrid, Package, ReceiptText, Search, HelpCircle, UserRound, Moon, Sun, Menu, X, Plus, Siren, LogOut, Check, ShieldCheck } from "lucide-react";
import { useApp } from "./context";
import { Avatar, BrandLogo } from "./components";
import { formatDate } from "./data";

const mainLinks = [
  { to: "/app/home", label: "Home", icon: Home },
  { to: "/app/board", label: "The Board", icon: LayoutGrid },
  { to: "/app/packages", label: "PackagePal", icon: Package },
  { to: "/app/bills", label: "DueBuddy", icon: ReceiptText },
  { to: "/app/lost-found", label: "Lost & Found", icon: Search },
  { to: "/app/helpies", label: "Helpies", icon: HelpCircle },
];

export function AppShell() {
  const { currentUser, household, currentHousehold, households, notifications, selectHousehold, signOut, dark, setDark, notify, markAllNotificationsRead, isPlatformModerator } = useApp();
  const [drawer, setDrawer] = useState(false);
  const [householdsOpen, setHouseholdsOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const notificationRef = useRef<HTMLDivElement>(null);
  const location = useLocation();
  const navigate = useNavigate();
  const locationState = location.state as { returnTo?: unknown } | null;
  const isAppLegalPage = location.pathname === "/app/terms-of-use" || location.pathname === "/app/privacy-policy";
  const savedLegalReturn = locationState?.returnTo;
  const legalReturnTo = typeof savedLegalReturn === "string"
    && savedLegalReturn.startsWith("/app/")
    && savedLegalReturn !== "/app/terms-of-use"
    && savedLegalReturn !== "/app/privacy-policy"
    ? savedLegalReturn
    : isAppLegalPage ? "/app/home" : location.pathname;
  const closeDrawer = () => setDrawer(false);
  const isHelpies = location.pathname.includes("helpies");
  useEffect(() => {
    if (!notificationsOpen) return;
    const closeOnOutsideClick = (event: PointerEvent) => {
      if (event.target instanceof Node && !notificationRef.current?.contains(event.target)) {
        setNotificationsOpen(false);
      }
    };
    document.addEventListener("pointerdown", closeOnOutsideClick);
    return () => document.removeEventListener("pointerdown", closeOnOutsideClick);
  }, [notificationsOpen]);
  return <div className="app-shell">
    <aside className={`sidebar ${drawer ? "sidebar-open" : ""}`}>
      <div className="brand-row"><Link className="brand" to="/app/home" onClick={closeDrawer}><BrandLogo /></Link><button className="mobile-close icon-btn" aria-label="Close navigation" onClick={closeDrawer}><X size={19} /></button></div>
      <div className="household-wrap">
        <button className="household-switch" onClick={() => setHouseholdsOpen(!householdsOpen)}>
          <span className="house-icon">⌂</span><span className="household-meta"><b>{household.split(" · ")[0]}</b><small>{household.split(" · ")[1]}</small></span><ChevronDown size={15} />
        </button>
        {householdsOpen && <div className="household-menu">
          {households.map((item) => <button key={item.id} onClick={() => { setHouseholdsOpen(false); void selectHousehold(item.id).then(() => notify(`Switched to ${item.name}`, "info")).catch((error: unknown) => notify(error instanceof Error ? error.message : "Could not switch households.", "error")); }}><span>{item.name}</span>{currentHousehold?.id === item.id && <Check size={14} />}</button>)}
          <button onClick={() => { setHouseholdsOpen(false); navigate("/app/household"); }}><Plus size={14} /> Join or Create a Household</button>
        </div>}
      </div>
      <div className="sidebar-label">YOUR HOME</div>
      <nav className="side-nav">{mainLinks.map(({ to, label, icon: Icon }) => <NavLink key={to} to={to} onClick={closeDrawer} className={({ isActive }) => `nav-link ${isActive ? "nav-active" : ""}`}><Icon size={18} strokeWidth={1.8} /><span>{label}</span>{label === "Helpies" && <span className="nav-indicator" />}</NavLink>)}{isPlatformModerator && <NavLink to="/app/moderation" onClick={closeDrawer} className={({ isActive }) => `nav-link ${isActive ? "nav-active" : ""}`}><ShieldCheck size={18} strokeWidth={1.8} /><span>Moderation</span></NavLink>}</nav>
      <div className="sidebar-spacer" />
      <button className={`sos-shortcut ${isHelpies ? "sos-shortcut-active" : ""}`} onClick={() => { closeDrawer(); navigate("/app/helpies?trigger=1"); }}><span><Siren size={17} /></span><span><b>Need help now?</b><small>Trigger an SOS</small></span><span className="shortcut-arrow">↗</span></button>
      <div className="sidebar-tools">
        <NavLink to="/app/profile" onClick={closeDrawer} className={({ isActive }) => `nav-link ${isActive ? "nav-active" : ""}`}><UserRound size={18} /><span>Profile & settings</span></NavLink>
        <button className="nav-link theme-control" onClick={() => setDark(!dark)}>{dark ? <Sun size={18} /> : <Moon size={18} />}<span>{dark ? "Light mode" : "Dark mode"}</span><span className={`switch ${dark ? "switch-on" : ""}`} /></button>
      </div>
      <div className="sidebar-user">
        <Avatar initials={currentUser.initials} color={currentUser.color} />
        <div className="sidebar-user-meta"><b>{currentUser.name}</b><small>{currentUser.role} · {household.split(" · ")[0]}</small></div>
        <button aria-label="Sign out" className="icon-btn logout-mini" onClick={() => { void signOut().then(() => navigate("/welcome")).catch((error: unknown) => notify(error instanceof Error ? error.message : "Could not sign out.", "error")); }}><LogOut size={16} /></button>
      </div>
    </aside>
    {drawer && <button className="drawer-scrim" aria-label="Close menu" onClick={closeDrawer} />}
    <div className="main-column">
      <header className="topbar">
        <button className="mobile-menu icon-btn" aria-label="Open navigation" onClick={() => setDrawer(true)}><Menu size={21} /></button>
        <div className="mobile-brand"><BrandLogo /></div>
        <div className="topbar-right">
          <div className="notification-wrap" ref={notificationRef}><button className="icon-btn notification-btn" aria-label="Notifications" aria-expanded={notificationsOpen} onClick={() => { if (window.matchMedia("(max-width: 680px)").matches) { setNotificationsOpen(false); navigate("/app/notifications"); } else { setNotificationsOpen(!notificationsOpen); } }}><Bell size={19} />{notifications.some((item) => !item.read) && <i />}</button>
            {notificationsOpen && <div className="notification-popover"><div className="popover-head"><b>Notifications</b><button onClick={() => { setNotificationsOpen(false); void markAllNotificationsRead().then(() => notify("You're all caught up", "info")).catch((error: unknown) => notify(error instanceof Error ? error.message : "Could not update notifications.", "error")); }}>Mark all read</button></div>
              {notifications.length ? notifications.slice(0, 5).map((item) => <div className="notification-item" key={item.id}><span className={`notification-dot ${item.kind === "alert" ? "dot-red" : item.kind === "package" ? "dot-green" : "dot-amber"}`} /><div><b>{item.title}</b><p>{item.message}</p><small>{formatDate(item.date)}</small></div></div>) : <div className="notification-empty">No notifications yet.</div>}
              <Link to="/app/notifications" onClick={() => setNotificationsOpen(false)} className="popover-footer">View all notifications</Link>
            </div>}
          </div>
          <button className="top-avatar" title="Profile" onClick={() => navigate("/app/profile")}><Avatar initials={currentUser.initials} color={currentUser.color} size="sm" /></button>
        </div>
      </header>
      <main className="main-content"><div className="content-wrap"><Outlet /></div></main>
      <footer className="app-footer"><nav className="app-footer-legal" aria-label="Legal documents"><Link to="/app/terms-of-use" state={{ returnTo: legalReturnTo }}>Terms</Link><Link to="/app/privacy-policy" state={{ returnTo: legalReturnTo }}>Privacy</Link></nav><span>Made for living well together <span className="footer-heart">♥</span></span><span>© 2026 Dormies</span></footer>
    </div>
    <nav className="mobile-bottom-nav">{[
      { to: "/app/home", label: "Home", icon: Home },
      { to: "/app/board", label: "The Board", icon: LayoutGrid },
      { to: "/app/lost-found", label: "Lost & Found", icon: Search },
      { to: "/app/helpies", label: "Helpies", icon: HelpCircle },
      { to: "/app/profile", label: "Profile", icon: UserRound },
    ].map(({ to, label, icon: Icon }) => <NavLink key={to} to={to} className={({ isActive }) => `bottom-link ${isActive ? "bottom-active" : ""}`}><Icon size={19} /><span>{label}</span></NavLink>)}</nav>
  </div>;
}
