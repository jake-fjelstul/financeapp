import React, { useState, useEffect, useMemo } from "react";
import { Search, Plus, Pencil, Trash2, Repeat, ArrowUpDown, RotateCcw } from "lucide-react";
import { getAllTransactions, deleteTransaction } from "../api/transactions";
import { getAccounts } from "../api/accounts";
import { useTransactionDrawer } from "../context/TransactionDrawerContext";
import { useRowSelection } from "../hooks/useRowSelection";
import BulkActionBar from "../components/BulkActionBar";
import { parseLocalDate, formatLocalDate } from "../utils/dateUtils";

export default function Transactions() {
  const { openAddDrawer, openEditDrawer, dataVersion, notifyDataChanged } = useTransactionDrawer();
  const { selectedIds, selectedSet, toggleRow, toggleAll, clearSelection } = useRowSelection();

  const [transactions, setTransactions] = useState([]);
  const [accounts, setAccounts] = useState([]);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState("all");
  const [accountFilter, setAccountFilter] = useState("all");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [recurringOnly, setRecurringOnly] = useState(false);

  const [sortCol, setSortCol] = useState("date");
  const [sortDir, setSortDir] = useState("desc");

  useEffect(() => {
    let cancelled = false;
    setLoading(true);

    Promise.all([getAllTransactions(), getAccounts()])
      .then(([txRes, accRes]) => {
        if (cancelled) return;
        setTransactions(txRes.data || []);
        setAccounts(accRes.data || []);
      })
      .catch((err) => console.error("Failed to fetch transactions:", err))
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [dataVersion]);

  const categories = useMemo(() => {
    const set = new Set();
    transactions.forEach((t) => {
      if (t.category && t.category.trim()) set.add(t.category.trim());
    });
    return Array.from(set).sort();
  }, [transactions]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const fromDate = dateFrom ? parseLocalDate(dateFrom) : null;
    const toDate = dateTo ? parseLocalDate(dateTo) : null;

    return transactions
      .filter((t) => {
        const type = (t.type || "").toLowerCase();
        if (typeFilter !== "all" && type !== typeFilter) return false;

        if (accountFilter !== "all") {
          const matchesSrc = t.account && t.account.toLowerCase() === accountFilter.toLowerCase();
          const matchesDst = t.toAccount && t.toAccount.toLowerCase() === accountFilter.toLowerCase();
          if (!matchesSrc && !matchesDst) return false;
        }

        if (categoryFilter !== "all") {
          const cat = (t.category && t.category.trim()) || "Uncategorized";
          if (cat !== categoryFilter) return false;
        }

        if (recurringOnly && !t.isRecurring) return false;

        const d = parseLocalDate(t.date);
        if (fromDate && (!d || d < fromDate)) return false;
        if (toDate && (!d || d > toDate)) return false;

        if (q) {
          const hay = [t.title, t.category, t.account, t.toAccount, t.notes]
            .filter(Boolean)
            .join(" ")
            .toLowerCase();
          if (!hay.includes(q)) return false;
        }

        return true;
      })
      .sort((a, b) => {
        let cmp = 0;
        if (sortCol === "date") {
          const da = parseLocalDate(a.date)?.getTime() || 0;
          const db = parseLocalDate(b.date)?.getTime() || 0;
          cmp = da - db;
        } else if (sortCol === "amount") {
          cmp = (parseFloat(a.amount) || 0) - (parseFloat(b.amount) || 0);
        } else if (sortCol === "title") {
          cmp = (a.title || "").localeCompare(b.title || "");
        } else if (sortCol === "category") {
          cmp = (a.category || "").localeCompare(b.category || "");
        } else if (sortCol === "account") {
          cmp = (a.account || "").localeCompare(b.account || "");
        }
        return sortDir === "asc" ? cmp : -cmp;
      });
  }, [transactions, search, typeFilter, accountFilter, categoryFilter, dateFrom, dateTo, recurringOnly, sortCol, sortDir]);

  const orderedIds = useMemo(() => filtered.map((t) => t.id), [filtered]);
  const allFilteredSelected = orderedIds.length > 0 && orderedIds.every((id) => selectedSet.has(id));
  const selectedTransactions = useMemo(
    () => filtered.filter((t) => selectedSet.has(t.id)),
    [filtered, selectedSet]
  );

  const summary = useMemo(() => {
    let inflow = 0;
    let outflow = 0;
    filtered.forEach((t) => {
      const amt = parseFloat(t.amount) || 0;
      const type = (t.type || "").toLowerCase();
      if (type === "income") inflow += amt;
      else if (type === "expense") outflow += amt;
    });
    return {
      count: filtered.length,
      inflow,
      outflow,
      net: inflow - outflow,
    };
  }, [filtered]);

  const toggleSort = (col) => {
    if (sortCol === col) {
      setSortDir((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortCol(col);
      setSortDir(col === "date" || col === "amount" ? "desc" : "asc");
    }
  };

  const resetFilters = () => {
    setSearch("");
    setTypeFilter("all");
    setAccountFilter("all");
    setCategoryFilter("all");
    setDateFrom("");
    setDateTo("");
    setRecurringOnly(false);
  };

  const handleDelete = async (e, id) => {
    e.stopPropagation();
    if (!window.confirm("Delete this transaction?")) return;
    try {
      await deleteTransaction(id);
      clearSelection();
      notifyDataChanged();
    } catch (err) {
      alert(err.response?.data?.error || "Failed to delete transaction.");
    }
  };

  const hasActiveFilters =
    search || typeFilter !== "all" || accountFilter !== "all" || categoryFilter !== "all" || dateFrom || dateTo || recurringOnly;

  return (
    <div>
      {/* Header */}
      <div className="d-flex flex-wrap align-items-center justify-content-between gap-3 mb-4">
        <div>
          <div className="ed-section-label mb-1">Ledger</div>
          <h1 style={{ fontSize: "24px", fontWeight: 700, margin: 0 }}>Transactions</h1>
        </div>
        <button type="button" className="ed-btn ed-btn-primary" onClick={() => openAddDrawer()}>
          <Plus size={15} />
          Add Transaction
        </button>
      </div>

      {/* Filters Card */}
      <div className="ed-card p-3 mb-3">
        <div className="row g-2 align-items-end">
          <div className="col-md-4">
            <label className="ed-label" htmlFor="tx-search">
              Search
            </label>
            <div style={{ position: "relative" }}>
              <Search
                size={14}
                style={{
                  position: "absolute",
                  left: 11,
                  top: "50%",
                  transform: "translateY(-50%)",
                  color: "var(--text-muted)",
                }}
              />
              <input
                id="tx-search"
                type="text"
                className="ed-input"
                style={{ paddingLeft: 32 }}
                placeholder="Description, category, notes..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
          </div>

          <div className="col-6 col-md-2">
            <label className="ed-label" htmlFor="tx-type">
              Type
            </label>
            <select
              id="tx-type"
              className="ed-select"
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
            >
              <option value="all">All types</option>
              <option value="expense">Expense</option>
              <option value="income">Income</option>
              <option value="transfer">Transfer</option>
            </select>
          </div>

          <div className="col-6 col-md-2">
            <label className="ed-label" htmlFor="tx-account">
              Account
            </label>
            <select
              id="tx-account"
              className="ed-select"
              value={accountFilter}
              onChange={(e) => setAccountFilter(e.target.value)}
            >
              <option value="all">All accounts</option>
              {accounts.map((acc) => (
                <option key={acc.id} value={acc.name}>
                  {acc.name}
                </option>
              ))}
            </select>
          </div>

          <div className="col-6 col-md-2">
            <label className="ed-label" htmlFor="tx-category">
              Category
            </label>
            <select
              id="tx-category"
              className="ed-select"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
            >
              <option value="all">All categories</option>
              {categories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          <div className="col-6 col-md-2 d-flex gap-2">
            <button
              type="button"
              className={`ed-btn w-100 ${recurringOnly ? "ed-btn-primary" : ""}`}
              onClick={() => setRecurringOnly((v) => !v)}
              title="Show recurring only"
            >
              <Repeat size={14} />
              Recurring
            </button>
          </div>

          <div className="col-6 col-md-2">
            <label className="ed-label" htmlFor="tx-from">
              From
            </label>
            <input
              id="tx-from"
              type="date"
              className="ed-input tabular-nums"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
            />
          </div>

          <div className="col-6 col-md-2">
            <label className="ed-label" htmlFor="tx-to">
              To
            </label>
            <input
              id="tx-to"
              type="date"
              className="ed-input tabular-nums"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
            />
          </div>

          {hasActiveFilters && (
            <div className="col-auto">
              <button type="button" className="ed-btn ed-btn-ghost" onClick={resetFilters}>
                <RotateCcw size={14} />
                Reset
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Summary Bar */}
      <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-3" style={{ fontSize: "13px" }}>
        <div className="d-flex flex-wrap gap-2">
          <span className="ed-badge tabular-nums">{summary.count} entries</span>
          <span className="ed-badge ed-badge-positive tabular-nums">
            Inflow: +${summary.inflow.toFixed(2)}
          </span>
          <span className="ed-badge ed-badge-negative tabular-nums">
            Outflow: -${summary.outflow.toFixed(2)}
          </span>
          <span className="ed-badge tabular-nums">
            Net: {summary.net >= 0 ? "+" : "-"}${Math.abs(summary.net).toFixed(2)}
          </span>
        </div>
        <span style={{ fontSize: "12px", color: "var(--text-muted)" }}>
          Tip: Shift-click checkboxes to select a range
        </span>
      </div>

      {/* Sticky Bulk Action Bar */}
      <BulkActionBar
        selectedIds={selectedIds}
        selectedTransactions={selectedTransactions}
        accounts={accounts.filter((a) => !a.archived)}
        categories={categories}
        onClear={clearSelection}
        onCompleted={notifyDataChanged}
      />

      {/* Table */}
      <div className="ed-card">
        <div className="ed-table-wrap">
          <table className="ed-table">
            <thead>
              <tr>
                <th style={{ width: 38 }}>
                  <input
                    type="checkbox"
                    checked={allFilteredSelected}
                    onChange={() => toggleAll(orderedIds)}
                    aria-label="Select all filtered transactions"
                    style={{ width: 15, height: 15, accentColor: "var(--accent)", cursor: "pointer" }}
                  />
                </th>
                {[
                  { id: "date", label: "Date" },
                  { id: "title", label: "Description" },
                  { id: "category", label: "Category" },
                  { id: "account", label: "Account" },
                  { id: "amount", label: "Amount", alignRight: true },
                ].map((col) => (
                  <th
                    key={col.id}
                    style={{
                      textAlign: col.alignRight ? "right" : "left",
                      cursor: "pointer",
                      userSelect: "none",
                    }}
                    onClick={() => toggleSort(col.id)}
                  >
                    <span className="d-inline-flex align-items-center gap-1">
                      {col.label}
                      <ArrowUpDown
                        size={11}
                        style={{
                          opacity: sortCol === col.id ? 1 : 0.35,
                          color: sortCol === col.id ? "var(--accent)" : "inherit",
                        }}
                      />
                    </span>
                  </th>
                ))}
                <th style={{ width: 96, textAlign: "right" }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={7} className="text-center py-4" style={{ color: "var(--text-muted)" }}>
                    Loading transactions...
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="text-center py-5" style={{ color: "var(--text-muted)" }}>
                    {transactions.length === 0
                      ? "No transactions recorded yet. Click Add Transaction to log your first entry."
                      : "No transactions match your current filters."}
                  </td>
                </tr>
              ) : (
                filtered.map((t, index) => {
                  const type = (t.type || "").toLowerCase();
                  const amt = parseFloat(t.amount) || 0;
                  const amtColor =
                    type === "expense"
                      ? "var(--negative)"
                      : type === "income"
                      ? "var(--positive)"
                      : "var(--info)";
                  const prefix = type === "expense" ? "-" : type === "income" ? "+" : "";
                  const isChecked = selectedSet.has(t.id);

                  return (
                    <tr
                      key={t.id}
                      onClick={() => openEditDrawer(t)}
                      style={{
                        cursor: "pointer",
                        backgroundColor: isChecked ? "var(--accent-soft)" : undefined,
                      }}
                    >
                      <td onClick={(e) => e.stopPropagation()}>
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={(e) => toggleRow(t.id, index, orderedIds, e.nativeEvent.shiftKey)}
                          aria-label={`Select ${t.title}`}
                          style={{ width: 15, height: 15, accentColor: "var(--accent)", cursor: "pointer" }}
                        />
                      </td>
                      <td className="tabular-nums" style={{ whiteSpace: "nowrap", color: "var(--text-secondary)" }}>
                        {formatLocalDate(t.date)}
                      </td>
                      <td>
                        <div className="d-flex align-items-center gap-2">
                          <span style={{ fontWeight: 500 }}>{t.title || "Untitled"}</span>
                          {t.isRecurring && (
                            <span className="ed-badge ed-badge-info" title={`Recurring ${t.recurringFrequency || "MONTHLY"}`}>
                              <Repeat size={10} />
                              {(t.recurringFrequency || "MONTHLY").toLowerCase()}
                            </span>
                          )}
                        </div>
                        {t.notes && (
                          <div style={{ fontSize: "12px", color: "var(--text-muted)" }}>{t.notes}</div>
                        )}
                      </td>
                      <td>
                        <span className="ed-badge">{t.category || "Uncategorized"}</span>
                      </td>
                      <td style={{ color: "var(--text-secondary)" }}>
                        {type === "transfer" && t.toAccount
                          ? `${t.account} → ${t.toAccount}`
                          : t.account}
                      </td>
                      <td className="tabular-nums" style={{ textAlign: "right", fontWeight: 600, color: amtColor }}>
                        {prefix}${amt.toFixed(2)}
                      </td>
                      <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                        <button
                          type="button"
                          className="ed-btn ed-btn-ghost ed-btn-sm me-1"
                          onClick={(e) => {
                            e.stopPropagation();
                            openEditDrawer(t);
                          }}
                          title="Edit"
                          aria-label="Edit transaction"
                        >
                          <Pencil size={13} />
                        </button>
                        <button
                          type="button"
                          className="ed-btn ed-btn-ghost ed-btn-sm"
                          style={{ color: "var(--negative)" }}
                          onClick={(e) => handleDelete(e, t.id)}
                          title="Delete"
                          aria-label="Delete transaction"
                        >
                          <Trash2 size={13} />
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
