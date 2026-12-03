import React, { useState, useRef, useEffect, useMemo } from "react";
import { Download, Upload, Sun, Moon, Check, AlertCircle, Sparkles } from "lucide-react";
import {
  exportTransactions,
  importBatchTransactions,
  getAllTransactions,
} from "../api/transactions";
import { getAccounts } from "../api/accounts";
import { getProfile, updateProfile } from "../api/user";
import { useAuth } from "../context/UserContext";
import { useTheme } from "../context/ThemeContext";
import { useTransactionDrawer } from "../context/TransactionDrawerContext";
import { parseSpreadsheetFile, normalizeMappedRows } from "../utils/spreadsheetParser";

const MAPPABLE_FIELDS = [
  { key: "date", label: "Date" },
  { key: "title", label: "Description / Merchant" },
  { key: "amount", label: "Amount (signed)" },
  { key: "debit", label: "Debit / Outflow" },
  { key: "credit", label: "Credit / Inflow" },
  { key: "type", label: "Type" },
  { key: "category", label: "Category" },
  { key: "account", label: "Account" },
  { key: "notes", label: "Notes" },
];

export default function Settings() {
  const { user, setUser } = useAuth();
  const { theme, setTheme } = useTheme();
  const { notifyDataChanged } = useTransactionDrawer();

  const fileInputRef = useRef();
  const [profile, setProfile] = useState({ firstName: user?.firstName || "", lastName: "" });
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileNotice, setProfileNotice] = useState(null);

  const [accounts, setAccounts] = useState([]);
  const [existingTransactions, setExistingTransactions] = useState([]);

  const [parsedSheet, setParsedSheet] = useState(null);
  const [mapping, setMapping] = useState({});
  const [defaultAccount, setDefaultAccount] = useState("Checking");
  const [autoCategorize, setAutoCategorize] = useState(true);
  const [skipDuplicates, setSkipDuplicates] = useState(true);

  const [previewError, setPreviewError] = useState("");
  const [exportMessage, setExportMessage] = useState(null);
  const [importMessage, setImportMessage] = useState(null);
  const [exportLoading, setExportLoading] = useState(false);
  const [importLoading, setImportLoading] = useState(false);

  useEffect(() => {
    Promise.all([getProfile(), getAccounts(), getAllTransactions()])
      .then(([profRes, accRes, txRes]) => {
        setProfile({
          firstName: profRes.data?.firstName || "",
          lastName: profRes.data?.lastName || "",
        });
        const activeAccounts = (accRes.data || []).filter((a) => !a.archived);
        setAccounts(activeAccounts);
        if (activeAccounts.length > 0) {
          setDefaultAccount(activeAccounts[0].name);
        }
        setExistingTransactions(txRes.data || []);
      })
      .catch(() => {});
  }, []);

  const normalizedRows = useMemo(() => {
    if (!parsedSheet || !parsedSheet.rows) return [];
    return normalizeMappedRows({
      rows: parsedSheet.rows,
      mapping,
      defaultAccount,
      autoCategorize,
      existingTransactions,
    });
  }, [parsedSheet, mapping, defaultAccount, autoCategorize, existingTransactions]);

  const importStats = useMemo(() => {
    const valid = normalizedRows.filter((r) => r.valid);
    const duplicates = valid.filter((r) => r.isDuplicate).length;
    const ready = skipDuplicates ? valid.length - duplicates : valid.length;
    const invalid = normalizedRows.length - valid.length;
    return { total: normalizedRows.length, valid: valid.length, duplicates, ready, invalid };
  }, [normalizedRows, skipDuplicates]);

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    setProfileNotice(null);
    if (!profile.firstName.trim()) {
      setProfileNotice({ type: "error", text: "First name is required." });
      return;
    }

    try {
      setSavingProfile(true);
      const res = await updateProfile({
        firstName: profile.firstName.trim(),
        lastName: profile.lastName.trim(),
      });
      const updatedFirst = res.data?.firstName || profile.firstName.trim();
      localStorage.setItem("firstName", updatedFirst);
      setUser((prev) => (prev ? { ...prev, firstName: updatedFirst } : prev));
      setProfileNotice({ type: "success", text: "Profile updated." });
    } catch (err) {
      setProfileNotice({
        type: "error",
        text: err.response?.data?.error || "Failed to update profile.",
      });
    } finally {
      setSavingProfile(false);
    }
  };

  const handleFileSelected = async (file) => {
    setImportMessage(null);
    setParsedSheet(null);
    setPreviewError("");

    if (!file) return;
    const lower = file.name.toLowerCase();
    const supported = [".csv", ".tsv", ".xlsx", ".xls", ".json"].some((ext) => lower.endsWith(ext));
    if (!supported) {
      setPreviewError("Unsupported file format. Please choose a CSV, TSV, Excel (.xlsx/.xls), or JSON file.");
      return;
    }

    try {
      const sheet = await parseSpreadsheetFile(file);
      if (sheet.rows.length === 0) {
        setPreviewError("No data rows found in this file.");
        return;
      }
      setParsedSheet({ ...sheet, fileName: file.name });
      setMapping(sheet.mapping);
    } catch (err) {
      setPreviewError("Could not parse spreadsheet: " + err.message);
    }
  };

  const handleImport = async () => {
    const rowsToImport = normalizedRows
      .filter((r) => r.valid && (!skipDuplicates || !r.isDuplicate))
      .map((r) => r.transaction);

    if (rowsToImport.length === 0) {
      setImportMessage({
        type: "error",
        title: "Nothing to import",
        details: "All rows are either invalid or already exist as duplicates.",
      });
      return;
    }

    setImportLoading(true);
    setImportMessage(null);

    try {
      const response = await importBatchTransactions(rowsToImport, skipDuplicates);
      const data = response.data || {};
      setImportMessage({
        type: "success",
        title: `Imported ${data.imported || 0} transaction(s)`,
        details: data.details,
      });
      setParsedSheet(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
      const txRes = await getAllTransactions();
      setExistingTransactions(txRes.data || []);
      notifyDataChanged();
    } catch (err) {
      setImportMessage({
        type: "error",
        title: err.response?.data?.error || "Import failed",
        details: err.response?.data?.details || "Verify column mappings and try again.",
      });
    } finally {
      setImportLoading(false);
    }
  };

  const handleExport = async (format = "csv") => {
    try {
      setExportLoading(true);
      setExportMessage(null);

      const response = await exportTransactions();
      const data = response.data || [];
      if (data.length === 0) {
        setExportMessage({ type: "error", text: "No transactions to export yet." });
        return;
      }

      const dateTag = new Date().toISOString().split("T")[0];
      if (format === "json") {
        const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `transactions_${dateTag}.json`;
        a.click();
        window.URL.revokeObjectURL(url);
      } else {
        const headers = ["Date", "Amount", "Title", "Category", "Type", "Account", "ToAccount", "Recurring", "Frequency", "Notes"];
        const csvRows = [
          headers.join(","),
          ...data.map((row) => {
            const fieldMap = {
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
                const str = String(fieldMap[h]);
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
        a.download = `transactions_${dateTag}.csv`;
        a.click();
        window.URL.revokeObjectURL(url);
      }

      setExportMessage({
        type: "success",
        text: `Exported ${data.length} transaction(s) to ${format.toUpperCase()}.`,
      });
    } catch (err) {
      setExportMessage({
        type: "error",
        text: err.response?.data?.error || "Failed to export transactions.",
      });
    } finally {
      setExportLoading(false);
    }
  };

  return (
    <div>
      <div className="mb-4">
        <div className="ed-section-label mb-1">Workspace</div>
        <h1 style={{ fontSize: "24px", fontWeight: 700, margin: 0 }}>Settings &amp; Data</h1>
      </div>

      <div className="row g-3 mb-4">
        {/* Profile */}
        <div className="col-lg-6">
          <div className="ed-card p-3 p-md-4 h-100">
            <div className="ed-section-label mb-1">Account</div>
            <h2 style={{ fontSize: "15px", fontWeight: 600, marginBottom: "16px" }}>Profile</h2>

            {profileNotice && (
              <div
                className="mb-3 p-2 rounded"
                style={{
                  fontSize: "13px",
                  backgroundColor:
                    profileNotice.type === "success" ? "var(--positive-soft)" : "var(--negative-soft)",
                  color: profileNotice.type === "success" ? "var(--positive)" : "var(--negative)",
                }}
              >
                {profileNotice.text}
              </div>
            )}

            <form onSubmit={handleSaveProfile}>
              <div className="mb-3">
                <label className="ed-label" htmlFor="prof-email">
                  Email
                </label>
                <input id="prof-email" type="email" className="ed-input" value={user?.email || ""} disabled />
              </div>

              <div className="row g-2 mb-3">
                <div className="col-6">
                  <label className="ed-label" htmlFor="prof-first">
                    First Name
                  </label>
                  <input
                    id="prof-first"
                    type="text"
                    className="ed-input"
                    value={profile.firstName}
                    onChange={(e) => setProfile({ ...profile, firstName: e.target.value })}
                    required
                  />
                </div>
                <div className="col-6">
                  <label className="ed-label" htmlFor="prof-last">
                    Last Name
                  </label>
                  <input
                    id="prof-last"
                    type="text"
                    className="ed-input"
                    value={profile.lastName}
                    onChange={(e) => setProfile({ ...profile, lastName: e.target.value })}
                  />
                </div>
              </div>

              <button type="submit" className="ed-btn ed-btn-primary" disabled={savingProfile}>
                {savingProfile ? "Saving..." : "Save Profile"}
              </button>
            </form>
          </div>
        </div>

        {/* Appearance & Export */}
        <div className="col-lg-6 d-flex flex-column gap-3">
          <div className="ed-card p-3 p-md-4">
            <div className="ed-section-label mb-1">Appearance</div>
            <h2 style={{ fontSize: "15px", fontWeight: 600, marginBottom: "12px" }}>Theme</h2>
            <div className="ed-segmented">
              <button
                type="button"
                className={`ed-segmented-btn d-flex align-items-center gap-2 ${theme === "dark" ? "active" : ""}`}
                onClick={() => setTheme("dark")}
              >
                <Moon size={14} />
                Dark
              </button>
              <button
                type="button"
                className={`ed-segmented-btn d-flex align-items-center gap-2 ${theme === "light" ? "active" : ""}`}
                onClick={() => setTheme("light")}
              >
                <Sun size={14} />
                Light
              </button>
            </div>
          </div>

          <div className="ed-card p-3 p-md-4 flex-grow-1">
            <div className="ed-section-label mb-1">Backup</div>
            <h2 style={{ fontSize: "15px", fontWeight: 600, marginBottom: "8px" }}>
              Export Transactions
            </h2>
            <p style={{ fontSize: "13px", color: "var(--text-secondary)", marginBottom: "14px" }}>
              Download your full transaction history as CSV or JSON.
            </p>
            {exportMessage && (
              <div
                className="mb-3 p-2 rounded"
                style={{
                  fontSize: "13px",
                  backgroundColor:
                    exportMessage.type === "success" ? "var(--positive-soft)" : "var(--negative-soft)",
                  color: exportMessage.type === "success" ? "var(--positive)" : "var(--negative)",
                }}
              >
                {exportMessage.text}
              </div>
            )}
            <div className="d-flex gap-2">
              <button
                type="button"
                className="ed-btn"
                disabled={exportLoading}
                onClick={() => handleExport("csv")}
              >
                <Download size={14} />
                {exportLoading ? "Exporting..." : "Export CSV"}
              </button>
              <button
                type="button"
                className="ed-btn"
                disabled={exportLoading}
                onClick={() => handleExport("json")}
              >
                <Download size={14} />
                Export JSON
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Smart Universal Spreadsheet Importer */}
      <div className="ed-card p-3 p-md-4">
        <div className="d-flex flex-wrap justify-content-between align-items-start gap-2 mb-2">
          <div>
            <div className="ed-section-label mb-1 d-flex align-items-center gap-1">
              <Sparkles size={12} style={{ color: "var(--accent)" }} />
              Smart Spreadsheet Import
            </div>
            <h2 style={{ fontSize: "15px", fontWeight: 600, marginBottom: "4px" }}>
              Import Any CSV, TSV, Excel (.xlsx/.xls), or JSON
            </h2>
            <p style={{ fontSize: "13px", color: "var(--text-secondary)", marginBottom: "14px" }}>
              Automatically detects header rows, matches bank columns (including split Debit/Credit columns),
              infers income vs. expense from signs, categorizes merchants, and flags duplicates.
            </p>
          </div>
        </div>

        {importMessage && (
          <div
            className="mb-3 p-3 rounded"
            style={{
              backgroundColor:
                importMessage.type === "success" ? "var(--positive-soft)" : "var(--negative-soft)",
              color: importMessage.type === "success" ? "var(--positive)" : "var(--negative)",
              fontSize: "13px",
            }}
          >
            <div style={{ fontWeight: 600 }}>{importMessage.title}</div>
            {importMessage.details && <div className="mt-1">{importMessage.details}</div>}
          </div>
        )}

        <div className="d-flex flex-wrap gap-2 align-items-center mb-3">
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,.tsv,.xlsx,.xls,.json"
            className="ed-input"
            style={{ maxWidth: 380 }}
            onChange={(e) => handleFileSelected(e.target.files[0])}
            disabled={importLoading}
          />
          {parsedSheet && (
            <button
              type="button"
              className="ed-btn ed-btn-primary"
              onClick={handleImport}
              disabled={importLoading || importStats.ready === 0}
            >
              <Upload size={14} />
              {importLoading ? "Importing..." : `Import ${importStats.ready} Transaction(s)`}
            </button>
          )}
        </div>

        {previewError && (
          <div className="p-2 rounded mb-3" style={{ backgroundColor: "var(--negative-soft)", color: "var(--negative)", fontSize: "13px" }}>
            {previewError}
          </div>
        )}

        {parsedSheet && (
          <div className="mt-3 pt-3" style={{ borderTop: "1px solid var(--border-subtle)" }}>
            {/* Column Mapping Overrides + Options */}
            <div className="p-3 rounded mb-3" style={{ backgroundColor: "var(--bg-elevated)", border: "1px solid var(--border-subtle)" }}>
              <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
                <div className="ed-section-label">
                  Detected {parsedSheet.format} · Header on row {parsedSheet.headerRowIndex + 1} · {parsedSheet.fileName}
                </div>
                <div className="d-flex flex-wrap gap-3" style={{ fontSize: "12.5px" }}>
                  <label className="d-flex align-items-center gap-1 mb-0" style={{ cursor: "pointer" }}>
                    <input
                      type="checkbox"
                      checked={autoCategorize}
                      onChange={(e) => setAutoCategorize(e.target.checked)}
                      style={{ accentColor: "var(--accent)" }}
                    />
                    Auto-categorize merchants
                  </label>
                  <label className="d-flex align-items-center gap-1 mb-0" style={{ cursor: "pointer" }}>
                    <input
                      type="checkbox"
                      checked={skipDuplicates}
                      onChange={(e) => setSkipDuplicates(e.target.checked)}
                      style={{ accentColor: "var(--accent)" }}
                    />
                    Skip duplicates
                  </label>
                </div>
              </div>

              <div className="row g-2">
                {MAPPABLE_FIELDS.map((field) => (
                  <div key={field.key} className="col-6 col-md-4 col-lg-3">
                    <label className="ed-label" htmlFor={`map-${field.key}`}>
                      {field.label}
                    </label>
                    <select
                      id={`map-${field.key}`}
                      className="ed-select"
                      value={mapping[field.key] || ""}
                      onChange={(e) => setMapping((prev) => ({ ...prev, [field.key]: e.target.value }))}
                    >
                      <option value="">(Not mapped)</option>
                      {parsedSheet.headers.map((h) => (
                        <option key={h} value={h}>
                          {h}
                        </option>
                      ))}
                    </select>
                  </div>
                ))}

                <div className="col-6 col-md-4 col-lg-3">
                  <label className="ed-label" htmlFor="map-default-acc">
                    Default Account (if unmapped)
                  </label>
                  <select
                    id="map-default-acc"
                    className="ed-select"
                    value={defaultAccount}
                    onChange={(e) => setDefaultAccount(e.target.value)}
                  >
                    {accounts.map((acc) => (
                      <option key={acc.id} value={acc.name}>
                        {acc.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            {/* Stats & Preview Table */}
            <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-2">
              <div className="ed-section-label">
                Preview (first {Math.min(12, normalizedRows.length)} of {importStats.total} rows)
              </div>
              <div className="d-flex flex-wrap gap-2">
                <span className="ed-badge ed-badge-positive tabular-nums">
                  <Check size={12} /> {importStats.ready} ready to import
                </span>
                {importStats.duplicates > 0 && (
                  <span className="ed-badge ed-badge-warning tabular-nums">
                    {importStats.duplicates} duplicate(s)
                  </span>
                )}
                {importStats.invalid > 0 && (
                  <span className="ed-badge ed-badge-negative tabular-nums">
                    <AlertCircle size={12} /> {importStats.invalid} invalid
                  </span>
                )}
              </div>
            </div>

            <div className="ed-table-wrap">
              <table className="ed-table">
                <thead>
                  <tr>
                    <th>Row</th>
                    <th>Status</th>
                    <th>Date</th>
                    <th>Title</th>
                    <th>Category</th>
                    <th>Account</th>
                    <th>Type</th>
                    <th style={{ textAlign: "right" }}>Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {normalizedRows.slice(0, 12).map((r) => {
                    const statusBadge = !r.valid
                      ? { cls: "ed-badge-negative", text: "Invalid" }
                      : r.isDuplicate && skipDuplicates
                      ? { cls: "ed-badge-warning", text: "Duplicate" }
                      : { cls: "ed-badge-positive", text: "Ready" };

                    return (
                      <tr key={r.rowIndex}>
                        <td className="tabular-nums" style={{ color: "var(--text-muted)" }}>{r.rowIndex}</td>
                        <td>
                          <span className={`ed-badge ${statusBadge.cls}`}>{statusBadge.text}</span>
                        </td>
                        <td className="tabular-nums">{r.transaction.date}</td>
                        <td>{r.transaction.title}</td>
                        <td>
                          <span className="ed-badge">{r.transaction.category}</span>
                        </td>
                        <td>{r.transaction.account}</td>
                        <td>{r.transaction.type}</td>
                        <td className="tabular-nums" style={{ textAlign: "right", fontWeight: 600 }}>
                          ${r.transaction.amount.toFixed(2)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

