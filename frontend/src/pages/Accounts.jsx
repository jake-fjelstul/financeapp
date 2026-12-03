import React, { useState, useEffect, useMemo } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  Cell,
  ReferenceLine,
  CartesianGrid,
} from "recharts";
import {
  Plus,
  Pencil,
  Archive,
  ArchiveRestore,
  ArrowRight,
  X,
  Link2,
  RefreshCw,
  Unlink,
  Building2,
} from "lucide-react";
import { getAccounts, createAccount, updateAccount, deleteAccount } from "../api/accounts";
import {
  getPlaidStatus,
  createPlaidLinkToken,
  exchangePlaidToken,
  syncPlaidConnection,
  disconnectPlaidConnection,
} from "../api/plaid";
import { useTransactionDrawer } from "../context/TransactionDrawerContext";

const TYPE_LABELS = {
  CHECKING: "Checking",
  SAVINGS: "Savings",
  CREDIT: "Credit Card",
  INVESTMENT: "Investment",
  CASH: "Cash",
};

const GROUP_ORDER = [
  { key: "cash_banking", title: "Cash & Banking", types: ["CHECKING", "SAVINGS", "CASH"] },
  { key: "credit", title: "Credit Cards", types: ["CREDIT"] },
  { key: "investments", title: "Investments", types: ["INVESTMENT"] },
];

const DEMO_INSTITUTIONS = [
  { id: "ins_chase", name: "Chase", subtitle: "Checking & Sapphire Credit Card" },
  { id: "ins_bofa", name: "Bank of America", subtitle: "Advantage Checking & Cash Rewards" },
  { id: "ins_capital_one", name: "Capital One", subtitle: "360 Checking & Venture Card" },
  { id: "ins_amex", name: "American Express", subtitle: "Checking & Gold Card" },
];

function loadPlaidScript() {
  return new Promise((resolve, reject) => {
    if (window.Plaid) {
      resolve(window.Plaid);
      return;
    }
    const existing = document.getElementById("plaid-link-script");
    if (existing) {
      existing.addEventListener("load", () => resolve(window.Plaid));
      existing.addEventListener("error", reject);
      return;
    }
    const script = document.createElement("script");
    script.id = "plaid-link-script";
    script.src = "https://cdn.plaid.com/link/v2/stable/link-initialize.js";
    script.async = true;
    script.onload = () => resolve(window.Plaid);
    script.onerror = () => reject(new Error("Failed to load Plaid Link"));
    document.body.appendChild(script);
  });
}

