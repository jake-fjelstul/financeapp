import React, { useState } from "react";
import { Trash2, Download, X, Repeat, Tag, Landmark, ArrowLeftRight } from "lucide-react";
import { bulkDeleteTransactions, bulkUpdateTransactions } from "../api/transactions";

export default function BulkActionBar({
  selectedIds,
  selectedTransactions,
  accounts = [],
  categories = [],
  onClear,
  onCompleted,
}) {
  const [busy, setBusy] = useState(false);
  const [categoryInput, setCategoryInput] = useState("");
  const [accountInput, setAccountInput] = useState("");
  const [typeInput, setTypeInput] = useState("");

  if (!selectedIds || selectedIds.length === 0) return null;

  const runBulkUpdate = async (updates) => {
    try {
      setBusy(true);
      await bulkUpdateTransactions(selectedIds, updates);
      onClear();
      onCompleted();
    } catch (err) {
      alert(err.response?.data?.error || "Bulk update failed.");
    } finally {
      setBusy(false);
    }
  };

  const handleBulkDelete = async () => {
    if (!window.confirm(`Delete ${selectedIds.length} selected transaction(s)? This cannot be undone.`)) {
      return;
    }
    try {
      setBusy(true);
      await bulkDeleteTransactions(selectedIds);
      onClear();
      onCompleted();
    } catch (err) {
      alert(err.response?.data?.error || "Bulk delete failed.");
    } finally {
      setBusy(false);
    }
  };

  const handleExportSelected = () => {
    const rows = selectedTransactions || [];
    if (rows.length === 0) return;

    const headers = ["Date", "Amount", "Title", "Category", "Type", "Account", "ToAccount", "Recurring", "Frequency", "Notes"];
    const csvRows = [
      headers.join(","),
      ...rows.map((row) => {
        const map = {
          Date: row.date ?? "",
          Amount: row.amount ?? "",
          Title: row.title ?? "",
          Category: row.category ?? "",
          Type: row.type ?? "",
          Account: row.account ?? "",
          ToAccount: row.toAccount ?? "",
          Recurring: row.isRecurring ? "true" : "false",
          Frequency: row.recurringFrequency ?? "",
          Notes: row.notes ?? "",
        };
        return headers
          .map((h) => {
            const str = String(map[h]);
            return str.includes(",") || str.includes('"') || str.includes("\n")
              ? `"${str.replace(/"/g, '""')}"`
              : str;
          })
          .join(",");
      }),
    ];

    const blob = new Blob([csvRows.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `selected_transactions_${new Date().toISOString().split("T")[0]}.csv`;
    a.click();
    window.URL.revokeObjectURL(url);
  };

  return (
    <div
      className="ed-card p-3 mb-3 d-flex flex-wrap align-items-center justify-content-between gap-2"
      style={{
        position: "sticky",
        top: 12,
        zIndex: 20,
        borderColor: "var(--accent)",
        boxShadow: "var(--shadow-lg)",
      }}
    >
      <div className="d-flex align-items-center gap-2">
        <span className="ed-badge ed-badge-positive tabular-nums" style={{ fontSize: "12.5px", fontWeight: 600 }}>
          {selectedIds.length} selected
        </span>
        <button type="button" className="ed-btn ed-btn-ghost ed-btn-sm" onClick={onClear} disabled={busy}>
          <X size={13} />
          Clear
        </button>
      </div>

      <div className="d-flex flex-wrap align-items-center gap-2">
        {/* Bulk Category */}
        <div className="d-flex align-items-center gap-1">
          <Tag size={13} style={{ color: "var(--text-muted)" }} />
          <input
            type="text"
            list="bulk-cat-options"
            className="ed-input"
            style={{ width: 145, padding: "4px 8px", fontSize: "12.5px" }}
            placeholder="Set category..."
            value={categoryInput}
            onChange={(e) => setCategoryInput(e.target.value)}
            disabled={busy}
          />
          <datalist id="bulk-cat-options">
            {categories.map((cat) => (
              <option key={cat} value={cat} />
            ))}
          </datalist>
          <button
            type="button"
            className="ed-btn ed-btn-sm"
            disabled={busy || !categoryInput.trim()}
            onClick={() => {
              const val = categoryInput.trim();
              setCategoryInput("");
              runBulkUpdate({ category: val });
            }}
          >
            Apply
          </button>
        </div>

        {/* Bulk Account */}
        <div className="d-flex align-items-center gap-1">
          <Landmark size={13} style={{ color: "var(--text-muted)" }} />
          <select
            className="ed-select"
            style={{ width: 135, padding: "4px 8px", fontSize: "12.5px" }}
            value={accountInput}
            disabled={busy}
            onChange={(e) => {
              const val = e.target.value;
              setAccountInput("");
              if (val) runBulkUpdate({ account: val });
            }}
          >
            <option value="">Move account...</option>
            {accounts.map((acc) => (
              <option key={acc.id} value={acc.name}>
                {acc.name}
              </option>
            ))}
          </select>
        </div>

        {/* Bulk Type */}
        <div className="d-flex align-items-center gap-1">
          <ArrowLeftRight size={13} style={{ color: "var(--text-muted)" }} />
          <select
            className="ed-select"
            style={{ width: 120, padding: "4px 8px", fontSize: "12.5px" }}
            value={typeInput}
            disabled={busy}
            onChange={(e) => {
              const val = e.target.value;
              setTypeInput("");
              if (val) runBulkUpdate({ type: val });
            }}
          >
            <option value="">Set type...</option>
            <option value="expense">Expense</option>
            <option value="income">Income</option>
          </select>
        </div>

        {/* Recurring Quick Toggle */}
        <button
          type="button"
          className="ed-btn ed-btn-sm"
          disabled={busy}
          onClick={() => runBulkUpdate({ isRecurring: true, recurringFrequency: "MONTHLY" })}
          title="Mark selected as monthly recurring"
        >
          <Repeat size={13} />
          Recurring
        </button>

        <button
          type="button"
          className="ed-btn ed-btn-sm"
          disabled={busy}
          onClick={() => runBulkUpdate({ isRecurring: false })}
          title="Clear recurring flag"
        >
          Unmark
        </button>

        {/* Export Selected */}
        <button type="button" className="ed-btn ed-btn-sm" disabled={busy} onClick={handleExportSelected}>
          <Download size={13} />
          Export
        </button>

        {/* Delete Selected */}
        <button type="button" className="ed-btn ed-btn-danger ed-btn-sm" disabled={busy} onClick={handleBulkDelete}>
          <Trash2 size={13} />
          Delete
        </button>
      </div>
    </div>
  );
}
