import React from "react";
import { Link } from "react-router-dom";
import { ArrowRight, CheckCircle2 } from "lucide-react";

export default function Landing() {
  const previewRows = [
    { name: "Whole Foods Market", cat: "Groceries", acc: "Checking", amt: "-$118.40", negative: true },
    { name: "Payroll Direct Deposit", cat: "Salary", acc: "Checking", amt: "+$3,250.00", negative: false },
    { name: "Monthly Savings Transfer", cat: "Transfer", acc: "Checking → Savings", amt: "$650.00", neutral: true },
    { name: "City Electric Utility", cat: "Utilities", acc: "Checking", amt: "-$94.15", negative: true },
  ];

  return (
    <div style={{ maxWidth: 1120, margin: "0 auto", padding: "56px 24px 80px" }}>
      <div className="row g-5 align-items-center mb-5">
        <div className="col-lg-6">
          <div className="ed-badge mb-3">Personal Finance Workspace</div>
          <h1
            style={{
              fontSize: "clamp(2rem, 4vw, 3rem)",
              fontWeight: 700,
              letterSpacing: "-0.03em",
              lineHeight: 1.12,
              marginBottom: "16px",
            }}
          >
            Clarity over your accounts, cash flow, and monthly plan.
          </h1>
          <p
            style={{
              fontSize: "16px",
              lineHeight: 1.6,
              color: "var(--text-secondary)",
              marginBottom: "28px",
              maxWidth: "48ch",
            }}
          >
            Track checking, savings, credit cards, and investments in one structured ledger.
            Set real monthly budgets, log two-sided transfers, and uncover tailored savings offers.
          </p>

          <div className="d-flex flex-wrap gap-2">
            <Link to="/signup" className="ed-btn ed-btn-primary" style={{ padding: "10px 18px" }}>
              Create free account
              <ArrowRight size={15} />
            </Link>
            <Link to="/signin" className="ed-btn" style={{ padding: "10px 18px" }}>
              Sign in
            </Link>
          </div>
        </div>

        <div className="col-lg-6">
          <div className="ed-card p-4">
            <div className="d-flex justify-content-between align-items-center mb-3">
              <div>
                <div className="ed-section-label">Net Worth</div>
                <div className="tabular-nums" style={{ fontSize: "26px", fontWeight: 700 }}>
                  $48,920.50
                </div>
              </div>
              <span className="ed-badge ed-badge-positive tabular-nums">+$1,420 this month</span>
            </div>

            <div className="row g-2 mb-3">
              <div className="col-4">
                <div className="p-2 rounded" style={{ backgroundColor: "var(--bg-elevated)" }}>
                  <div className="ed-section-label">Income</div>
                  <div className="tabular-nums mt-1" style={{ fontWeight: 600, color: "var(--positive)" }}>
                    $6,500.00
                  </div>
                </div>
              </div>
              <div className="col-4">
                <div className="p-2 rounded" style={{ backgroundColor: "var(--bg-elevated)" }}>
                  <div className="ed-section-label">Spending</div>
                  <div className="tabular-nums mt-1" style={{ fontWeight: 600, color: "var(--negative)" }}>
                    $3,812.55
                  </div>
                </div>
              </div>
              <div className="col-4">
                <div className="p-2 rounded" style={{ backgroundColor: "var(--bg-elevated)" }}>
                  <div className="ed-section-label">Savings Rate</div>
                  <div className="tabular-nums mt-1" style={{ fontWeight: 600 }}>
                    41.3%
                  </div>
                </div>
              </div>
            </div>

            <div style={{ borderTop: "1px solid var(--border-subtle)", paddingTop: "12px" }}>
              <div className="ed-section-label mb-2">Recent Activity</div>
              {previewRows.map((row) => (
                <div
                  key={row.name}
                  className="d-flex justify-content-between align-items-center py-2"
                  style={{ borderBottom: "1px solid var(--border-subtle)", fontSize: "13px" }}
                >
                  <div>
                    <div style={{ fontWeight: 500 }}>{row.name}</div>
                    <div style={{ fontSize: "11.5px", color: "var(--text-muted)" }}>
                      {row.cat} · {row.acc}
                    </div>
                  </div>
                  <div
                    className="tabular-nums"
                    style={{
                      fontWeight: 600,
                      color: row.neutral
                        ? "var(--info)"
                        : row.negative
                        ? "var(--negative)"
                        : "var(--positive)",
                    }}
                  >
                    {row.amt}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      <div className="row g-3 pt-4" style={{ borderTop: "1px solid var(--border-subtle)" }}>
        {[
          {
            title: "Unified Ledger & Transfers",
            body: "Filter every transaction by account, category, date range, or recurring cadence, and move funds accurately between accounts.",
          },
          {
            title: "Synced Budgets & Goals",
            body: "Set monthly category limits and numeric savings targets stored in your account with live progress tracking.",
          },
          {
            title: "Targeted Deals & Offers",
            body: "Surface relevant tools, cashback offers, and money-saving products matched transparently to your top spending categories.",
          },
        ].map((item) => (
          <div key={item.title} className="col-md-4">
            <div className="ed-card p-4 h-100">
              <div className="d-flex align-items-center gap-2 mb-2">
                <CheckCircle2 size={16} style={{ color: "var(--accent)" }} />
                <h2 style={{ fontSize: "15px", fontWeight: 600, margin: 0 }}>{item.title}</h2>
              </div>
              <p style={{ fontSize: "13.5px", color: "var(--text-secondary)", margin: 0, lineHeight: 1.55 }}>
                {item.body}
              </p>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