export default function Accounts() {
  const { dataVersion, notifyDataChanged, openAddDrawer } = useTransactionDrawer();
  const navigate = useNavigate();

  const [accounts, setAccounts] = useState([]);
  const [plaidStatus, setPlaidStatus] = useState({ configured: false, env: "sandbox", connections: [] });
  const [loading, setLoading] = useState(true);
  const [showArchived, setShowArchived] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingAccount, setEditingAccount] = useState(null);
  const [formState, setFormState] = useState({ name: "", type: "CHECKING", startingBalance: "0" });
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);

  // Plaid / Demo connect state
  const [connectingBank, setConnectingBank] = useState(false);
  const [demoModalOpen, setDemoModalOpen] = useState(false);
  const [customBankName, setCustomBankName] = useState("");
  const [syncingId, setSyncingId] = useState(null);
  const [syncBanner, setSyncBanner] = useState(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);

    Promise.all([
      getAccounts(),
      getPlaidStatus().catch(() => ({ data: { configured: false, env: "sandbox", connections: [] } })),
    ])
      .then(([accRes, plaidRes]) => {
        if (cancelled) return;
        setAccounts(accRes.data || []);
        setPlaidStatus(plaidRes.data || { configured: false, env: "sandbox", connections: [] });
      })
      .catch((err) => console.error("Failed to fetch accounts:", err))
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [dataVersion]);

  const visibleAccounts = useMemo(
    () => accounts.filter((a) => (showArchived ? true : !a.archived)),
    [accounts, showArchived]
  );

  const netWorth = useMemo(
    () =>
      accounts
        .filter((a) => !a.archived)
        .reduce((sum, a) => sum + (parseFloat(a.balance) || 0), 0),
    [accounts]
  );

  const chartData = useMemo(
    () =>
      accounts
        .filter((a) => !a.archived)
        .map((a) => ({
          name: a.name,
          balance: parseFloat(Number(a.balance || 0).toFixed(2)),
        })),
    [accounts]
  );

  const openCreateModal = () => {
    setEditingAccount(null);
    setFormState({ name: "", type: "CHECKING", startingBalance: "0" });
    setFormError("");
    setModalOpen(true);
  };

  const openEditModal = (e, acc) => {
    e.stopPropagation();
    setEditingAccount(acc);
    setFormState({
      name: acc.name || "",
      type: acc.type || "CHECKING",
      startingBalance: String(acc.startingBalance ?? 0),
    });
    setFormError("");
    setModalOpen(true);
  };

  const handleSaveAccount = async (e) => {
    e.preventDefault();
    setFormError("");
    if (!formState.name.trim()) {
      setFormError("Account name is required.");
      return;
    }

    const payload = {
      name: formState.name.trim(),
      type: formState.type,
      startingBalance: parseFloat(formState.startingBalance) || 0,
    };

    try {
      setSaving(true);
      if (editingAccount) {
        await updateAccount(editingAccount.id, payload);
      } else {
        await createAccount(payload);
      }
      setModalOpen(false);
      notifyDataChanged();
    } catch (err) {
      setFormError(err.response?.data?.error || "Failed to save account.");
    } finally {
      setSaving(false);
    }
  };

  const handleToggleArchive = async (e, acc) => {
    e.stopPropagation();
    try {
      if (acc.archived) {
        await updateAccount(acc.id, { archived: false });
      } else {
        await deleteAccount(acc.id);
      }
      notifyDataChanged();
    } catch (err) {
      alert(err.response?.data?.error || "Failed to update account.");
    }
  };

  const handleConnectBank = async () => {
    setSyncBanner(null);
    setConnectingBank(true);
    try {
      const res = await createPlaidLinkToken();
      const { linkToken, demoMode } = res.data || {};

      if (demoMode) {
        setDemoModalOpen(true);
        setConnectingBank(false);
        return;
      }

      const Plaid = await loadPlaidScript();
      const handler = Plaid.create({
        token: linkToken,
        onSuccess: async (publicToken, metadata) => {
          try {
            const exchangeRes = await exchangePlaidToken({
              publicToken,
              institutionName: metadata?.institution?.name || "Connected Bank",
              institutionId: metadata?.institution?.institution_id || "",
              demoMode: "false",
            });
            setSyncBanner({
              type: "success",
              text: `Connected ${exchangeRes.data.institutionName} and synced ${exchangeRes.data.added || 0} transaction(s).`,
            });
            notifyDataChanged();
          } catch (err) {
            setSyncBanner({
              type: "error",
              text: err.response?.data?.error || "Failed to link bank.",
            });
          } finally {
            setConnectingBank(false);
          }
        },
        onExit: () => {
          setConnectingBank(false);
        },
      });
      handler.open();
    } catch (err) {
      setSyncBanner({
        type: "error",
        text: err.response?.data?.error || err.message || "Could not start bank link.",
      });
      setConnectingBank(false);
    }
  };

  const handleConnectDemoBank = async (name, institutionId = "ins_demo") => {
    if (!name.trim()) return;
    setConnectingBank(true);
    try {
      const res = await exchangePlaidToken({
        publicToken: "demo-public-token",
        institutionName: name.trim(),
        institutionId,
        demoMode: "true",
      });
      setDemoModalOpen(false);
      setCustomBankName("");
      setSyncBanner({
        type: "success",
        text: `Connected ${res.data.institutionName} (Demo Sandbox) and synced ${res.data.added || 0} transactions.`,
      });
      notifyDataChanged();
    } catch (err) {
      setSyncBanner({
        type: "error",
        text: err.response?.data?.error || "Failed to connect demo bank.",
      });
    } finally {
      setConnectingBank(false);
    }
  };

  const handleSyncConnection = async (conn) => {
    setSyncingId(conn.id);
    setSyncBanner(null);
    try {
      const res = await syncPlaidConnection(conn.id);
      const { added = 0, modified = 0, removed = 0 } = res.data || {};
      setSyncBanner({
        type: "success",
        text: `Synced ${conn.institutionName}: ${added} added, ${modified} updated, ${removed} removed.`,
      });
      notifyDataChanged();
    } catch (err) {
      setSyncBanner({
        type: "error",
        text: err.response?.data?.error || "Sync failed.",
      });
    } finally {
      setSyncingId(null);
    }
  };

  const handleDisconnect = async (conn) => {
    if (!window.confirm(`Disconnect ${conn.institutionName}? Existing synced accounts and transactions will be kept.`)) {
      return;
    }
    try {
      await disconnectPlaidConnection(conn.id);
      notifyDataChanged();
    } catch (err) {
      setSyncBanner({
        type: "error",
        text: err.response?.data?.error || "Failed to disconnect bank.",
      });
    }
  };

  const chartColors = ["#10b981", "#3b82f6", "#8b5cf6", "#f59e0b", "#ec4899"];

  return (
    <div>
      {/* Header */}
      <div className="d-flex flex-wrap align-items-center justify-content-between gap-3 mb-4">
        <div>
          <div className="ed-section-label mb-1">Balances &amp; Sync</div>
          <h1 style={{ fontSize: "24px", fontWeight: 700, margin: 0 }}>Accounts</h1>
        </div>

        <div className="d-flex flex-wrap align-items-center gap-2">
          <button
            type="button"
            className="ed-btn ed-btn-ghost ed-btn-sm"
            onClick={() => setShowArchived((v) => !v)}
          >
            {showArchived ? "Hide archived" : "Show archived"}
          </button>
          <button
            type="button"
            className="ed-btn"
            onClick={handleConnectBank}
            disabled={connectingBank}
          >
            <Link2 size={15} />
            {connectingBank ? "Connecting..." : "Connect Bank"}
          </button>
          <button type="button" className="ed-btn ed-btn-primary" onClick={openCreateModal}>
            <Plus size={15} />
            New Account
          </button>
        </div>
      </div>

      {syncBanner && (
        <div
          className="mb-3 p-3 rounded d-flex justify-content-between align-items-center"
          style={{
            backgroundColor:
              syncBanner.type === "success" ? "var(--positive-soft)" : "var(--negative-soft)",
            color: syncBanner.type === "success" ? "var(--positive)" : "var(--negative)",
            fontSize: "13px",
          }}
        >
          <span>{syncBanner.text}</span>
          <button
            type="button"
            className="ed-btn ed-btn-ghost ed-btn-sm"
            onClick={() => setSyncBanner(null)}
          >
            <X size={14} />
          </button>
        </div>
      )}

      {/* Net Worth Summary */}
      <div className="ed-card p-3 p-md-4 mb-4 d-flex flex-wrap justify-content-between align-items-center gap-3">
        <div>
          <div className="ed-section-label mb-1">Total Net Worth</div>
          <div className="tabular-nums" style={{ fontSize: "28px", fontWeight: 700 }}>
            ${netWorth.toFixed(2)}
          </div>
        </div>
        <button
          type="button"
          className="ed-btn"
          onClick={() => openAddDrawer({ type: "transfer" })}
        >
          Transfer between accounts
        </button>
      </div>

      {/* Connected Bank Institutions */}
      <div className="ed-card p-3 p-md-4 mb-4">
        <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
          <div>
            <div className="ed-section-label mb-1">Automatic Bank Feed</div>
            <h2 style={{ fontSize: "15px", fontWeight: 600, margin: 0 }}>
              Connected Institutions
            </h2>
          </div>
          <span className={`ed-badge ${plaidStatus.configured ? "ed-badge-positive" : "ed-badge-info"}`}>
            {plaidStatus.configured ? `Plaid (${plaidStatus.env})` : "Demo Sandbox Mode (no Plaid keys set)"}
          </span>
        </div>

        {plaidStatus.connections && plaidStatus.connections.length > 0 ? (
          <div className="row g-2">
            {plaidStatus.connections.map((conn) => (
              <div key={conn.id} className="col-md-6">
                <div
                  className="p-3 rounded d-flex justify-content-between align-items-center gap-2"
                  style={{ backgroundColor: "var(--bg-elevated)", border: "1px solid var(--border-subtle)" }}
                >
                  <div className="d-flex align-items-center gap-2" style={{ minWidth: 0 }}>
                    <Building2 size={18} style={{ color: "var(--accent)", flexShrink: 0 }} />
                    <div style={{ minWidth: 0 }}>
                      <div className="d-flex align-items-center gap-2">
                        <span style={{ fontWeight: 600, fontSize: "14px" }}>{conn.institutionName}</span>
                        {conn.demoMode && <span className="ed-badge">Demo</span>}
                      </div>
                      <div style={{ fontSize: "11.5px", color: "var(--text-muted)" }}>
                        {conn.lastSyncedAt
                          ? `Last synced ${new Date(conn.lastSyncedAt).toLocaleString()}`
                          : "Ready to sync"}
                      </div>
                    </div>
                  </div>
                  <div className="d-flex gap-1" style={{ flexShrink: 0 }}>
                    <button
                      type="button"
                      className="ed-btn ed-btn-sm"
                      onClick={() => handleSyncConnection(conn)}
                      disabled={syncingId === conn.id}
                    >
                      <RefreshCw size={13} />
                      {syncingId === conn.id ? "Syncing..." : "Sync"}
                    </button>
                    <button
                      type="button"
                      className="ed-btn ed-btn-ghost ed-btn-sm"
                      style={{ color: "var(--negative)" }}
                      onClick={() => handleDisconnect(conn)}
                      title="Disconnect institution"
                    >
                      <Unlink size={13} />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="d-flex flex-wrap justify-content-between align-items-center gap-2">
            <p style={{ fontSize: "13px", color: "var(--text-secondary)", margin: 0 }}>
              {plaidStatus.configured
                ? "Connect a bank account via Plaid Link to automatically import balances and purchases."
                : "Test bank syncing immediately in Demo Mode, or set PLAID_CLIENT_ID and PLAID_SECRET to connect real banks via Plaid."}
            </p>
            <button type="button" className="ed-btn ed-btn-sm" onClick={handleConnectBank} disabled={connectingBank}>
              <Link2 size={13} />
              Connect Bank
            </button>
          </div>
        )}
      </div>

      {/* Grouped Account Cards */}
      {loading ? (
        <div className="ed-card p-5 text-center" style={{ color: "var(--text-muted)" }}>
          Loading accounts...
        </div>
      ) : (
        GROUP_ORDER.map((group) => {
          const items = visibleAccounts.filter((a) => group.types.includes(a.type));
          if (items.length === 0) return null;

          const groupTotal = items
            .filter((a) => !a.archived)
            .reduce((s, a) => s + (parseFloat(a.balance) || 0), 0);

          return (
            <div key={group.key} className="mb-4">
              <div className="d-flex justify-content-between align-items-center mb-2 px-1">
                <span className="ed-section-label">{group.title}</span>
                <span className="tabular-nums" style={{ fontSize: "13px", fontWeight: 600, color: "var(--text-secondary)" }}>
                  ${groupTotal.toFixed(2)}
                </span>
              </div>

              <div className="row g-3">
                {items.map((acc) => (
                  <div key={acc.id} className="col-md-6 col-lg-4">
                    <div
                      className="ed-card ed-card-hover p-3 h-100 d-flex flex-column justify-content-between"
                      style={{
                        cursor: "pointer",
                        opacity: acc.archived ? 0.6 : 1,
                      }}
                      onClick={() => navigate(`/accounts/${encodeURIComponent(acc.name)}`)}
                    >
                      <div>
                        <div className="d-flex justify-content-between align-items-start mb-2">
                          <div>
                            <div className="d-flex align-items-center gap-2">
                              <h2 style={{ fontSize: "16px", fontWeight: 600, margin: 0 }}>{acc.name}</h2>
                              {acc.archived && <span className="ed-badge">Archived</span>}
                            </div>
                            <span style={{ fontSize: "12px", color: "var(--text-muted)" }}>
                              {TYPE_LABELS[acc.type] || acc.type} · {acc.transactionCount} transactions
                            </span>
                          </div>

                          <div className="d-flex gap-1">
                            <button
                              type="button"
                              className="ed-btn ed-btn-ghost ed-btn-sm"
                              onClick={(e) => openEditModal(e, acc)}
                              title="Edit account"
                              aria-label="Edit account"
                            >
                              <Pencil size={13} />
                            </button>
                            <button
                              type="button"
                              className="ed-btn ed-btn-ghost ed-btn-sm"
                              onClick={(e) => handleToggleArchive(e, acc)}
                              title={acc.archived ? "Restore account" : "Archive or delete account"}
                              aria-label={acc.archived ? "Restore account" : "Archive account"}
                            >
                              {acc.archived ? <ArchiveRestore size={13} /> : <Archive size={13} />}
                            </button>
                          </div>
                        </div>

                        <div
                          className="tabular-nums my-3"
                          style={{
                            fontSize: "24px",
                            fontWeight: 700,
                            color: acc.balance < 0 ? "var(--negative)" : "var(--text-primary)",
                          }}
                        >
                          ${Number(acc.balance || 0).toFixed(2)}
                        </div>
                      </div>

                      <div
                        className="d-flex justify-content-between align-items-center pt-2"
                        style={{ borderTop: "1px solid var(--border-subtle)", fontSize: "12px", color: "var(--text-secondary)" }}
                      >
                        <span className="tabular-nums">
                          In ${Number(acc.totalIncome || 0).toFixed(0)} · Out ${Number(acc.totalExpenses || 0).toFixed(0)}
                        </span>
                        <Link
                          to={`/accounts/${encodeURIComponent(acc.name)}`}
                          onClick={(e) => e.stopPropagation()}
                          style={{ color: "var(--accent)", textDecoration: "none", fontWeight: 500 }}
                          className="d-inline-flex align-items-center gap-1"
                        >
                          Ledger <ArrowRight size={12} />
                        </Link>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          );
        })
      )}

      {/* Balance Comparison Chart */}
      {chartData.length > 0 && (
        <div className="ed-card p-3 p-md-4 mt-2">
          <div className="ed-section-label mb-1">Comparison</div>
          <h2 style={{ fontSize: "15px", fontWeight: 600, marginBottom: "16px" }}>
            Account Balances
          </h2>
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={chartData}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" vertical={false} />
              <XAxis dataKey="name" stroke="var(--text-muted)" fontSize={12} tickLine={false} axisLine={false} />
              <YAxis stroke="var(--text-muted)" fontSize={12} tickLine={false} axisLine={false} />
              <Tooltip
                contentStyle={{
                  backgroundColor: "var(--bg-surface)",
                  border: "1px solid var(--border-strong)",
                  borderRadius: "8px",
                  color: "var(--text-primary)",
                  fontSize: "13px",
                }}
              />
              {chartData.some((item) => item.balance < 0) && (
                <ReferenceLine y={0} stroke="var(--border-strong)" strokeDasharray="4 4" />
              )}
              <Bar dataKey="balance" radius={[4, 4, 0, 0]} maxBarSize={44}>
                {chartData.map((_, index) => (
                  <Cell key={index} fill={chartColors[index % chartColors.length]} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}

      {/* Create / Edit Account Modal */}
      {modalOpen && (
        <div className="ed-modal-backdrop" onClick={() => setModalOpen(false)}>
          <div className="ed-modal" onClick={(e) => e.stopPropagation()}>
            <div className="ed-drawer-header">
              <h5 className="mb-0" style={{ fontSize: "16px", fontWeight: 600 }}>
                {editingAccount ? "Edit Account" : "New Account"}
              </h5>
              <button
                type="button"
                className="ed-btn ed-btn-ghost ed-btn-sm"
                onClick={() => setModalOpen(false)}
              >
                <X size={16} />
              </button>
            </div>
            <form onSubmit={handleSaveAccount}>
              <div className="p-4">
                {formError && (
                  <div
                    className="mb-3 p-2 rounded"
                    style={{ backgroundColor: "var(--negative-soft)", color: "var(--negative)", fontSize: "13px" }}
                  >
                    {formError}
                  </div>
                )}

                <div className="mb-3">
                  <label className="ed-label" htmlFor="acc-name">
                    Account Name
                  </label>
                  <input
                    id="acc-name"
                    type="text"
                    className="ed-input"
                    placeholder="e.g. Chase Checking, Amex Gold, HYSA"
                    value={formState.name}
                    onChange={(e) => setFormState({ ...formState, name: e.target.value })}
                    required
                    autoFocus
                  />
                </div>

                <div className="row g-2">
                  <div className="col-6">
                    <label className="ed-label" htmlFor="acc-type">
                      Account Type
                    </label>
                    <select
                      id="acc-type"
                      className="ed-select"
                      value={formState.type}
                      onChange={(e) => setFormState({ ...formState, type: e.target.value })}
                    >
                      <option value="CHECKING">Checking</option>
                      <option value="SAVINGS">Savings</option>
                      <option value="CREDIT">Credit Card</option>
                      <option value="INVESTMENT">Investment</option>
                      <option value="CASH">Cash</option>
                    </select>
                  </div>
                  <div className="col-6">
                    <label className="ed-label" htmlFor="acc-start">
                      Starting Balance ($)
                    </label>
                    <input
                      id="acc-start"
                      type="number"
                      step="0.01"
                      className="ed-input tabular-nums"
                      value={formState.startingBalance}
                      onChange={(e) => setFormState({ ...formState, startingBalance: e.target.value })}
                    />
                  </div>
                </div>
              </div>

              <div className="ed-drawer-footer justify-content-end">
                <button type="button" className="ed-btn" onClick={() => setModalOpen(false)}>
                  Cancel
                </button>
                <button type="submit" className="ed-btn ed-btn-primary" disabled={saving}>
                  {saving ? "Saving..." : editingAccount ? "Save Changes" : "Create Account"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Demo Bank Link Modal (used when PLAID_CLIENT_ID / PLAID_SECRET aren't set) */}
      {demoModalOpen && (
        <div className="ed-modal-backdrop" onClick={() => setDemoModalOpen(false)}>
          <div className="ed-modal" onClick={(e) => e.stopPropagation()}>
            <div className="ed-drawer-header">
              <div>
                <div className="ed-section-label">Plaid Sandbox Demo</div>
                <h5 className="mb-0 mt-1" style={{ fontSize: "16px", fontWeight: 600 }}>
                  Connect a Bank Institution
                </h5>
              </div>
              <button
                type="button"
                className="ed-btn ed-btn-ghost ed-btn-sm"
                onClick={() => setDemoModalOpen(false)}
              >
                <X size={16} />
              </button>
            </div>
            <div className="p-4">
              <p style={{ fontSize: "13px", color: "var(--text-secondary)", marginBottom: "14px" }}>
                <code>PLAID_CLIENT_ID</code> and <code>PLAID_SECRET</code> are not configured on the server yet.
                Choose a simulated bank below to test automatic account linking and transaction syncing:
              </p>

              <div className="d-flex flex-column gap-2 mb-3">
                {DEMO_INSTITUTIONS.map((inst) => (
                  <button
                    key={inst.id}
                    type="button"
                    className="ed-card ed-card-hover p-3 text-start d-flex justify-content-between align-items-center"
                    style={{ background: "var(--bg-elevated)", cursor: "pointer" }}
                    disabled={connectingBank}
                    onClick={() => handleConnectDemoBank(inst.name, inst.id)}
                  >
                    <div>
                      <div style={{ fontWeight: 600, fontSize: "14px", color: "var(--text-primary)" }}>
                        {inst.name}
                      </div>
                      <div style={{ fontSize: "12px", color: "var(--text-muted)" }}>{inst.subtitle}</div>
                    </div>
                    <ArrowRight size={15} style={{ color: "var(--text-muted)" }} />
                  </button>
                ))}
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleConnectDemoBank(customBankName, "ins_custom");
                }}
                className="d-flex gap-2"
              >
                <input
                  type="text"
                  className="ed-input"
                  placeholder="Or enter another bank name..."
                  value={customBankName}
                  onChange={(e) => setCustomBankName(e.target.value)}
                />
                <button
                  type="submit"
                  className="ed-btn ed-btn-primary"
                  disabled={connectingBank || !customBankName.trim()}
                >
                  Connect
                </button>
              </form>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
