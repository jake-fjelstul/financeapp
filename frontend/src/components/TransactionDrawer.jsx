import React, { useState, useEffect } from "react";
import { X, Repeat, ArrowRightLeft, Trash2 } from "lucide-react";
import { useTransactionDrawer } from "../context/TransactionDrawerContext";
import {
  addTransaction,
  updateTransaction,
  deleteTransaction,
  getAllTransactions,
} from "../api/transactions";
import { getAccounts } from "../api/accounts";
import { getTodayIsoDate } from "../utils/dateUtils";

const DEFAULT_CATEGORIES = [
  "Food",
  "Groceries",
  "Rent",
  "Utilities",
  "Transport",
  "Travel",
  "Shopping",
  "Entertainment",
  "Health",
  "Salary",
  "Freelance",
];

export default function TransactionDrawer() {
  const {
    isOpen,
    editingTransaction,
    prefillDefaults,
    closeDrawer,
    notifyDataChanged,
  } = useTransactionDrawer();

  const [accounts, setAccounts] = useState([]);
  const [categories, setCategories] = useState(DEFAULT_CATEGORIES);
  const [customCategoryMode, setCustomCategoryMode] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const [formData, setFormData] = useState({
    title: "",
    amount: "",
    type: "expense",
    category: "",
    account: "Checking",
    toAccount: "",
    date: getTodayIsoDate(),
    notes: "",
    isRecurring: false,
    recurringFrequency: "MONTHLY",
  });

  useEffect(() => {
    if (!isOpen) return;

    let cancelled = false;
    Promise.all([getAccounts(), getAllTransactions()])
      .then(([accRes, txRes]) => {
        if (cancelled) return;
        const activeAccounts = (accRes.data || []).filter((a) => !a.archived);
        setAccounts(activeAccounts);

        const catSet = new Set(DEFAULT_CATEGORIES);
        (txRes.data || []).forEach((t) => {
          if (t.category && t.category.trim()) {
            catSet.add(t.category.trim());
          }
        });
        setCategories(Array.from(catSet).sort());

        if (!editingTransaction && activeAccounts.length > 0) {
          setFormData((prev) => {
            const defaultAcc = prefillDefaults?.account || prev.account || activeAccounts[0].name;
            const hasAcc = activeAccounts.some((a) => a.name.toLowerCase() === defaultAcc.toLowerCase());
            return {
              ...prev,
              account: hasAcc ? defaultAcc : activeAccounts[0].name,
            };
          });
        }
      })
      .catch((err) => console.error("Failed to load drawer metadata:", err));

    return () => {
      cancelled = true;
    };
  }, [isOpen, editingTransaction, prefillDefaults]);

  useEffect(() => {
    if (!isOpen) return;
    setError("");
    setCustomCategoryMode(false);

    if (editingTransaction) {
      setFormData({
        title: editingTransaction.title || "",
        amount: editingTransaction.amount != null ? String(editingTransaction.amount) : "",
        type: (editingTransaction.type || "expense").toLowerCase(),
        category: editingTransaction.category || "",
        account: editingTransaction.account || "Checking",
        toAccount: editingTransaction.toAccount || "",
        date: editingTransaction.date || getTodayIsoDate(),
        notes: editingTransaction.notes || "",
        isRecurring: Boolean(editingTransaction.isRecurring),
        recurringFrequency: editingTransaction.recurringFrequency || "MONTHLY",
      });
    } else {
      setFormData({
        title: prefillDefaults?.title || "",
        amount: prefillDefaults?.amount ? String(prefillDefaults.amount) : "",
        type: prefillDefaults?.type || "expense",
        category: prefillDefaults?.category || "",
        account: prefillDefaults?.account || "Checking",
        toAccount: prefillDefaults?.toAccount || "",
        date: prefillDefaults?.date || getTodayIsoDate(),
        notes: prefillDefaults?.notes || "",
        isRecurring: Boolean(prefillDefaults?.isRecurring),
        recurringFrequency: prefillDefaults?.recurringFrequency || "MONTHLY",
      });
    }
  }, [isOpen, editingTransaction, prefillDefaults]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e) => {
      if (e.key === "Escape") {
        closeDrawer();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, closeDrawer]);

  if (!isOpen) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");

    const parsedAmount = parseFloat(formData.amount);
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setError("Enter an amount greater than 0.");
      return;
    }

    if (!formData.title.trim()) {
      setError("Enter a description or title.");
      return;
    }

    if (!formData.account) {
      setError("Select an account.");
      return;
    }

    if (formData.type === "transfer") {
      if (!formData.toAccount) {
        setError("Select a destination account for this transfer.");
        return;
      }
      if (formData.toAccount.toLowerCase() === formData.account.toLowerCase()) {
        setError("Destination account must differ from source account.");
        return;
      }
    }

    const payload = {
      title: formData.title.trim(),
      amount: parsedAmount,
      type: formData.type,
      category:
        formData.type === "transfer"
          ? formData.category.trim() || "Transfer"
          : formData.category.trim() || "Uncategorized",
      account: formData.account,
      toAccount: formData.type === "transfer" ? formData.toAccount : null,
      date: formData.date || getTodayIsoDate(),
      notes: formData.notes.trim(),
      isRecurring: Boolean(formData.isRecurring),
      recurringFrequency: formData.isRecurring ? formData.recurringFrequency : null,
    };

    try {
      setSaving(true);
      if (editingTransaction?.id) {
        await updateTransaction(editingTransaction.id, payload);
      } else {
        await addTransaction(payload);
      }
      notifyDataChanged();
      closeDrawer();
    } catch (err) {
      setError(err.response?.data?.error || err.message || "Failed to save transaction.");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!editingTransaction?.id) return;
    if (!window.confirm("Delete this transaction? This cannot be undone.")) return;

    try {
      setSaving(true);
      await deleteTransaction(editingTransaction.id);
      notifyDataChanged();
      closeDrawer();
    } catch (err) {
      setError(err.response?.data?.error || "Failed to delete transaction.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="ed-drawer-backdrop" onClick={closeDrawer}>
      <div className="ed-drawer" onClick={(e) => e.stopPropagation()}>
        <div className="ed-drawer-header">
          <div>
            <div className="ed-section-label">
              {editingTransaction ? "Edit Entry" : "New Entry"}
            </div>
            <h5 className="mb-0 mt-1" style={{ fontSize: "16px", fontWeight: 600 }}>
              {editingTransaction ? "Edit Transaction" : "Add Transaction"}
            </h5>
          </div>
          <button
            type="button"
            className="ed-btn ed-btn-ghost ed-btn-sm"
            onClick={closeDrawer}
            aria-label="Close drawer"
          >
            <X size={16} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="d-flex flex-column flex-grow-1" style={{ minHeight: 0 }}>
          <div className="ed-drawer-body">
            {error && (
              <div
                className="mb-3 p-2 rounded"
                style={{
                  backgroundColor: "var(--negative-soft)",
                  color: "var(--negative)",
                  border: "1px solid rgba(248, 113, 113, 0.3)",
                  fontSize: "13px",
                }}
              >
                {error}
              </div>
            )}

            {/* Type Segmented Control */}
            <div className="mb-3">
              <span className="ed-label">Type</span>
              <div className="ed-segmented w-100 d-flex">
                {[
                  { value: "expense", label: "Expense" },
                  { value: "income", label: "Income" },
                  { value: "transfer", label: "Transfer" },
                ].map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    className={`ed-segmented-btn flex-grow-1 ${
                      formData.type === opt.value ? "active" : ""
                    }`}
                    onClick={() =>
                      setFormData((prev) => ({
                        ...prev,
                        type: opt.value,
                      }))
                    }
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Amount & Date */}
            <div className="row g-2 mb-3">
              <div className="col-6">
                <label className="ed-label" htmlFor="drawer-amount">
                  Amount ($)
                </label>
                <input
                  id="drawer-amount"
                  type="number"
                  min="0.01"
                  step="0.01"
                  required
                  className="ed-input tabular-nums"
                  placeholder="0.00"
                  value={formData.amount}
                  onChange={(e) => setFormData({ ...formData, amount: e.target.value })}
                  autoFocus={!editingTransaction}
                />
              </div>
              <div className="col-6">
                <label className="ed-label" htmlFor="drawer-date">
                  Date
                </label>
                <input
                  id="drawer-date"
                  type="date"
                  required
                  className="ed-input tabular-nums"
                  value={formData.date}
                  onChange={(e) => setFormData({ ...formData, date: e.target.value })}
                />
              </div>
            </div>

            {/* Description */}
            <div className="mb-3">
              <label className="ed-label" htmlFor="drawer-title">
                Description
              </label>
              <input
                id="drawer-title"
                type="text"
                required
                className="ed-input"
                placeholder={
                  formData.type === "transfer"
                    ? "e.g. Monthly savings transfer"
                    : "e.g. Trader Joe's, Direct Deposit"
                }
                value={formData.title}
                onChange={(e) => setFormData({ ...formData, title: e.target.value })}
              />
            </div>

            {/* Account(s) */}
            {formData.type === "transfer" ? (
              <div className="row g-2 mb-3 align-items-end">
                <div className="col-5">
                  <label className="ed-label" htmlFor="drawer-from-acc">
                    From Account
                  </label>
                  <select
                    id="drawer-from-acc"
                    className="ed-select"
                    value={formData.account}
                    onChange={(e) => setFormData({ ...formData, account: e.target.value })}
                  >
                    {accounts.map((acc) => (
                      <option key={acc.id} value={acc.name}>
                        {acc.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="col-2 text-center pb-2" style={{ color: "var(--text-muted)" }}>
                  <ArrowRightLeft size={16} />
                </div>
                <div className="col-5">
                  <label className="ed-label" htmlFor="drawer-to-acc">
                    To Account
                  </label>
                  <select
                    id="drawer-to-acc"
                    className="ed-select"
                    value={formData.toAccount}
                    onChange={(e) => setFormData({ ...formData, toAccount: e.target.value })}
                  >
                    <option value="">Select target</option>
                    {accounts
                      .filter((a) => a.name.toLowerCase() !== formData.account.toLowerCase())
                      .map((acc) => (
                        <option key={acc.id} value={acc.name}>
                          {acc.name}
                        </option>
                      ))}
                  </select>
                </div>
              </div>
            ) : (
              <div className="row g-2 mb-3">
                <div className="col-6">
                  <label className="ed-label" htmlFor="drawer-account">
                    Account
                  </label>
                  <select
                    id="drawer-account"
                    className="ed-select"
                    value={formData.account}
                    onChange={(e) => setFormData({ ...formData, account: e.target.value })}
                  >
                    {accounts.map((acc) => (
                      <option key={acc.id} value={acc.name}>
                        {acc.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="col-6">
                  <label className="ed-label" htmlFor="drawer-category">
                    Category
                  </label>
                  {customCategoryMode ? (
                    <div className="d-flex gap-1">
                      <input
                        id="drawer-category"
                        type="text"
                        className="ed-input"
                        placeholder="New category"
                        value={formData.category}
                        onChange={(e) => setFormData({ ...formData, category: e.target.value })}
                        autoFocus
                      />
                      <button
                        type="button"
                        className="ed-btn ed-btn-sm"
                        onClick={() => setCustomCategoryMode(false)}
                        title="Back to list"
                      >
                        List
                      </button>
                    </div>
                  ) : (
                    <select
                      id="drawer-category"
                      className="ed-select"
                      value={
                        categories.includes(formData.category) || formData.category === ""
                          ? formData.category
                          : "__CUSTOM__"
                      }
                      onChange={(e) => {
                        if (e.target.value === "__NEW__") {
                          setCustomCategoryMode(true);
                          setFormData({ ...formData, category: "" });
                        } else {
                          setFormData({ ...formData, category: e.target.value });
                        }
                      }}
                    >
                      <option value="">Uncategorized</option>
                      {!categories.includes(formData.category) && formData.category && (
                        <option value="__CUSTOM__">{formData.category}</option>
                      )}
                      {categories.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                      <option value="__NEW__">+ Custom category...</option>
                    </select>
                  )}
                </div>
              </div>
            )}

            {/* Recurring Toggle */}
            <div
              className="mb-3 p-3 rounded"
              style={{
                backgroundColor: "var(--bg-elevated)",
                border: "1px solid var(--border-subtle)",
              }}
            >
              <div className="d-flex align-items-center justify-content-between">
                <label
                  htmlFor="drawer-recurring"
                  className="d-flex align-items-center gap-2 mb-0"
                  style={{ fontSize: "13.5px", fontWeight: 500, cursor: "pointer" }}
                >
                  <Repeat size={15} style={{ color: "var(--text-secondary)" }} />
                  Recurring transaction
                </label>
                <input
                  id="drawer-recurring"
                  type="checkbox"
                  checked={formData.isRecurring}
                  onChange={(e) =>
                    setFormData({ ...formData, isRecurring: e.target.checked })
                  }
                  style={{ width: 16, height: 16, accentColor: "var(--accent)" }}
                />
              </div>
              {formData.isRecurring && (
                <div className="mt-2 pt-2" style={{ borderTop: "1px solid var(--border-subtle)" }}>
                  <label className="ed-label" htmlFor="drawer-frequency">
                    Cadence
                  </label>
                  <select
                    id="drawer-frequency"
                    className="ed-select"
                    value={formData.recurringFrequency}
                    onChange={(e) =>
                      setFormData({ ...formData, recurringFrequency: e.target.value })
                    }
                  >
                    <option value="WEEKLY">Weekly</option>
                    <option value="BIWEEKLY">Every 2 weeks</option>
                    <option value="MONTHLY">Monthly</option>
                    <option value="YEARLY">Yearly</option>
                  </select>
                </div>
              )}
            </div>

            {/* Notes */}
            <div className="mb-2">
              <label className="ed-label" htmlFor="drawer-notes">
                Notes
              </label>
              <textarea
                id="drawer-notes"
                rows={3}
                className="ed-textarea"
                placeholder="Optional memo or reference..."
                value={formData.notes}
                onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
              />
            </div>
          </div>

          <div className="ed-drawer-footer">
            {editingTransaction ? (
              <button
                type="button"
                className="ed-btn ed-btn-danger"
                onClick={handleDelete}
                disabled={saving}
              >
                <Trash2 size={14} />
                Delete
              </button>
            ) : (
              <span style={{ fontSize: "12px", color: "var(--text-muted)" }}>
                Press Esc to close
              </span>
            )}
            <div className="d-flex gap-2">
              <button type="button" className="ed-btn" onClick={closeDrawer} disabled={saving}>
                Cancel
              </button>
              <button type="submit" className="ed-btn ed-btn-primary" disabled={saving}>
                {saving
                  ? "Saving..."
                  : editingTransaction
                  ? "Save Changes"
                  : "Add Transaction"}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
