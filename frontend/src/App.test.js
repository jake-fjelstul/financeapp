import React, { act } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import SignIn from "./pages/SignIn";
import { AuthProvider } from "./context/UserContext";
import { MemoryRouter } from "react-router-dom";
import { parseLocalDate, getYearMonthKey, formatLocalDate } from "./utils/dateUtils";
import { loadBudgetsForUser, saveBudgetsForUser } from "./utils/budgetStorage";
import { parseSpreadsheetFile, normalizeMappedRows } from "./utils/spreadsheetParser";

test("renders editorial landing page with Ledger brand and headline", async () => {
  const container = document.createElement("div");
  document.body.appendChild(container);
  let root;

  await act(async () => {
    root = createRoot(container);
    root.render(<App />);
    await new Promise((resolve) => setTimeout(resolve, 20));
  });

  expect(container.textContent).toContain("Ledger");
  expect(container.textContent).toContain("Clarity over your accounts");

  act(() => {
    root.unmount();
  });
  container.remove();
});

test("SignIn page renders Continue with Google button", () => {
  const container = document.createElement("div");
  document.body.appendChild(container);
  let root;

  act(() => {
    root = createRoot(container);
    root.render(
      <MemoryRouter>
        <AuthProvider>
          <SignIn />
        </AuthProvider>
      </MemoryRouter>
    );
  });

  expect(container.textContent).toContain("Continue with Google");

  act(() => {
    root.unmount();
  });
  container.remove();
});

test("parseLocalDate parses YYYY-MM-DD in local time without UTC day shift", () => {
  const d = parseLocalDate("2025-12-01");
  expect(d.getFullYear()).toBe(2025);
  expect(d.getMonth()).toBe(11);
  expect(d.getDate()).toBe(1);
  expect(getYearMonthKey("2025-12-01")).toBe("2025-12");
  expect(formatLocalDate(null)).toBe("");
});

test("budgetStorage scopes budgets by user email and handles invalid JSON", () => {
  saveBudgetsForUser("alice@example.com", { "2025-12": { expectedIncome: 4000, categories: {} } });
  saveBudgetsForUser("bob@example.com", { "2025-12": { expectedIncome: 6000, categories: {} } });

  expect(loadBudgetsForUser("alice@example.com")["2025-12"].expectedIncome).toBe(4000);
  expect(loadBudgetsForUser("bob@example.com")["2025-12"].expectedIncome).toBe(6000);

  localStorage.setItem("budgets_corrupt@example.com", "{not-json");
  expect(loadBudgetsForUser("corrupt@example.com")).toEqual({});
});

test("spreadsheetParser detects header below bank banner, handles split debit/credit, auto-categorizes, and flags duplicates", async () => {
  const csvContent = [
    "Account Summary,Checking ****1234",
    "Statement Period,Nov 2026",
    "",
    "Posting Date,Merchant Name,Debit,Credit",
    "11/01/2026,Whole Foods Market,85.20,",
    "11/02/2026,Payroll Direct Deposit,,2500.00",
  ].join("\n");

  const mockFile = {
    name: "bank_export.csv",
    text: async () => csvContent,
  };

  const sheet = await parseSpreadsheetFile(mockFile);
  expect(sheet.headerRowIndex).toBe(2);
  expect(sheet.mapping.date).toBe("Posting Date");
  expect(sheet.mapping.title).toBe("Merchant Name");
  expect(sheet.mapping.debit).toBe("Debit");
  expect(sheet.mapping.credit).toBe("Credit");

  const normalized = normalizeMappedRows({
    rows: sheet.rows,
    mapping: sheet.mapping,
    defaultAccount: "Chase Checking",
    autoCategorize: true,
    existingTransactions: [
      { date: "2026-11-01", amount: 85.2, type: "expense", title: "Whole Foods Market" },
    ],
  });

  expect(normalized).toHaveLength(2);
  expect(normalized[0].valid).toBe(true);
  expect(normalized[0].isDuplicate).toBe(true);
  expect(normalized[0].transaction.category).toBe("Groceries");
  expect(normalized[0].transaction.account).toBe("Chase Checking");

  expect(normalized[1].valid).toBe(true);
  expect(normalized[1].isDuplicate).toBe(false);
  expect(normalized[1].transaction.type).toBe("income");
  expect(normalized[1].transaction.category).toBe("Salary");
});
