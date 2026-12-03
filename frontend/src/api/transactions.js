import { requireSupabase } from "../supabaseClient";
import { ensureAccountExistsByName } from "./accounts";
import { getTodayIsoDate } from "../utils/dateUtils";

function toError(err, fallback = "Transaction request failed") {
  const error = new Error(err?.message || fallback);
  error.response = { data: { error: err?.message || fallback } };
  return error;
}

function mapTxFromDb(row) {
  if (!row) return null;
  return {
    id: row.id,
    title: row.title,
    amount: Number(row.amount || 0),
    type: row.type,
    category: row.category,
    account: row.account,
    toAccount: row.to_account || null,
    date: row.date,
    notes: row.notes || "",
    isRecurring: Boolean(row.is_recurring),
    recurringFrequency: row.recurring_frequency || null,
    externalId: row.external_id || null,
  };
}

function normalizePayload(tx, userId) {
  const type = String(tx.type || "expense").trim().toLowerCase();
  const amount = Number(tx.amount);
  if (!Number.isFinite(amount) || amount < 0) {
    throw toError({ message: "Amount must be a valid number" });
  }
  const account = String(tx.account || "").trim();
  if (!account) {
    throw toError({ message: "Account is required" });
  }

  let toAccount = null;
  if (type === "transfer" && tx.toAccount && tx.toAccount.trim()) {
    if (tx.toAccount.trim().toLowerCase() === account.toLowerCase()) {
      throw toError({ message: "Destination account must differ from source account" });
    }
    toAccount = tx.toAccount.trim();
  }

  const isRecurring = Boolean(tx.isRecurring);
  const recurringFrequency = isRecurring
    ? String(tx.recurringFrequency || "MONTHLY").toUpperCase()
    : null;

  return {
    user_id: userId,
    title: tx.title && tx.title.trim() ? tx.title.trim() : "Untitled",
    amount,
    type,
    category:
      tx.category && tx.category.trim()
        ? tx.category.trim()
        : type === "transfer"
        ? "Transfer"
        : "Uncategorized",
    account,
    to_account: toAccount,
    date: tx.date || getTodayIsoDate(),
    notes: tx.notes ? tx.notes.trim() : "",
    is_recurring: isRecurring,
    recurring_frequency: recurringFrequency,
  };
}

async function getCurrentUserId() {
  const supabase = requireSupabase();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data?.user) throw toError(error || { message: "Not authenticated" });
  return data.user.id;
}

export const getAllTransactions = async () => {
  const supabase = requireSupabase();
  const userId = await getCurrentUserId();
  const { data, error } = await supabase
    .from("transactions")
    .select("*")
    .eq("user_id", userId)
    .order("date", { ascending: false })
    .order("id", { ascending: false });

  if (error) throw toError(error);
  return { data: (data || []).map(mapTxFromDb) };
};

export const addTransaction = async (transaction) => {
  const supabase = requireSupabase();
  const userId = await getCurrentUserId();
  const row = normalizePayload(transaction, userId);

  await ensureAccountExistsByName(row.account);
  if (row.to_account) await ensureAccountExistsByName(row.to_account);

  const { data, error } = await supabase
    .from("transactions")
    .insert(row)
    .select()
    .single();

  if (error) throw toError(error);
  return { data: mapTxFromDb(data) };
};

export const updateTransaction = async (id, transaction) => {
  const supabase = requireSupabase();
  const userId = await getCurrentUserId();
  const row = normalizePayload(transaction, userId);
  delete row.user_id;

  await ensureAccountExistsByName(row.account);
  if (row.to_account) await ensureAccountExistsByName(row.to_account);

  const { data, error } = await supabase
    .from("transactions")
    .update(row)
    .eq("id", id)
    .eq("user_id", userId)
    .select()
    .single();

  if (error) throw toError(error);
  return { data: mapTxFromDb(data) };
};

export const deleteTransaction = async (id) => {
  const supabase = requireSupabase();
  const userId = await getCurrentUserId();
  const { error } = await supabase
    .from("transactions")
    .delete()
    .eq("id", id)
    .eq("user_id", userId);

  if (error) throw toError(error);
  return { data: { message: "Transaction deleted" } };
};

export const bulkDeleteTransactions = async (ids) => {
  if (!ids || ids.length === 0) return { data: { deleted: 0 } };
  const supabase = requireSupabase();
  const userId = await getCurrentUserId();
  const { error } = await supabase
    .from("transactions")
    .delete()
    .in("id", ids)
    .eq("user_id", userId);

  if (error) throw toError(error);
  return { data: { deleted: ids.length } };
};

export const bulkUpdateTransactions = async (ids, updates) => {
  if (!ids || ids.length === 0) return { data: { updated: 0 } };
  const supabase = requireSupabase();
  const userId = await getCurrentUserId();

  const patch = {};
  if (typeof updates.category === "string" && updates.category.trim()) {
    patch.category = updates.category.trim();
  }
  if (typeof updates.account === "string" && updates.account.trim()) {
    patch.account = updates.account.trim();
    await ensureAccountExistsByName(patch.account);
  }
  if (typeof updates.type === "string" && ["income", "expense"].includes(updates.type.toLowerCase())) {
    patch.type = updates.type.toLowerCase();
    patch.to_account = null;
  }
  if (typeof updates.isRecurring === "boolean") {
    patch.is_recurring = updates.isRecurring;
    patch.recurring_frequency = updates.isRecurring
      ? String(updates.recurringFrequency || "MONTHLY").toUpperCase()
      : null;
  }

  const { error } = await supabase
    .from("transactions")
    .update(patch)
    .in("id", ids)
    .eq("user_id", userId);

  if (error) throw toError(error);
  return { data: { updated: ids.length } };
};

export const importBatchTransactions = async (transactions, skipDuplicates = true) => {
  const supabase = requireSupabase();
  const userId = await getCurrentUserId();

  const seenFingerprints = new Set();
  if (skipDuplicates) {
    const { data: existing } = await supabase
      .from("transactions")
      .select("date, amount, type, title")
      .eq("user_id", userId);
    for (const ex of existing || []) {
      const fp = `${ex.date}|${Math.round(Number(ex.amount || 0) * 100)}|${(ex.type || "").toLowerCase()}|${(ex.title || "").trim().toLowerCase()}`;
      seenFingerprints.add(fp);
    }
  }

  const toInsert = [];
  const accountSet = new Set();
  let skippedDuplicates = 0;

  for (const tx of transactions || []) {
    const row = normalizePayload(tx, userId);
    const fp = `${row.date}|${Math.round(row.amount * 100)}|${row.type}|${row.title.toLowerCase()}`;
    if (skipDuplicates && seenFingerprints.has(fp)) {
      skippedDuplicates++;
      continue;
    }
    seenFingerprints.add(fp);
    accountSet.add(row.account);
    if (row.to_account) accountSet.add(row.to_account);
    toInsert.push(row);
  }

  for (const accName of accountSet) {
    await ensureAccountExistsByName(accName);
  }

  if (toInsert.length > 0) {
    const { error } = await supabase.from("transactions").insert(toInsert);
    if (error) throw toError(error);
  }

  let details = `${toInsert.length} transaction(s) imported.`;
  if (skippedDuplicates > 0) {
    details += ` ${skippedDuplicates} duplicate(s) skipped.`;
  }

  return {
    data: {
      imported: toInsert.length,
      skippedDuplicates,
      message: "Imported successfully",
      details,
    },
  };
};

export const exportTransactions = async () => getAllTransactions();
