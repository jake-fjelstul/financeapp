import React, { act } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import SignIn from "./pages/SignIn";
import { AuthProvider } from "./context/UserContext";
import { MemoryRouter } from "react-router-dom";
import { supabase } from "./supabaseClient";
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

test("signing in leaves the /signin screen and does not get bounced back before profile loads", async () => {
  if (!supabase) return;

  const mockSession = {
    access_token: "test-token",
    user: {
      id: "user-123",
      email: "tester@example.com",
      user_metadata: { first_name: "Test", last_name: "User" },
    },
  };

  const chainable = () => {
    const result = { data: [], error: null };
    const api = {
      select: () => api,
      eq: () => api,
      order: () => api,
      gte: () => api,
      lte: () => api,
      maybeSingle: () =>
        new Promise((resolve) =>
          setTimeout(() => resolve({ data: { first_name: "Test", last_name: "User" }, error: null }), 30)
        ),
      then: (cb) => Promise.resolve(result).then(cb),
    };
    return api;
  };

  const getSessionSpy = jest.spyOn(supabase.auth, "getSession").mockResolvedValue({ data: { session: null } });
  const getUserSpy = jest
    .spyOn(supabase.auth, "getUser")
    .mockResolvedValue({ data: { user: mockSession.user }, error: null });
  const signInSpy = jest
    .spyOn(supabase.auth, "signInWithPassword")
    .mockResolvedValue({ data: { user: mockSession.user, session: mockSession }, error: null });
  const invokeSpy = jest.spyOn(supabase.functions, "invoke").mockResolvedValue({ data: null, error: null });
  const fromSpy = jest.spyOn(supabase, "from").mockImplementation(() => chainable());

  window.history.pushState({}, "", "/signin");
  const container = document.createElement("div");
  document.body.appendChild(container);
  let root;

  try {
    await act(async () => {
      root = createRoot(container);
      root.render(<App />);
      await new Promise((resolve) => setTimeout(resolve, 20));
    });

    expect(container.textContent).toContain("Sign in to Ledger");

    const emailInput = container.querySelector("#signin-email");
    const passwordInput = container.querySelector("#signin-password");
    const form = container.querySelector("form");

    await act(async () => {
      const setNativeValue = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
      setNativeValue.call(emailInput, "tester@example.com");
      emailInput.dispatchEvent(new Event("input", { bubbles: true }));
      setNativeValue.call(passwordInput, "password123");
      passwordInput.dispatchEvent(new Event("input", { bubbles: true }));
    });

    await act(async () => {
      form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
      await new Promise((resolve) => setTimeout(resolve, 60));
    });

    expect(signInSpy).toHaveBeenCalledWith({ email: "tester@example.com", password: "password123" });
    expect(container.textContent).not.toContain("Sign in to Ledger");
    expect(window.location.pathname).toBe("/dashboard");
  } finally {
    act(() => {
      root.unmount();
    });
    container.remove();
    window.history.pushState({}, "", "/");
    getSessionSpy.mockRestore();
    getUserSpy.mockRestore();
    signInSpy.mockRestore();
    invokeSpy.mockRestore();
    fromSpy.mockRestore();
  }
});
