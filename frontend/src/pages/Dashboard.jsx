import React, { useState, useEffect, useMemo } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
} from "recharts";
import { ArrowRight, Repeat, Tag, X, ExternalLink, Plus } from "lucide-react";
import { getAllTransactions } from "../api/transactions";
import { getAccounts } from "../api/accounts";
import { getAllBudgets, upsertBudget } from "../api/budgets";
import { getRecommendations } from "../api/recommendations";
import { useAuth } from "../context/UserContext";
import { useTransactionDrawer } from "../context/TransactionDrawerContext";
import { parseLocalDate, getYearMonthKey, formatLocalDate } from "../utils/dateUtils";
import { loadBudgetsForUser } from "../utils/budgetStorage";

const CashflowTooltip = ({ active, payload, label }) => {
  if (!active || !payload || !payload.length) return null;
  return (
    <div
      style={{
        backgroundColor: "var(--bg-surface)",
        border: "1px solid var(--border-strong)",
        borderRadius: "8px",
        padding: "10px 12px",
        fontSize: "12.5px",
        boxShadow: "var(--shadow-lg)",
      }}
    >
      <div style={{ fontWeight: 600, marginBottom: "4px", color: "var(--text-primary)" }}>
        {label}
      </div>
      {payload.map((entry) => (
        <div
          key={entry.dataKey}
          className="d-flex justify-content-between gap-3 tabular-nums"
          style={{ color: entry.color }}
        >
          <span>{entry.name}:</span>
          <span style={{ fontWeight: 600 }}>${Number(entry.value || 0).toFixed(2)}</span>
        </div>
      ))}
    </div>
  );
};

