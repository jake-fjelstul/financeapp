const getBudgetStorageKey = (email) =>
  email ? `budgets_${email.toLowerCase()}` : "budgets";

export function loadBudgetsForUser(email) {
  try {
    const scopedKey = getBudgetStorageKey(email);
    const scopedRaw = localStorage.getItem(scopedKey);
    if (scopedRaw) {
      return JSON.parse(scopedRaw) || {};
    }

    // Fallback to legacy unscoped key if present
    const legacyRaw = localStorage.getItem("budgets");
    if (legacyRaw) {
      return JSON.parse(legacyRaw) || {};
    }
  } catch (err) {
    console.error("Failed to parse saved budgets:", err);
  }
  return {};
}

export function saveBudgetsForUser(email, budgets) {
  try {
    const scopedKey = getBudgetStorageKey(email);
    localStorage.setItem(scopedKey, JSON.stringify(budgets || {}));
  } catch (err) {
    console.error("Failed to save budgets:", err);
  }
}
