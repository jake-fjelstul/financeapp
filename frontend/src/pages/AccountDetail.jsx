import React, { useState, useEffect, useMemo } from "react";
import { useParams, Link } from "react-router-dom";
import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer } from "recharts";
import { ArrowLeft, Plus, Pencil, Trash2, ArrowUpDown, Repeat } from "lucide-react";
import { getAllTransactions, deleteTransaction } from "../api/transactions";
import { getAccounts } from "../api/accounts";
import { useTransactionDrawer } from "../context/TransactionDrawerContext";
import { useRowSelection } from "../hooks/useRowSelection";
import BulkActionBar from "../components/BulkActionBar";
import { parseLocalDate } from "../utils/dateUtils";

export default function AccountDetail() {
  const { accountName } = useParams();
  const decodedName = decodeURIComponent(accountName);
  const { openAddDrawer, openEditDrawer, dataVersion, notifyDataChanged } = useTransactionDrawer();
  const { selectedIds, selectedSet, toggleRow, toggleAll, clearSelection } = useRowSelection();

  const [accountTransactions, setAccountTransactions] = useState([]);
  const [allAccounts, setAllAccounts] = useState([]);
  const [accountMeta, setAccountMeta] = useState(null);
  const [activeTab, setActiveTab] = useState(null);
  const [selectedYear, setSelectedYear] = useState("All");
  const [sortColumn, setSortColumn] = useState("date");
  const [sortDirection, setSortDirection] = useState("desc");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);

    Promise.all([getAllTransactions(), getAccounts()])
      .then(([txRes, accRes]) => {
        if (cancelled) return;
        const targetLower = decodedName.trim().toLowerCase();
        const accountsList = accRes.data || [];
        setAllAccounts(accountsList);
        const foundAcc = accountsList.find(
          (a) => a.name && a.name.trim().toLowerCase() === targetLower
        );
        setAccountMeta(foundAcc || null);

        const filtered = (txRes.data || []).filter((t) => {
          const srcMatch = t.account && t.account.trim().toLowerCase() === targetLower;
          const dstMatch =
            (t.type || "").toLowerCase() === "transfer" &&
            t.toAccount &&
            t.toAccount.trim().toLowerCase() === targetLower;
          return srcMatch || dstMatch;
        });
        setAccountTransactions(filtered);
      })
      .catch((err) => console.error("Failed to fetch account transactions:", err))
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [decodedName, dataVersion]);

  const categories = useMemo(() => {
    const set = new Set();
    accountTransactions.forEach((t) => {
      if (t.category && t.category.trim()) set.add(t.category.trim());
    });
    return Array.from(set).sort();
  }, [accountTransactions]);

  const { groupedTransactions, balance, allYears } = useMemo(() => {
    const targetLower = decodedName.trim().toLowerCase();
    const grouped = {};
    const yearSet = new Set();
    let total = accountMeta ? parseFloat(accountMeta.startingBalance) || 0 : 0;

    accountTransactions.forEach((t) => {
      const dateObj = parseLocalDate(t.date);
      if (!dateObj) return;

      const year = dateObj.getFullYear();
      const month = dateObj.toLocaleString("default", { month: "long" });
      yearSet.add(year);

      const key = `${month} ${year}`;
      if (!grouped[key]) {
        grouped[key] = {
          spent: 0,
          saved: 0,
          sortDate: new Date(year, dateObj.getMonth(), 1).getTime(),
          transactions: [],
        };
      }

      const amount = parseFloat(t.amount) || 0;
      const type = (t.type || "").toLowerCase();
      const isIncomingTransfer =
        type === "transfer" &&
        t.toAccount &&
        t.toAccount.trim().toLowerCase() === targetLower;

      let signedDelta = 0;
      if (type === "income") {
        signedDelta = amount;
        grouped[key].saved += amount;
      } else if (type === "expense") {
        signedDelta = -amount;
        grouped[key].spent += amount;
      } else if (type === "transfer") {
        if (isIncomingTransfer) {
          signedDelta = amount;
        } else if (t.toAccount) {
          signedDelta = -amount;
        }
      }

      total += signedDelta;

      grouped[key].transactions.push({
        raw: t,
        id: t.id,
        rawTimestamp: dateObj.getTime(),
        date: dateObj.toLocaleDateString(),
        description: t.title || "Untitled",
        category: t.category || "Uncategorized",
        amount,
        signedDelta,
        type,
        isIncomingTransfer,
      });
    });

    const sortedGrouped = Object.fromEntries(
      Object.entries(grouped).sort(([, a], [, b]) => b.sortDate - a.sortDate)
    );

    return {
      groupedTransactions: sortedGrouped,
      balance: accountMeta ? parseFloat(accountMeta.balance ?? total) : total,
      allYears: ["All", ...Array.from(yearSet).sort((a, b) => b - a)],
    };
  }, [accountTransactions, accountMeta, decodedName]);

  const visibleEntries = useMemo(() => {
    return Object.entries(groupedTransactions).filter(
      ([monthYear]) => selectedYear === "All" || monthYear.endsWith(String(selectedYear))
    );
  }, [groupedTransactions, selectedYear]);

  useEffect(() => {
    if (visibleEntries.length === 0) {
      setActiveTab(null);
      return;
    }
    const stillVisible = visibleEntries.some(([key]) => key === activeTab);
    if (!stillVisible) {
      setActiveTab(visibleEntries[0][0]);
      clearSelection();
    }
  }, [visibleEntries, activeTab, clearSelection]);

  const handleSort = (column) => {
    if (sortColumn === column) {
      setSortDirection((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortColumn(column);
      setSortDirection(column === "date" || column === "amount" ? "desc" : "asc");
    }
  };

  const sortTransactions = (transactions) => {
    if (!sortColumn) return transactions;

    return [...transactions].sort((a, b) => {
      let aValue, bValue;
      switch (sortColumn) {
        case "date":
          aValue = a.rawTimestamp;
          bValue = b.rawTimestamp;
          break;
        case "description":
          aValue = a.description.toLowerCase();
          bValue = b.description.toLowerCase();
          break;
        case "category":
          aValue = a.category.toLowerCase();
          bValue = b.category.toLowerCase();
          break;
        case "amount":
          aValue = a.amount;
          bValue = b.amount;
          break;
        default:
          return 0;
      }
      if (aValue < bValue) return sortDirection === "asc" ? -1 : 1;
      if (aValue > bValue) return sortDirection === "asc" ? 1 : -1;
      return 0;
    });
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

  const activeData = activeTab ? groupedTransactions[activeTab] : null;
  const sortedMonthRows = useMemo(
    () => (activeData ? sortTransactions(activeData.transactions) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [activeData, sortColumn, sortDirection]
  );
  const orderedIds = useMemo(() => sortedMonthRows.map((r) => r.id), [sortedMonthRows]);
  const allMonthSelected = orderedIds.length > 0 && orderedIds.every((id) => selectedSet.has(id));
  const selectedRawTransactions = useMemo(
    () => sortedMonthRows.filter((r) => selectedSet.has(r.id)).map((r) => r.raw),
    [sortedMonthRows, selectedSet]
  );

  const pieColors = ["#f87171", "#10b981"];

  return (
    <div>
      <div className="mb-3">
        <Link
          to="/accounts"
          className="d-inline-flex align-items-center gap-1 text-decoration-none"
          style={{ fontSize: "13px", color: "var(--text-secondary)" }}
        >
          <ArrowLeft size={14} />
          Back to Accounts
        </Link>
      </div>

      <div className="d-flex flex-wrap justify-content-between align-items-center gap-3 mb-4">
        <div>
          <div className="d-flex align-items-center gap-2 mb-1">
            <span className="ed-section-label">Account Ledger</span>
            {accountMeta?.type && <span className="ed-badge">{accountMeta.type}</span>}
          </div>
          <h1 style={{ fontSize: "24px", fontWeight: 700, margin: 0 }}>{decodedName}</h1>
        </div>

        <div className="d-flex align-items-center gap-3">
          <div className="text-end">
            <div className="ed-section-label">Current Balance</div>
            <div className="tabular-nums" style={{ fontSize: "22px", fontWeight: 700 }}>
              ${balance.toFixed(2)}
            </div>
          </div>
          <button
            type="button"
            className="ed-btn ed-btn-primary"
            onClick={() => openAddDrawer({ account: decodedName })}
          >
            <Plus size={15} />
            Add Entry
          </button>
        </div>
      </div>

      {loading ? (
        <div className="ed-card p-5 text-center" style={{ color: "var(--text-muted)" }}>
          Loading account ledger...
        </div>
      ) : Object.keys(groupedTransactions).length === 0 ? (
        <div className="ed-card p-5 text-center">
          <p style={{ color: "var(--text-muted)", marginBottom: "14px" }}>
            No transactions found for <strong>{decodedName}</strong>.
          </p>
          <button
            type="button"
            className="ed-btn ed-btn-primary"
            onClick={() => openAddDrawer({ account: decodedName })}
          >
            <Plus size={15} />
            Log transaction
          </button>
        </div>
      ) : (
        <>
          <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-3">
            <div className="ed-segmented" style={{ overflowX: "auto", maxWidth: "100%" }}>
              {visibleEntries.map(([month]) => (
                <button
                  key={month}
                  type="button"
                  className={`ed-segmented-btn ${activeTab === month ? "active" : ""}`}
                  onClick={() => {
                    setActiveTab(month);
                    clearSelection();
                  }}
                >
                  {month}
                </button>
              ))}
            </div>

            <select
              className="ed-select"
              style={{ width: "auto", minWidth: 110 }}
              value={selectedYear}
              onChange={(e) => setSelectedYear(e.target.value)}
            >
              {allYears.map((year) => (
                <option key={year} value={year}>
                  {year}
                </option>
              ))}
            </select>
          </div>

          {activeData && (
            <>
              <div className="row g-3 mb-4">
                <div className="col-md-5">
                  <div className="ed-card p-3 p-md-4 h-100 d-flex flex-column justify-content-between">
                    <div>
                      <div className="ed-section-label mb-1">{activeTab}</div>
                      <h2 style={{ fontSize: "15px", fontWeight: 600, marginBottom: "16px" }}>
                        Monthly Summary
                      </h2>
                    </div>
                    <div className="d-flex flex-column gap-2">
                      <div className="d-flex justify-content-between py-2" style={{ borderBottom: "1px solid var(--border-subtle)" }}>
                        <span style={{ color: "var(--text-secondary)", fontSize: "13.5px" }}>Account Balance</span>
                        <span className="tabular-nums" style={{ fontWeight: 600 }}>${balance.toFixed(2)}</span>
                      </div>
                      <div className="d-flex justify-content-between py-2" style={{ borderBottom: "1px solid var(--border-subtle)" }}>
                        <span style={{ color: "var(--text-secondary)", fontSize: "13.5px" }}>Spent ({activeTab})</span>
                        <span className="tabular-nums" style={{ fontWeight: 600, color: "var(--negative)" }}>
                          -${activeData.spent.toFixed(2)}
                        </span>
                      </div>
                      <div className="d-flex justify-content-between py-2">
                        <span style={{ color: "var(--text-secondary)", fontSize: "13.5px" }}>Income ({activeTab})</span>
                        <span className="tabular-nums" style={{ fontWeight: 600, color: "var(--positive)" }}>
                          +${activeData.saved.toFixed(2)}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="col-md-7">
                  <div className="ed-card p-3 p-md-4 h-100">
                    <div className="ed-section-label mb-1">{activeTab}</div>
                    <h2 style={{ fontSize: "15px", fontWeight: 600, marginBottom: "8px" }}>
                      Inflow vs. Outflow
                    </h2>
                    {activeData.spent > 0 || activeData.saved > 0 ? (
                      <ResponsiveContainer width="100%" height={190}>
                        <PieChart>
                          <Pie
                            data={[
                              { name: "Spent", value: parseFloat(activeData.spent.toFixed(2)) },
                              { name: "Income", value: parseFloat(activeData.saved.toFixed(2)) },
                            ]}
                            dataKey="value"
                            nameKey="name"
                            cx="50%"
                            cy="50%"
                            innerRadius={48}
                            outerRadius={74}
                            paddingAngle={2}
                          >
                            {[activeData.spent, activeData.saved].map((_, i) => (
                              <Cell key={i} fill={pieColors[i]} />
                            ))}
                          </Pie>
                          <Tooltip
                            contentStyle={{
                              backgroundColor: "var(--bg-surface)",
                              border: "1px solid var(--border-strong)",
                              borderRadius: "8px",
                              color: "var(--text-primary)",
                              fontSize: "13px",
                            }}
                          />
                        </PieChart>
                      </ResponsiveContainer>
                    ) : (
                      <div className="py-5 text-center" style={{ color: "var(--text-muted)", fontSize: "13px" }}>
                        Only transfers recorded in {activeTab}.
                      </div>
                    )}
                  </div>
                </div>
              </div>

              <BulkActionBar
                selectedIds={selectedIds}
                selectedTransactions={selectedRawTransactions}
                accounts={allAccounts.filter((a) => !a.archived)}
                categories={categories}
                onClear={clearSelection}
                onCompleted={notifyDataChanged}
              />

              <div className="ed-card">
                <div className="p-3 d-flex justify-content-between align-items-center" style={{ borderBottom: "1px solid var(--border-subtle)" }}>
                  <h2 style={{ fontSize: "15px", fontWeight: 600, margin: 0 }}>{activeTab} Transactions</h2>
                  <span className="ed-badge tabular-nums">{activeData.transactions.length} entries</span>
                </div>

                <div className="ed-table-wrap">
                  <table className="ed-table">
                    <thead>
                      <tr>
                        <th style={{ width: 38 }}>
                          <input
                            type="checkbox"
                            checked={allMonthSelected}
                            onChange={() => toggleAll(orderedIds)}
                            aria-label="Select all transactions in month"
                            style={{ width: 15, height: 15, accentColor: "var(--accent)", cursor: "pointer" }}
                          />
                        </th>
                        {[
                          { key: "date", label: "Date" },
                          { key: "description", label: "Description" },
                          { key: "category", label: "Category" },
                          { key: "amount", label: "Amount", right: true },
                        ].map((col) => (
                          <th
                            key={col.key}
                            style={{ textAlign: col.right ? "right" : "left", cursor: "pointer" }}
                            onClick={() => handleSort(col.key)}
                          >
                            <span className="d-inline-flex align-items-center gap-1">
                              {col.label}
                              <ArrowUpDown
                                size={11}
                                style={{
                                  opacity: sortColumn === col.key ? 1 : 0.35,
                                  color: sortColumn === col.key ? "var(--accent)" : "inherit",
                                }}
                              />
                            </span>
                          </th>
                        ))}
                        <th style={{ width: 96, textAlign: "right" }}>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {sortedMonthRows.map((t, index) => {
                        const amountColor =
                          t.type === "expense"
                            ? "var(--negative)"
                            : t.type === "income"
                            ? "var(--positive)"
                            : t.isIncomingTransfer
                            ? "var(--positive)"
                            : "var(--info)";
                        const prefix =
                          t.type === "expense"
                            ? "-"
                            : t.type === "income" || t.isIncomingTransfer
                            ? "+"
                            : t.raw.toAccount
                            ? "-"
                            : "";
                        const isChecked = selectedSet.has(t.id);

                        return (
                          <tr
                            key={t.id}
                            onClick={() => openEditDrawer(t.raw)}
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
                                aria-label={`Select ${t.description}`}
                                style={{ width: 15, height: 15, accentColor: "var(--accent)", cursor: "pointer" }}
                              />
                            </td>
                            <td className="tabular-nums" style={{ color: "var(--text-secondary)" }}>{t.date}</td>
                            <td>
                              <div className="d-flex align-items-center gap-2">
                                <span style={{ fontWeight: 500 }}>{t.description}</span>
                                {t.raw.isRecurring && (
                                  <span className="ed-badge ed-badge-info">
                                    <Repeat size={10} />
                                    {(t.raw.recurringFrequency || "MONTHLY").toLowerCase()}
                                  </span>
                                )}
                              </div>
                              {t.type === "transfer" && t.raw.toAccount && (
                                <div style={{ fontSize: "11.5px", color: "var(--text-muted)" }}>
                                  {t.raw.account} → {t.raw.toAccount}
                                </div>
                              )}
                            </td>
                            <td>
                              <span className="ed-badge">{t.category}</span>
                            </td>
                            <td className="tabular-nums" style={{ textAlign: "right", fontWeight: 600, color: amountColor }}>
                              {prefix}${t.amount.toFixed(2)}
                            </td>
                            <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                              <button
                                type="button"
                                className="ed-btn ed-btn-ghost ed-btn-sm me-1"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  openEditDrawer(t.raw);
                                }}
                                aria-label="Edit transaction"
                              >
                                <Pencil size={13} />
                              </button>
                              <button
                                type="button"
                                className="ed-btn ed-btn-ghost ed-btn-sm"
                                style={{ color: "var(--negative)" }}
                                onClick={(e) => handleDelete(e, t.id)}
                                aria-label="Delete transaction"
                              >
                                <Trash2 size={13} />
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}