export default function Dashboard() {
  const { user } = useAuth();
  const { openAddDrawer, openEditDrawer, dataVersion } = useTransactionDrawer();
  const navigate = useNavigate();

  const [range, setRange] = useState("this_month");
  const [transactions, setTransactions] = useState([]);
  const [accounts, setAccounts] = useState([]);
  const [budgets, setBudgets] = useState({});
  const [deals, setDeals] = useState([]);
  const [dealsDismissed, setDealsDismissed] = useState(
    () => sessionStorage.getItem("deals_strip_dismissed") === "1"
  );
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);

    Promise.all([
      getAllTransactions(),
      getAccounts(),
      getAllBudgets(),
      getRecommendations(0, 2).catch(() => ({ data: { products: [] } })),
    ])
      .then(async ([txRes, accRes, budgetRes, recRes]) => {
        if (cancelled) return;
        setTransactions(txRes.data || []);
        setAccounts(accRes.data || []);
        setDeals(recRes.data?.products || []);

        let dbBudgets = budgetRes.data || {};
        // Auto-migrate legacy localStorage budgets once if DB is empty
        if (Object.keys(dbBudgets).length === 0) {
          const legacy = loadBudgetsForUser(user?.email);
          const entries = Object.entries(legacy || {});
          if (entries.length > 0) {
            for (const [monthKey, val] of entries) {
              if (/^\d{4}-\d{2}$/.test(monthKey)) {
                try {
                  const saved = await upsertBudget(monthKey, {
                    expectedIncome: val.expectedIncome || 0,
                    categories: val.categories || {},
                  });
                  dbBudgets[monthKey] = saved.data;
                } catch {
                  // Ignore migration errors for malformed legacy entries
                }
              }
            }
          }
        }
        if (!cancelled) setBudgets(dbBudgets);
      })
      .catch((err) => console.error("Failed to load overview data:", err))
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [dataVersion, user?.email]);

  const netWorth = useMemo(() => {
    return accounts
      .filter((a) => !a.archived)
      .reduce((sum, a) => sum + (parseFloat(a.balance) || 0), 0);
  }, [accounts]);

  const filteredTransactions = useMemo(() => {
    const now = new Date();
    const startOfThisMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const startOf3Months = new Date(now.getFullYear(), now.getMonth() - 2, 1);
    const startOfYear = new Date(now.getFullYear(), 0, 1);

    return transactions.filter((t) => {
      if (range === "all_time") return true;
      const d = parseLocalDate(t.date);
      if (!d) return false;
      if (range === "this_month") return d >= startOfThisMonth;
      if (range === "last_3_months") return d >= startOf3Months;
      if (range === "ytd") return d >= startOfYear;
      return true;
    });
  }, [transactions, range]);

  const kpis = useMemo(() => {
    let income = 0;
    let spending = 0;
    filteredTransactions.forEach((t) => {
      const amt = parseFloat(t.amount) || 0;
      const type = (t.type || "").toLowerCase();
      if (type === "income") income += amt;
      else if (type === "expense") spending += amt;
    });
    const net = income - spending;
    const savingsRate = income > 0 ? (net / income) * 100 : 0;
    return { income, spending, net, savingsRate };
  }, [filteredTransactions]);

  const cashFlowSeries = useMemo(() => {
    const buckets = {};
    filteredTransactions.forEach((t) => {
      const d = parseLocalDate(t.date);
      if (!d) return;
      const type = (t.type || "").toLowerCase();
      if (type !== "income" && type !== "expense") return;

      const key =
        range === "all_time"
          ? String(d.getFullYear())
          : `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;

      if (!buckets[key]) {
        buckets[key] = {
          key,
          label:
            range === "all_time"
              ? String(d.getFullYear())
              : d.toLocaleString("default", { month: "short", year: "2-digit" }),
          income: 0,
          spending: 0,
        };
      }
      const amt = parseFloat(t.amount) || 0;
      if (type === "income") buckets[key].income += amt;
      else buckets[key].spending += amt;
    });

    return Object.values(buckets)
      .sort((a, b) => a.key.localeCompare(b.key))
      .map((b) => ({
        ...b,
        income: parseFloat(b.income.toFixed(2)),
        spending: parseFloat(b.spending.toFixed(2)),
      }));
  }, [filteredTransactions, range]);

  const topCategories = useMemo(() => {
    const map = {};
    let total = 0;
    filteredTransactions.forEach((t) => {
      if ((t.type || "").toLowerCase() !== "expense") return;
      const cat = (t.category && t.category.trim()) || "Uncategorized";
      const amt = parseFloat(t.amount) || 0;
      map[cat] = (map[cat] || 0) + amt;
      total += amt;
    });
    return Object.entries(map)
      .sort(([, a], [, b]) => b - a)
      .slice(0, 6)
      .map(([name, value]) => ({
        name,
        value,
        pct: total > 0 ? (value / total) * 100 : 0,
      }));
  }, [filteredTransactions]);

  const currentMonthBudget = useMemo(() => {
    const now = new Date();
    const monthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
    const b = budgets[monthKey];
    if (!b || !b.categories) return null;

    const expectedIncome = parseFloat(b.expectedIncome) || 0;
    const items = Object.entries(b.categories)
      .map(([cat, cfg]) => {
        const val = parseFloat(cfg?.value) || 0;
        const limit = cfg?.isPercentage ? (expectedIncome * val) / 100 : val;
        const actual = transactions
          .filter(
            (t) =>
              (t.type || "").toLowerCase() === "expense" &&
              getYearMonthKey(t.date) === monthKey &&
              ((t.category && t.category.trim()) || "Uncategorized") === cat
          )
          .reduce((sum, t) => sum + (parseFloat(t.amount) || 0), 0);

        return {
          category: cat,
          limit,
          actual,
          ratio: limit > 0 ? (actual / limit) * 100 : actual > 0 ? 100 : 0,
        };
      })
      .filter((item) => item.limit > 0 || item.actual > 0)
      .sort((a, b2) => b2.ratio - a.ratio)
      .slice(0, 5);

    return { monthKey, items };
  }, [budgets, transactions]);

  const recentTransactions = useMemo(() => {
    return [...transactions]
      .sort((a, b) => (parseLocalDate(b.date)?.getTime() || 0) - (parseLocalDate(a.date)?.getTime() || 0))
      .slice(0, 6);
  }, [transactions]);

  const recurringItems = useMemo(() => {
    return transactions
      .filter((t) => t.isRecurring)
      .sort((a, b) => (parseFloat(b.amount) || 0) - (parseFloat(a.amount) || 0))
      .slice(0, 5);
  }, [transactions]);

  const rangeLabels = [
    { id: "this_month", label: "This Month" },
    { id: "last_3_months", label: "3 Months" },
    { id: "ytd", label: "YTD" },
    { id: "all_time", label: "All Time" },
  ];

  return (
    <div>
      {/* Header + Time Range Selector */}
      <div className="d-flex flex-wrap align-items-center justify-content-between gap-3 mb-4">
        <div>
          <div className="ed-section-label mb-1">Overview</div>
          <h1 style={{ fontSize: "24px", fontWeight: 700, margin: 0 }}>Financial Snapshot</h1>
        </div>

        <div className="ed-segmented">
          {rangeLabels.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`ed-segmented-btn ${range === item.id ? "active" : ""}`}
              onClick={() => setRange(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {/* KPI Row */}
      <div className="row g-3 mb-4">
        {[
          {
            label: "Net Worth",
            value: `$${netWorth.toFixed(2)}`,
            sub: `${accounts.filter((a) => !a.archived).length} active accounts`,
            onClick: () => navigate("/accounts"),
          },
          {
            label: "Income",
            value: `$${kpis.income.toFixed(2)}`,
            color: "var(--positive)",
            sub: rangeLabels.find((r) => r.id === range)?.label,
            onClick: () => navigate("/transactions"),
          },
          {
            label: "Spending",
            value: `$${kpis.spending.toFixed(2)}`,
            color: "var(--negative)",
            sub: rangeLabels.find((r) => r.id === range)?.label,
            onClick: () => navigate("/transactions"),
          },
          {
            label: "Savings Rate",
            value: `${kpis.savingsRate.toFixed(1)}%`,
            color: kpis.net >= 0 ? "var(--positive)" : "var(--negative)",
            sub: `Net ${kpis.net >= 0 ? "+" : "-"}$${Math.abs(kpis.net).toFixed(2)}`,
            onClick: () => navigate("/planning"),
          },
        ].map((kpi) => (
          <div key={kpi.label} className="col-6 col-lg-3">
            <div
              className="ed-card ed-card-hover p-3 h-100"
              onClick={kpi.onClick}
              style={{ cursor: "pointer" }}
            >
              <div className="ed-section-label mb-2">{kpi.label}</div>
              <div
                className="tabular-nums"
                style={{
                  fontSize: "24px",
                  fontWeight: 700,
                  letterSpacing: "-0.02em",
                  color: kpi.color || "var(--text-primary)",
                }}
              >
                {kpi.value}
              </div>
              <div style={{ fontSize: "12px", color: "var(--text-muted)", marginTop: "4px" }}>
                {kpi.sub}
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Cash Flow + Category Breakdown */}
      <div className="row g-3 mb-4">
        <div className="col-lg-7">
          <div className="ed-card p-3 p-md-4 h-100">
            <div className="d-flex justify-content-between align-items-center mb-3">
              <div>
                <div className="ed-section-label">Cash Flow</div>
                <h2 style={{ fontSize: "15px", fontWeight: 600, margin: "2px 0 0" }}>
                  Income vs. Spending
                </h2>
              </div>
            </div>

            {loading ? (
              <div className="py-5 text-center" style={{ color: "var(--text-muted)", fontSize: "13px" }}>
                Loading chart...
              </div>
            ) : cashFlowSeries.length > 0 ? (
              <ResponsiveContainer width="100%" height={240}>
                <BarChart data={cashFlowSeries} barGap={4}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" vertical={false} />
                  <XAxis dataKey="label" stroke="var(--text-muted)" fontSize={12} tickLine={false} axisLine={false} />
                  <YAxis stroke="var(--text-muted)" fontSize={12} tickLine={false} axisLine={false} />
                  <Tooltip content={<CashflowTooltip />} />
                  <Bar dataKey="income" name="Income" fill="#10b981" radius={[4, 4, 0, 0]} maxBarSize={28} />
                  <Bar dataKey="spending" name="Spending" fill="#f87171" radius={[4, 4, 0, 0]} maxBarSize={28} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="py-5 text-center" style={{ color: "var(--text-muted)", fontSize: "13.5px" }}>
                No income or expense data in this range.
              </div>
            )}
          </div>
        </div>

        <div className="col-lg-5">
          <div className="ed-card p-3 p-md-4 h-100">
            <div className="d-flex justify-content-between align-items-center mb-3">
              <div>
                <div className="ed-section-label">Breakdown</div>
                <h2 style={{ fontSize: "15px", fontWeight: 600, margin: "2px 0 0" }}>
                  Top Spending Categories
                </h2>
              </div>
              <Link to="/transactions" className="ed-btn ed-btn-ghost ed-btn-sm">
                View all
              </Link>
            </div>

            {topCategories.length > 0 ? (
              <div className="d-flex flex-column gap-3">
                {topCategories.map((cat) => (
                  <div key={cat.name}>
                    <div className="d-flex justify-content-between align-items-center mb-1" style={{ fontSize: "13px" }}>
                      <span style={{ fontWeight: 500 }}>{cat.name}</span>
                      <span className="tabular-nums" style={{ color: "var(--text-secondary)" }}>
                        ${cat.value.toFixed(2)}{" "}
                        <span style={{ color: "var(--text-muted)" }}>({cat.pct.toFixed(0)}%)</span>
                      </span>
                    </div>
                    <div className="ed-progress-track">
                      <div
                        className="ed-progress-fill"
                        style={{
                          width: `${Math.min(100, cat.pct)}%`,
                          backgroundColor: "var(--accent)",
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="py-5 text-center" style={{ color: "var(--text-muted)", fontSize: "13.5px" }}>
                No expenses recorded for this period.
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Budgets + Recent Transactions + Recurring Bills */}
      <div className="row g-3 mb-4">
        <div className="col-lg-4">
          <div className="ed-card p-3 p-md-4 h-100">
            <div className="d-flex justify-content-between align-items-center mb-3">
              <div>
                <div className="ed-section-label">This Month</div>
                <h2 style={{ fontSize: "15px", fontWeight: 600, margin: "2px 0 0" }}>
                  Budget Progress
                </h2>
              </div>
              <Link to="/planning" className="ed-btn ed-btn-ghost ed-btn-sm">
                Manage
              </Link>
            </div>

            {currentMonthBudget && currentMonthBudget.items.length > 0 ? (
              <div className="d-flex flex-column gap-3">
                {currentMonthBudget.items.map((item) => {
                  const over = item.limit > 0 && item.actual > item.limit;
                  const near = !over && item.ratio >= 85;
                  const barColor = over
                    ? "var(--negative)"
                    : near
                    ? "var(--warning)"
                    : "var(--accent)";

                  return (
                    <div key={item.category}>
                      <div className="d-flex justify-content-between mb-1" style={{ fontSize: "13px" }}>
                        <span style={{ fontWeight: 500 }}>{item.category}</span>
                        <span className="tabular-nums" style={{ color: over ? "var(--negative)" : "var(--text-secondary)" }}>
                          ${item.actual.toFixed(0)} / ${item.limit.toFixed(0)}
                        </span>
                      </div>
                      <div className="ed-progress-track">
                        <div
                          className="ed-progress-fill"
                          style={{
                            width: `${Math.min(100, item.ratio)}%`,
                            backgroundColor: barColor,
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="py-4 text-center">
                <p style={{ fontSize: "13px", color: "var(--text-muted)", marginBottom: "12px" }}>
                  No monthly budget limits set yet.
                </p>
                <Link to="/planning" className="ed-btn ed-btn-sm">
                  Set monthly budget
                </Link>
              </div>
            )}
          </div>
        </div>

        <div className="col-lg-5">
          <div className="ed-card p-3 p-md-4 h-100">
            <div className="d-flex justify-content-between align-items-center mb-3">
              <div>
                <div className="ed-section-label">Activity</div>
                <h2 style={{ fontSize: "15px", fontWeight: 600, margin: "2px 0 0" }}>
                  Recent Transactions
                </h2>
              </div>
              <div className="d-flex gap-1">
                <button
                  type="button"
                  className="ed-btn ed-btn-ghost ed-btn-sm"
                  onClick={() => openAddDrawer()}
                >
                  <Plus size={13} />
                  New
                </button>
                <Link to="/transactions" className="ed-btn ed-btn-ghost ed-btn-sm">
                  All
                </Link>
              </div>
            </div>

            {recentTransactions.length > 0 ? (
              <div>
                {recentTransactions.map((t) => {
                  const type = (t.type || "").toLowerCase();
                  const amtColor =
                    type === "expense"
                      ? "var(--negative)"
                      : type === "income"
                      ? "var(--positive)"
                      : "var(--info)";
                  const prefix = type === "expense" ? "-" : type === "income" ? "+" : "";

                  return (
                    <div
                      key={t.id}
                      onClick={() => openEditDrawer(t)}
                      className="d-flex justify-content-between align-items-center py-2 px-1 rounded"
                      style={{
                        borderBottom: "1px solid var(--border-subtle)",
                        cursor: "pointer",
                        fontSize: "13px",
                      }}
                    >
                      <div style={{ minWidth: 0 }}>
                        <div
                          style={{
                            fontWeight: 500,
                            whiteSpace: "nowrap",
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                          }}
                        >
                          {t.title || "Untitled"}
                        </div>
                        <div style={{ fontSize: "11.5px", color: "var(--text-muted)" }}>
                          {formatLocalDate(t.date)} · {t.category || "Uncategorized"} · {t.account}
                        </div>
                      </div>
                      <div className="tabular-nums ms-2" style={{ fontWeight: 600, color: amtColor, whiteSpace: "nowrap" }}>
                        {prefix}${Number(t.amount || 0).toFixed(2)}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="py-4 text-center">
                <p style={{ fontSize: "13px", color: "var(--text-muted)", marginBottom: "12px" }}>
                  No transactions yet.
                </p>
                <button type="button" className="ed-btn ed-btn-primary ed-btn-sm" onClick={() => openAddDrawer()}>
                  Add first transaction
                </button>
              </div>
            )}
          </div>
        </div>

        <div className="col-lg-3">
          <div className="ed-card p-3 p-md-4 h-100">
            <div className="d-flex justify-content-between align-items-center mb-3">
              <div>
                <div className="ed-section-label">Cadence</div>
                <h2 style={{ fontSize: "15px", fontWeight: 600, margin: "2px 0 0" }}>
                  Recurring
                </h2>
              </div>
              <Repeat size={15} style={{ color: "var(--text-muted)" }} />
            </div>

            {recurringItems.length > 0 ? (
              <div className="d-flex flex-column gap-2">
                {recurringItems.map((t) => (
                  <div
                    key={t.id}
                    onClick={() => openEditDrawer(t)}
                    className="p-2 rounded d-flex justify-content-between align-items-center"
                    style={{
                      backgroundColor: "var(--bg-elevated)",
                      cursor: "pointer",
                      fontSize: "12.5px",
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 500, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                        {t.title}
                      </div>
                      <div style={{ fontSize: "11px", color: "var(--text-muted)" }}>
                        {(t.recurringFrequency || "MONTHLY").toLowerCase()}
                      </div>
                    </div>
                    <span className="tabular-nums ms-2" style={{ fontWeight: 600 }}>
                      ${Number(t.amount || 0).toFixed(2)}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <p style={{ fontSize: "13px", color: "var(--text-muted)", margin: 0 }}>
                Mark bills or paychecks as recurring when adding a transaction to track them here.
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Dismissible Personalized Deals Strip */}
      {!dealsDismissed && deals.length > 0 && (
        <div className="ed-card p-3">
          <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
            <div className="d-flex align-items-center gap-2">
              <Tag size={14} style={{ color: "var(--accent)" }} />
              <span className="ed-section-label">Recommended Deals &amp; Offers</span>
              <span style={{ fontSize: "12px", color: "var(--text-muted)" }}>
                Matched to your spending &amp; goals
              </span>
            </div>
            <div className="d-flex align-items-center gap-2">
              <Link to="/recommendations" className="ed-btn ed-btn-ghost ed-btn-sm">
                Browse all offers
                <ArrowRight size={13} />
              </Link>
              <button
                type="button"
                className="ed-btn ed-btn-ghost ed-btn-sm"
                onClick={() => {
                  sessionStorage.setItem("deals_strip_dismissed", "1");
                  setDealsDismissed(true);
                }}
                aria-label="Dismiss offers"
              >
                <X size={14} />
              </button>
            </div>
          </div>

          <div className="row g-2">
            {deals.slice(0, 2).map((deal) => (
              <div key={deal.id} className="col-md-6">
                <a
                  href={deal.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="d-flex justify-content-between align-items-center p-3 rounded text-decoration-none"
                  style={{
                    backgroundColor: "var(--bg-elevated)",
                    border: "1px solid var(--border-subtle)",
                    color: "var(--text-primary)",
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div className="d-flex align-items-center gap-2 mb-1">
                      <span style={{ fontWeight: 600, fontSize: "13.5px" }}>{deal.name}</span>
                      {deal.badge && <span className="ed-badge">{deal.badge}</span>}
                    </div>
                    <div style={{ fontSize: "12px", color: "var(--text-muted)" }}>
                      {deal.reason || deal.description}
                    </div>
                  </div>
                  <div className="d-flex align-items-center gap-2 ms-3" style={{ whiteSpace: "nowrap" }}>
                    <span className="tabular-nums" style={{ fontWeight: 600, fontSize: "13px" }}>
                      {Number(deal.price || 0) === 0 ? "Free" : `$${Number(deal.price).toFixed(2)}`}
                    </span>
                    <ExternalLink size={14} style={{ color: "var(--text-muted)" }} />
                  </div>
                </a>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
