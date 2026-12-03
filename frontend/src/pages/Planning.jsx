import React, { useState, useEffect, useMemo } from "react";
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
} from "recharts";
import { Plus, Check, Trash2, DollarSign } from "lucide-react";
import { getAllTransactions } from "../api/transactions";
import { getAllBudgets, upsertBudget } from "../api/budgets";
import {
  getAllGoals,
  addGoal,
  contributeToGoal,
  completeGoal,
  deleteGoal,
} from "../api/goals";
import { useTransactionDrawer } from "../context/TransactionDrawerContext";
import { useAuth } from "../context/UserContext";
import { formatLocalDate, getYearMonthKey } from "../utils/dateUtils";
import { loadBudgetsForUser } from "../utils/budgetStorage";

export default function Planning() {
  const { user } = useAuth();
  const { dataVersion, notifyDataChanged } = useTransactionDrawer();
  const [activeTab, setActiveTab] = useState("budget");

  // Budget state
  const [transactions, setTransactions] = useState([]);
  const [budgets, setBudgets] = useState({});
  const [selectedMonth, setSelectedMonth] = useState(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  });
  const [newBudgetCategory, setNewBudgetCategory] = useState("");
  const [budgetSaveState, setBudgetSaveState] = useState("");

  // Goals state
  const [goals, setGoals] = useState([]);
  const [loadingGoals, setLoadingGoals] = useState(true);
  const [goalForm, setGoalForm] = useState({
    text: "",
    targetAmount: "",
    currentAmount: "",
    targetDate: "",
  });
  const [savingGoal, setSavingGoal] = useState(false);
  const [contributionInputs, setContributionInputs] = useState({});

  // Investment calculator state
  const [initialInvestment, setInitialInvestment] = useState("5000");
  const [monthlyContribution, setMonthlyContribution] = useState("500");
  const [annualReturn, setAnnualReturn] = useState("7");
  const [years, setYears] = useState("15");

  useEffect(() => {
    let cancelled = false;

    Promise.all([getAllTransactions(), getAllBudgets(), getAllGoals()])
      .then(async ([txRes, budgetRes, goalRes]) => {
        if (cancelled) return;
        setTransactions(txRes.data || []);
        setGoals(goalRes.data || []);

        let dbBudgets = budgetRes.data || {};
        if (Object.keys(dbBudgets).length === 0) {
          const legacy = loadBudgetsForUser(user?.email);
          for (const [monthKey, val] of Object.entries(legacy || {})) {
            if (/^\d{4}-\d{2}$/.test(monthKey)) {
              try {
                const saved = await upsertBudget(monthKey, {
                  expectedIncome: val.expectedIncome || 0,
                  categories: val.categories || {},
                });
                dbBudgets[monthKey] = saved.data;
              } catch {
                // Skip invalid legacy entry
              }
            }
          }
        }
        if (!cancelled) setBudgets(dbBudgets);
      })
      .catch((err) => console.error("Failed to load planning data:", err))
      .finally(() => {
        if (!cancelled) setLoadingGoals(false);
      });

    return () => {
      cancelled = true;
    };
  }, [dataVersion, user?.email]);

  const persistMonthBudget = async (monthKey, nextMonthBudget) => {
    setBudgetSaveState("Saving...");
    try {
      const res = await upsertBudget(monthKey, {
        expectedIncome: nextMonthBudget.expectedIncome || 0,
        categories: nextMonthBudget.categories || {},
      });
      setBudgets((prev) => ({ ...prev, [monthKey]: res.data }));
      setBudgetSaveState("Saved");
      setTimeout(() => setBudgetSaveState(""), 2000);
    } catch (err) {
      console.error("Failed to save budget:", err);
      setBudgetSaveState("Save failed");
    }
  };

  const categories = useMemo(() => {
    const unique = new Set(["Food", "Groceries", "Rent", "Utilities", "Transport"]);
    let hasUncategorized = false;

    transactions.forEach((t) => {
      if ((t.type || "").toLowerCase() === "expense") {
        if (t.category && t.category.trim()) {
          unique.add(t.category.trim());
        } else {
          hasUncategorized = true;
        }
      }
    });

    if (hasUncategorized) unique.add("Uncategorized");

    const monthCategories = budgets[selectedMonth]?.categories || {};
    Object.keys(monthCategories).forEach((cat) => {
      if (cat && cat.trim()) unique.add(cat.trim());
    });

    return Array.from(unique).sort();
  }, [transactions, budgets, selectedMonth]);

  const getActualSpending = (month, category) => {
    return transactions
      .filter((t) => {
        if ((t.type || "").toLowerCase() !== "expense") return false;
        const txCat = (t.category && t.category.trim()) || "Uncategorized";
        return getYearMonthKey(t.date) === month && txCat === category;
      })
      .reduce((sum, t) => sum + (parseFloat(t.amount) || 0), 0);
  };

  const getActualIncome = (month) => {
    return transactions
      .filter((t) => (t.type || "").toLowerCase() === "income" && getYearMonthKey(t.date) === month)
      .reduce((sum, t) => sum + (parseFloat(t.amount) || 0), 0);
  };

  const currentBudget = budgets[selectedMonth] || { expectedIncome: 0, categories: {} };

  const handleExpectedIncomeChange = (val) => {
    const next = {
      ...currentBudget,
      expectedIncome: Math.max(0, parseFloat(val) || 0),
      categories: currentBudget.categories || {},
    };
    setBudgets((prev) => ({ ...prev, [selectedMonth]: next }));
  };

  const handleCategoryBudgetChange = (category, value, isPercentage) => {
    const next = {
      ...currentBudget,
      expectedIncome: currentBudget.expectedIncome || 0,
      categories: {
        ...(currentBudget.categories || {}),
        [category]: {
          value: Math.max(0, parseFloat(value) || 0),
          isPercentage: Boolean(isPercentage),
        },
      },
    };
    setBudgets((prev) => ({ ...prev, [selectedMonth]: next }));
  };

  const handleAddBudgetCategory = (e) => {
    e.preventDefault();
    const trimmed = newBudgetCategory.trim();
    if (!trimmed) return;
    const next = {
      ...currentBudget,
      expectedIncome: currentBudget.expectedIncome || 0,
      categories: {
        ...(currentBudget.categories || {}),
        [trimmed]: currentBudget.categories?.[trimmed] || { value: 0, isPercentage: false },
      },
    };
    setBudgets((prev) => ({ ...prev, [selectedMonth]: next }));
    setNewBudgetCategory("");
    persistMonthBudget(selectedMonth, next);
  };

  const getExpectedCategory = (category) => {
    const cfg = currentBudget.categories?.[category];
    if (!cfg) return 0;
    if (cfg.isPercentage) {
      return ((currentBudget.expectedIncome || 0) * (cfg.value || 0)) / 100;
    }
    return cfg.value || 0;
  };

  const monthTotals = useMemo(() => {
    const expectedIncome = currentBudget.expectedIncome || 0;
    const expectedSpent = categories.reduce((sum, cat) => sum + getExpectedCategory(cat), 0);
    const actualSpent = transactions
      .filter((t) => (t.type || "").toLowerCase() === "expense" && getYearMonthKey(t.date) === selectedMonth)
      .reduce((sum, t) => sum + (parseFloat(t.amount) || 0), 0);
    const actualIncome = getActualIncome(selectedMonth);
    return {
      expectedIncome,
      expectedSpent,
      actualSpent,
      actualIncome,
      expectedSaved: expectedIncome - expectedSpent,
      actualSaved: actualIncome - actualSpent,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentBudget, categories, transactions, selectedMonth]);

  const monthOptions = useMemo(() => {
    const options = [];
    const now = new Date();
    for (let i = -2; i < 12; i++) {
      const date = new Date(now.getFullYear(), now.getMonth() + i, 1);
      const monthKey = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
      const monthLabel = date.toLocaleString("default", { month: "long", year: "numeric" });
      options.push({ value: monthKey, label: monthLabel });
    }
    return options;
  }, []);

  // Goals handlers
  const handleCreateGoal = async (e) => {
    e.preventDefault();
    if (!goalForm.text.trim()) return;

    const target = parseFloat(goalForm.targetAmount);
    const current = parseFloat(goalForm.currentAmount) || 0;

    setSavingGoal(true);
    try {
      const payload = {
        text: goalForm.text.trim(),
        targetAmount: Number.isFinite(target) && target > 0 ? target : null,
        currentAmount: Math.max(0, current),
        targetDate: goalForm.targetDate || null,
        timeframe: goalForm.targetDate ? `Target ${goalForm.targetDate}` : "Ongoing",
        completed: false,
      };
      const res = await addGoal(payload);
      setGoals((prev) => [res.data, ...prev]);
      setGoalForm({ text: "", targetAmount: "", currentAmount: "", targetDate: "" });
      notifyDataChanged();
    } catch (err) {
      alert(err.response?.data?.error || "Failed to create goal.");
    } finally {
      setSavingGoal(false);
    }
  };

  const handleContribute = async (goalId) => {
    const raw = contributionInputs[goalId];
    const amt = parseFloat(raw);
    if (!Number.isFinite(amt) || amt <= 0) return;

    try {
      const res = await contributeToGoal(goalId, amt);
      setGoals((prev) => prev.map((g) => (g.id === goalId ? res.data : g)));
      setContributionInputs((prev) => ({ ...prev, [goalId]: "" }));
      notifyDataChanged();
    } catch (err) {
      alert(err.response?.data?.error || "Failed to add contribution.");
    }
  };

  const handleCompleteGoal = async (goalId) => {
    try {
      const res = await completeGoal(goalId);
      setGoals((prev) => prev.map((g) => (g.id === goalId ? res.data : g)));
      notifyDataChanged();
    } catch (err) {
      alert("Failed to complete goal.");
    }
  };

  const handleDeleteGoal = async (goalId) => {
    if (!window.confirm("Delete this goal?")) return;
    try {
      await deleteGoal(goalId);
      setGoals((prev) => prev.filter((g) => g.id !== goalId));
      notifyDataChanged();
    } catch (err) {
      alert("Failed to delete goal.");
    }
  };

  // Investment calculation
  const investmentProjection = useMemo(() => {
    const initial = Math.max(0, parseFloat(initialInvestment) || 0);
    const monthly = Math.max(0, parseFloat(monthlyContribution) || 0);
    const rate = Math.max(0, parseFloat(annualReturn) || 0) / 100;
    const totalYears = Math.max(0, parseFloat(years) || 0);

    if (totalYears <= 0) {
      return { series: [], finalValue: initial, totalContributed: initial, totalGrowth: 0 };
    }

    const monthlyRate = rate / 12;
    const totalMonths = Math.round(totalYears * 12);
    let balance = initial;
    const series = [{ year: 0, balance: parseFloat(initial.toFixed(2)), contributed: initial }];

    for (let m = 1; m <= totalMonths; m++) {
      balance = balance * (1 + monthlyRate) + monthly;
      if (m % 12 === 0 || m === totalMonths) {
        const contributed = initial + monthly * m;
        series.push({
          year: Number((m / 12).toFixed(1)),
          balance: parseFloat(balance.toFixed(2)),
          contributed: parseFloat(contributed.toFixed(2)),
        });
      }
    }

    const totalContributed = initial + monthly * totalMonths;
    return {
      series,
      finalValue: balance,
      totalContributed,
      totalGrowth: balance - totalContributed,
    };
  }, [initialInvestment, monthlyContribution, annualReturn, years]);

  const activeGoals = goals.filter((g) => !g.completed);
  const completedGoals = goals.filter((g) => g.completed);

  return (
    <div>
      {/* Header + Tabs */}
      <div className="d-flex flex-wrap align-items-center justify-content-between gap-3 mb-4">
        <div>
          <div className="ed-section-label mb-1">Forecast &amp; Limits</div>
          <h1 style={{ fontSize: "24px", fontWeight: 700, margin: 0 }}>Financial Planning</h1>
        </div>

        <div className="ed-segmented">
          {[
            { id: "budget", label: "Budgets" },
            { id: "goals", label: "Savings Goals" },
            { id: "investments", label: "Investment Planner" },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              className={`ed-segmented-btn ${activeTab === tab.id ? "active" : ""}`}
              onClick={() => setActiveTab(tab.id)}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* BUDGETS TAB */}
      {activeTab === "budget" && (
        <div>
          <div className="ed-card p-3 p-md-4 mb-3">
            <div className="d-flex flex-wrap justify-content-between align-items-center gap-3 mb-3">
              <div className="d-flex align-items-center gap-2">
                <select
                  className="ed-select"
                  style={{ width: "auto", minWidth: 190 }}
                  value={selectedMonth}
                  onChange={(e) => setSelectedMonth(e.target.value)}
                >
                  {monthOptions.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                {budgetSaveState && (
                  <span className="ed-badge ed-badge-positive">{budgetSaveState}</span>
                )}
              </div>

              <div className="d-flex gap-2 align-items-center">
                <form onSubmit={handleAddBudgetCategory} className="d-flex gap-2">
                  <input
                    type="text"
                    className="ed-input"
                    style={{ width: 200 }}
                    placeholder="Add category..."
                    value={newBudgetCategory}
                    onChange={(e) => setNewBudgetCategory(e.target.value)}
                  />
                  <button
                    type="submit"
                    className="ed-btn"
                    disabled={!newBudgetCategory.trim()}
                  >
                    <Plus size={14} />
                    Add
                  </button>
                </form>
                <button
                  type="button"
                  className="ed-btn ed-btn-primary"
                  onClick={() => persistMonthBudget(selectedMonth, currentBudget)}
                >
                  Save Budget
                </button>
              </div>
            </div>

            {/* Summary KPI Strip */}
            <div className="row g-2 mb-3">
              {[
                { label: "Planned Income", val: `$${monthTotals.expectedIncome.toFixed(2)}` },
                { label: "Actual Income", val: `$${monthTotals.actualIncome.toFixed(2)}`, color: "var(--positive)" },
                { label: "Planned Spending", val: `$${monthTotals.expectedSpent.toFixed(2)}` },
                {
                  label: "Actual Spending",
                  val: `$${monthTotals.actualSpent.toFixed(2)}`,
                  color: monthTotals.actualSpent > monthTotals.expectedSpent && monthTotals.expectedSpent > 0 ? "var(--negative)" : "var(--text-primary)",
                },
                {
                  label: "Actual Net Saved",
                  val: `${monthTotals.actualSaved >= 0 ? "+" : "-"}$${Math.abs(monthTotals.actualSaved).toFixed(2)}`,
                  color: monthTotals.actualSaved >= 0 ? "var(--positive)" : "var(--negative)",
                },
              ].map((s) => (
                <div key={s.label} className="col-6 col-md">
                  <div className="p-2 rounded" style={{ backgroundColor: "var(--bg-elevated)", border: "1px solid var(--border-subtle)" }}>
                    <div className="ed-section-label">{s.label}</div>
                    <div className="tabular-nums mt-1" style={{ fontWeight: 700, fontSize: "16px", color: s.color || "var(--text-primary)" }}>
                      {s.val}
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <div className="ed-table-wrap">
              <table className="ed-table">
                <thead>
                  <tr>
                    <th>Category</th>
                    <th style={{ width: 280 }}>Monthly Limit</th>
                    <th>Progress</th>
                    <th style={{ textAlign: "right" }}>Actual</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td style={{ fontWeight: 600 }}>Expected Monthly Income</td>
                    <td>
                      <div className="d-flex align-items-center gap-1">
                        <span style={{ color: "var(--text-muted)" }}>$</span>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          className="ed-input tabular-nums"
                          value={currentBudget.expectedIncome || ""}
                          placeholder="0.00"
                          onChange={(e) => handleExpectedIncomeChange(e.target.value)}
                          onBlur={() => persistMonthBudget(selectedMonth, currentBudget)}
                        />
                      </div>
                    </td>
                    <td style={{ color: "var(--text-muted)", fontSize: "12.5px" }}>
                      Used for % category budgets
                    </td>
                    <td className="tabular-nums" style={{ textAlign: "right", fontWeight: 600, color: "var(--positive)" }}>
                      ${monthTotals.actualIncome.toFixed(2)}
                    </td>
                  </tr>

                  {categories.map((cat) => {
                    const cfg = currentBudget.categories?.[cat] || { value: 0, isPercentage: false };
                    const expected = getExpectedCategory(cat);
                    const actual = getActualSpending(selectedMonth, cat);
                    const pct = expected > 0 ? (actual / expected) * 100 : actual > 0 ? 100 : 0;
                    const over = expected > 0 && actual > expected;
                    const near = !over && pct >= 85;
                    const barColor = over ? "var(--negative)" : near ? "var(--warning)" : "var(--accent)";

                    return (
                      <tr key={cat}>
                        <td style={{ fontWeight: 500 }}>{cat}</td>
                        <td>
                          <div className="d-flex align-items-center gap-2">
                            <input
                              type="number"
                              min="0"
                              step="0.01"
                              className="ed-input tabular-nums"
                              value={cfg.value || ""}
                              placeholder={cfg.isPercentage ? "0%" : "0.00"}
                              onChange={(e) => handleCategoryBudgetChange(cat, e.target.value, cfg.isPercentage)}
                              onBlur={() => persistMonthBudget(selectedMonth, currentBudget)}
                            />
                            <button
                              type="button"
                              className={`ed-btn ed-btn-sm ${cfg.isPercentage ? "ed-btn-primary" : ""}`}
                              onClick={() => {
                                const cur = cfg.value || 0;
                                const nextPct = !cfg.isPercentage;
                                const inc = currentBudget.expectedIncome || 0;
                                let converted = 0;
                                if (inc > 0) {
                                  converted = nextPct
                                    ? Math.round(((cur / inc) * 100) * 100) / 100
                                    : Math.round(((cur / 100) * inc) * 100) / 100;
                                }
                                const next = {
                                  ...currentBudget,
                                  categories: {
                                    ...(currentBudget.categories || {}),
                                    [cat]: { value: converted, isPercentage: nextPct },
                                  },
                                };
                                setBudgets((prev) => ({ ...prev, [selectedMonth]: next }));
                                persistMonthBudget(selectedMonth, next);
                              }}
                              title="Toggle fixed dollar vs % of expected income"
                            >
                              {cfg.isPercentage ? "%" : "$"}
                            </button>
                          </div>
                          {cfg.isPercentage && (
                            <div className="tabular-nums mt-1" style={{ fontSize: "11.5px", color: "var(--text-muted)" }}>
                              = ${expected.toFixed(2)}
                            </div>
                          )}
                        </td>
                        <td style={{ minWidth: 160 }}>
                          {expected > 0 ? (
                            <div>
                              <div className="ed-progress-track mb-1">
                                <div
                                  className="ed-progress-fill"
                                  style={{ width: `${Math.min(100, pct)}%`, backgroundColor: barColor }}
                                />
                              </div>
                              <div className="tabular-nums" style={{ fontSize: "11.5px", color: over ? "var(--negative)" : "var(--text-muted)" }}>
                                {over
                                  ? `Over by $${(actual - expected).toFixed(2)}`
                                  : `$${Math.max(0, expected - actual).toFixed(2)} left (${pct.toFixed(0)}%)`}
                              </div>
                            </div>
                          ) : (
                            <span style={{ fontSize: "12px", color: "var(--text-muted)" }}>No limit set</span>
                          )}
                        </td>
                        <td className="tabular-nums" style={{ textAlign: "right", fontWeight: 600, color: over ? "var(--negative)" : "var(--text-primary)" }}>
                          ${actual.toFixed(2)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* GOALS TAB */}
      {activeTab === "goals" && (
        <div>
          <div className="ed-card p-3 p-md-4 mb-4">
            <div className="ed-section-label mb-1">New Target</div>
            <h2 style={{ fontSize: "15px", fontWeight: 600, marginBottom: "14px" }}>
              Create Savings Goal
            </h2>
            <form onSubmit={handleCreateGoal} className="row g-2 align-items-end">
              <div className="col-md-4">
                <label className="ed-label" htmlFor="goal-name">
                  Goal Name
                </label>
                <input
                  id="goal-name"
                  type="text"
                  className="ed-input"
                  placeholder="e.g. Emergency Fund, Japan Trip"
                  value={goalForm.text}
                  onChange={(e) => setGoalForm({ ...goalForm, text: e.target.value })}
                  required
                />
              </div>
              <div className="col-6 col-md-2">
                <label className="ed-label" htmlFor="goal-target">
                  Target ($)
                </label>
                <input
                  id="goal-target"
                  type="number"
                  min="1"
                  step="0.01"
                  className="ed-input tabular-nums"
                  placeholder="10000"
                  value={goalForm.targetAmount}
                  onChange={(e) => setGoalForm({ ...goalForm, targetAmount: e.target.value })}
                  required
                />
              </div>
              <div className="col-6 col-md-2">
                <label className="ed-label" htmlFor="goal-current">
                  Saved So Far ($)
                </label>
                <input
                  id="goal-current"
                  type="number"
                  min="0"
                  step="0.01"
                  className="ed-input tabular-nums"
                  placeholder="0"
                  value={goalForm.currentAmount}
                  onChange={(e) => setGoalForm({ ...goalForm, currentAmount: e.target.value })}
                />
              </div>
              <div className="col-6 col-md-2">
                <label className="ed-label" htmlFor="goal-date">
                  Target Date
                </label>
                <input
                  id="goal-date"
                  type="date"
                  className="ed-input tabular-nums"
                  value={goalForm.targetDate}
                  onChange={(e) => setGoalForm({ ...goalForm, targetDate: e.target.value })}
                />
              </div>
              <div className="col-6 col-md-2">
                <button type="submit" className="ed-btn ed-btn-primary w-100" disabled={savingGoal}>
                  <Plus size={14} />
                  {savingGoal ? "Saving..." : "Add Goal"}
                </button>
              </div>
            </form>
          </div>

          {loadingGoals ? (
            <div className="ed-card p-5 text-center" style={{ color: "var(--text-muted)" }}>
              Loading goals...
            </div>
          ) : goals.length === 0 ? (
            <div className="ed-card p-5 text-center" style={{ color: "var(--text-muted)" }}>
              No savings goals yet. Add your first target above.
            </div>
          ) : (
            <>
              {activeGoals.length > 0 && (
                <div className="mb-4">
                  <div className="ed-section-label mb-2">Active Goals ({activeGoals.length})</div>
                  <div className="row g-3">
                    {activeGoals.map((goal) => {
                      const target = parseFloat(goal.targetAmount) || 0;
                      const current = parseFloat(goal.currentAmount) || 0;
                      const pct = target > 0 ? Math.min(100, (current / target) * 100) : 0;
                      const remaining = Math.max(0, target - current);

                      return (
                        <div key={goal.id} className="col-md-6">
                          <div className="ed-card p-3 p-md-4 h-100 d-flex flex-column justify-content-between">
                            <div>
                              <div className="d-flex justify-content-between align-items-start gap-2 mb-2">
                                <div>
                                  <h3 style={{ fontSize: "16px", fontWeight: 600, margin: 0 }}>{goal.text}</h3>
                                  <div style={{ fontSize: "12px", color: "var(--text-muted)", marginTop: "2px" }}>
                                    {goal.targetDate
                                      ? `Target date: ${formatLocalDate(goal.targetDate)}`
                                      : goal.timeframe || "Ongoing"}
                                  </div>
                                </div>
                                <div className="d-flex gap-1">
                                  <button
                                    type="button"
                                    className="ed-btn ed-btn-ghost ed-btn-sm"
                                    onClick={() => handleCompleteGoal(goal.id)}
                                    title="Mark complete"
                                  >
                                    <Check size={14} />
                                  </button>
                                  <button
                                    type="button"
                                    className="ed-btn ed-btn-ghost ed-btn-sm"
                                    style={{ color: "var(--negative)" }}
                                    onClick={() => handleDeleteGoal(goal.id)}
                                    title="Delete goal"
                                  >
                                    <Trash2 size={14} />
                                  </button>
                                </div>
                              </div>

                              {target > 0 && (
                                <div className="my-3">
                                  <div className="d-flex justify-content-between mb-1 tabular-nums" style={{ fontSize: "13px" }}>
                                    <span style={{ fontWeight: 600 }}>
                                      ${current.toFixed(2)}{" "}
                                      <span style={{ color: "var(--text-muted)", fontWeight: 400 }}>
                                        of ${target.toFixed(2)}
                                      </span>
                                    </span>
                                    <span style={{ color: "var(--accent)", fontWeight: 600 }}>
                                      {pct.toFixed(0)}%
                                    </span>
                                  </div>
                                  <div className="ed-progress-track">
                                    <div
                                      className="ed-progress-fill"
                                      style={{ width: `${pct}%`, backgroundColor: "var(--accent)" }}
                                    />
                                  </div>
                                  <div className="tabular-nums mt-1" style={{ fontSize: "11.5px", color: "var(--text-muted)" }}>
                                    ${remaining.toFixed(2)} remaining
                                  </div>
                                </div>
                              )}
                            </div>

                            {target > 0 && (
                              <div className="d-flex gap-2 pt-2 mt-2" style={{ borderTop: "1px solid var(--border-subtle)" }}>
                                <input
                                  type="number"
                                  min="1"
                                  step="0.01"
                                  className="ed-input tabular-nums"
                                  placeholder="Add amount ($)"
                                  value={contributionInputs[goal.id] || ""}
                                  onChange={(e) =>
                                    setContributionInputs((prev) => ({
                                      ...prev,
                                      [goal.id]: e.target.value,
                                    }))
                                  }
                                />
                                <button
                                  type="button"
                                  className="ed-btn ed-btn-primary"
                                  onClick={() => handleContribute(goal.id)}
                                  disabled={!contributionInputs[goal.id]}
                                  style={{ whiteSpace: "nowrap" }}
                                >
                                  <DollarSign size={14} />
                                  Contribute
                                </button>
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {completedGoals.length > 0 && (
                <div>
                  <div className="ed-section-label mb-2">Completed ({completedGoals.length})</div>
                  <div className="row g-3">
                    {completedGoals.map((goal) => (
                      <div key={goal.id} className="col-md-6">
                        <div className="ed-card p-3 d-flex justify-content-between align-items-center">
                          <div>
                            <div className="d-flex align-items-center gap-2">
                              <span style={{ fontWeight: 600, fontSize: "14.5px" }}>{goal.text}</span>
                              <span className="ed-badge ed-badge-positive">Completed</span>
                            </div>
                            <div style={{ fontSize: "12px", color: "var(--text-muted)", marginTop: "2px" }}>
                              {goal.targetAmount ? `$${Number(goal.targetAmount).toFixed(2)} goal` : ""}
                              {goal.completedAt ? ` · Finished ${formatLocalDate(goal.completedAt)}` : ""}
                            </div>
                          </div>
                          <button
                            type="button"
                            className="ed-btn ed-btn-ghost ed-btn-sm"
                            style={{ color: "var(--negative)" }}
                            onClick={() => handleDeleteGoal(goal.id)}
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* INVESTMENTS TAB */}
      {activeTab === "investments" && (
        <div className="row g-3">
          <div className="col-lg-4">
            <div className="ed-card p-3 p-md-4 h-100">
              <div className="ed-section-label mb-1">Parameters</div>
              <h2 style={{ fontSize: "15px", fontWeight: 600, marginBottom: "16px" }}>
                Compound Growth Planner
              </h2>

              <div className="mb-3">
                <label className="ed-label" htmlFor="inv-initial">
                  Initial Investment ($)
                </label>
                <input
                  id="inv-initial"
                  type="number"
                  min="0"
                  step="100"
                  className="ed-input tabular-nums"
                  value={initialInvestment}
                  onChange={(e) => setInitialInvestment(e.target.value)}
                />
              </div>

              <div className="mb-3">
                <label className="ed-label" htmlFor="inv-monthly">
                  Monthly Contribution ($)
                </label>
                <input
                  id="inv-monthly"
                  type="number"
                  min="0"
                  step="50"
                  className="ed-input tabular-nums"
                  value={monthlyContribution}
                  onChange={(e) => setMonthlyContribution(e.target.value)}
                />
              </div>

              <div className="row g-2">
                <div className="col-6">
                  <label className="ed-label" htmlFor="inv-rate">
                    Annual Return (%)
                  </label>
                  <input
                    id="inv-rate"
                    type="number"
                    min="0"
                    max="30"
                    step="0.5"
                    className="ed-input tabular-nums"
                    value={annualReturn}
                    onChange={(e) => setAnnualReturn(e.target.value)}
                  />
                </div>
                <div className="col-6">
                  <label className="ed-label" htmlFor="inv-years">
                    Years
                  </label>
                  <input
                    id="inv-years"
                    type="number"
                    min="1"
                    max="60"
                    className="ed-input tabular-nums"
                    value={years}
                    onChange={(e) => setYears(e.target.value)}
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="col-lg-8">
            <div className="ed-card p-3 p-md-4 h-100">
              <div className="row g-2 mb-4">
                <div className="col-4">
                  <div className="ed-section-label">Projected Value</div>
                  <div className="tabular-nums" style={{ fontSize: "22px", fontWeight: 700, color: "var(--positive)" }}>
                    ${investmentProjection.finalValue.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </div>
                </div>
                <div className="col-4">
                  <div className="ed-section-label">Total Contributed</div>
                  <div className="tabular-nums" style={{ fontSize: "22px", fontWeight: 700 }}>
                    ${investmentProjection.totalContributed.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </div>
                </div>
                <div className="col-4">
                  <div className="ed-section-label">Compound Growth</div>
                  <div className="tabular-nums" style={{ fontSize: "22px", fontWeight: 700, color: "var(--info)" }}>
                    +${investmentProjection.totalGrowth.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </div>
                </div>
              </div>

              {investmentProjection.series.length > 1 ? (
                <ResponsiveContainer width="100%" height={260}>
                  <LineChart data={investmentProjection.series}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" vertical={false} />
                    <XAxis dataKey="year" stroke="var(--text-muted)" fontSize={12} tickFormatter={(v) => `Yr ${v}`} />
                    <YAxis stroke="var(--text-muted)" fontSize={12} tickFormatter={(v) => `$${Math.round(v / 1000)}k`} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "var(--bg-surface)",
                        border: "1px solid var(--border-strong)",
                        borderRadius: "8px",
                        color: "var(--text-primary)",
                        fontSize: "13px",
                      }}
                    />
                    <Line type="monotone" dataKey="balance" name="Projected Balance" stroke="#10b981" strokeWidth={2} dot={false} />
                    <Line type="monotone" dataKey="contributed" name="Principal Contributed" stroke="#6b7280" strokeWidth={1.5} strokeDasharray="4 4" dot={false} />
                  </LineChart>
                </ResponsiveContainer>
              ) : (
                <div className="py-5 text-center" style={{ color: "var(--text-muted)" }}>
                  Enter a horizon of 1 or more years to project growth.
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
