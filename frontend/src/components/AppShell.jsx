import React, { useState, useEffect } from "react";
import { NavLink, Link, useNavigate } from "react-router-dom";
import {
  LayoutDashboard,
  ArrowLeftRight,
  Landmark,
  Target,
  Tag,
  Settings,
  Plus,
  Sun,
  Moon,
  LogOut,
  Menu,
  X,
} from "lucide-react";
import { useAuth } from "../context/UserContext";
import { useTheme } from "../context/ThemeContext";
import { useTransactionDrawer } from "../context/TransactionDrawerContext";

const BrandMark = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <rect x="2" y="3" width="20" height="18" rx="4" stroke="currentColor" strokeWidth="1.8" />
    <path d="M6.5 9.5H17.5" stroke="var(--accent)" strokeWidth="1.8" strokeLinecap="round" />
    <path d="M6.5 14.5H13" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
  </svg>
);

export default function AppShell({ children }) {
  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const { openAddDrawer } = useTransactionDrawer();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);

  // Global keyboard shortcut 'n' to open Add Transaction drawer when authenticated
  useEffect(() => {
    if (!user) return;
    const handleKeyDown = (e) => {
      const tag = document.activeElement?.tagName;
      const isEditable =
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        document.activeElement?.isContentEditable;
      if (!isEditable && !e.metaKey && !e.ctrlKey && !e.altKey && e.key.toLowerCase() === "n") {
        e.preventDefault();
        openAddDrawer();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [user, openAddDrawer]);

  const handleLogout = () => {
    logout();
    setMobileOpen(false);
    navigate("/");
  };

  if (!user) {
    return (
      <div style={{ minHeight: "100vh", backgroundColor: "var(--bg-canvas)", color: "var(--text-primary)" }}>
        <header
          style={{
            borderBottom: "1px solid var(--border-subtle)",
            backgroundColor: "var(--bg-sidebar)",
            position: "sticky",
            top: 0,
            zIndex: 20,
          }}
        >
          <div
            className="d-flex align-items-center justify-content-between"
            style={{ maxWidth: 1160, margin: "0 auto", padding: "14px 24px" }}
          >
            <Link
              to="/"
              className="d-flex align-items-center gap-2 text-decoration-none"
              style={{ color: "var(--text-primary)", fontWeight: 600, fontSize: "15px" }}
            >
              <BrandMark />
              <span>Ledger</span>
            </Link>

            <div className="d-flex align-items-center gap-2">
              <button
                type="button"
                onClick={toggleTheme}
                className="ed-btn ed-btn-ghost ed-btn-sm"
                aria-label="Toggle theme"
              >
                {theme === "dark" ? <Sun size={15} /> : <Moon size={15} />}
              </button>
              <Link to="/signin" className="ed-btn ed-btn-ghost ed-btn-sm">
                Sign in
              </Link>
              <Link to="/signup" className="ed-btn ed-btn-primary ed-btn-sm">
                Get started
              </Link>
            </div>
          </div>
        </header>
        <main>{children}</main>
      </div>
    );
  }

  const navItems = [
    { to: "/dashboard", label: "Overview", icon: LayoutDashboard },
    { to: "/transactions", label: "Transactions", icon: ArrowLeftRight },
    { to: "/accounts", label: "Accounts", icon: Landmark },
    { to: "/planning", label: "Planning", icon: Target },
    { to: "/recommendations", label: "Deals & Offers", icon: Tag },
    { to: "/settings", label: "Settings", icon: Settings },
  ];

  const displayName =
    user.firstName && user.firstName.trim()
      ? user.firstName.trim()
      : user.email?.split("@")[0] || "Account";

  return (
    <div className="app-shell">
      {mobileOpen && (
        <div className="sidebar-backdrop d-lg-none" onClick={() => setMobileOpen(false)} />
      )}

      <aside className={`app-sidebar ${mobileOpen ? "open" : ""}`}>
        <div className="d-flex align-items-center justify-content-between px-2 mb-3">
          <Link
            to="/dashboard"
            onClick={() => setMobileOpen(false)}
            className="d-flex align-items-center gap-2 text-decoration-none"
            style={{ color: "var(--text-primary)", fontWeight: 600, fontSize: "15px" }}
          >
            <BrandMark />
            <span>Ledger</span>
          </Link>
          <button
            type="button"
            className="ed-btn ed-btn-ghost ed-btn-sm d-lg-none"
            onClick={() => setMobileOpen(false)}
            aria-label="Close navigation"
          >
            <X size={16} />
          </button>
        </div>

        <button
          type="button"
          className="ed-btn ed-btn-primary w-100 justify-content-between mb-3"
          onClick={() => {
            setMobileOpen(false);
            openAddDrawer();
          }}
        >
          <span className="d-flex align-items-center gap-2">
            <Plus size={15} />
            Add Transaction
          </span>
          <kbd
            style={{
              fontSize: "10px",
              padding: "1px 5px",
              borderRadius: "4px",
              background: "rgba(255,255,255,0.2)",
              color: "#fff",
              fontFamily: "inherit",
            }}
          >
            N
          </kbd>
        </button>

        <nav className="flex-grow-1">
          {navItems.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              onClick={() => setMobileOpen(false)}
              className={({ isActive }) => `nav-item-link ${isActive ? "active" : ""}`}
            >
              <Icon size={16} />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="pt-3 mt-3" style={{ borderTop: "1px solid var(--border-subtle)" }}>
          <button
            type="button"
            onClick={toggleTheme}
            className="nav-item-link w-100 border-0 bg-transparent text-start"
          >
            {theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}
            <span>{theme === "dark" ? "Light mode" : "Dark mode"}</span>
          </button>

          <div className="d-flex align-items-center justify-content-between px-2 pt-2 mt-1">
            <div style={{ minWidth: 0 }}>
              <div
                style={{
                  fontSize: "13px",
                  fontWeight: 600,
                  color: "var(--text-primary)",
                  whiteSpace: "nowrap",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                }}
              >
                {displayName}
              </div>
              <div
                style={{
                  fontSize: "11.5px",
                  color: "var(--text-muted)",
                  whiteSpace: "nowrap",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                }}
              >
                {user.email}
              </div>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              className="ed-btn ed-btn-ghost ed-btn-sm"
              title="Log out"
              aria-label="Log out"
            >
              <LogOut size={15} />
            </button>
          </div>
        </div>
      </aside>

      <div className="app-main">
        <div className="mobile-topbar">
          <div className="d-flex align-items-center gap-2">
            <button
              type="button"
              className="ed-btn ed-btn-ghost ed-btn-sm"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation"
            >
              <Menu size={18} />
            </button>
            <span style={{ fontWeight: 600, fontSize: "15px" }}>Ledger</span>
          </div>
          <button
            type="button"
            className="ed-btn ed-btn-primary ed-btn-sm"
            onClick={() => openAddDrawer()}
          >
            <Plus size={14} />
            Add
          </button>
        </div>

        <main className="app-content">{children}</main>
      </div>
    </div>
  );
}
