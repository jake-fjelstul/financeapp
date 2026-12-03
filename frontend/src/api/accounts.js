import { requireSupabase } from "../supabaseClient";

function toError(err, fallback = "Account request failed") {
  const error = new Error(err?.message || fallback);
  error.response = { data: { error: err?.message || fallback } };
  return error;
}

function inferTypeFromName(name = "") {
  const lower = name.toLowerCase();
  if (lower.includes("saving") || lower.includes("hysa")) return "SAVINGS";
  if (lower.includes("invest") || lower.includes("brokerage") || lower.includes("401") || lower.includes("ira")) {
    return "INVESTMENT";
  }
  if (lower.includes("credit") || lower.includes("card") || lower.includes("amex") || lower.includes("visa")) {
    return "CREDIT";
  }
  if (lower.includes("cash") || lower.includes("wallet")) return "CASH";
  return "CHECKING";
}

async function getCurrentUserId() {
  const supabase = requireSupabase();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data?.user) throw toError(error || { message: "Not authenticated" });
  return data.user.id;
}

export async function ensureAccountExistsByName(name) {
  if (!name || !name.trim()) return;
  const supabase = requireSupabase();
  const userId = await getCurrentUserId();
  const trimmed = name.trim();

  const { data: existing } = await supabase
    .from("accounts")
    .select("id")
    .eq("user_id", userId)
    .ilike("name", trimmed)
    .maybeSingle();

  if (!existing) {
    await supabase.from("accounts").insert({
      user_id: userId,
      name: trimmed,
      type: inferTypeFromName(trimmed),
      starting_balance: 0,
    });
  }
}

export const getAccounts = async () => {
  const supabase = requireSupabase();
  const userId = await getCurrentUserId();

  let [{ data: accounts, error: accErr }, { data: transactions, error: txErr }] = await Promise.all([
    supabase.from("accounts").select("*").eq("user_id", userId).order("id", { ascending: true }),
    supabase.from("transactions").select("id, amount, type, account, to_account").eq("user_id", userId),
  ]);

  if (accErr) throw toError(accErr);
  if (txErr) throw toError(txErr);

  accounts = accounts || [];
  transactions = transactions || [];

  // Seed default accounts if empty
  if (accounts.length === 0) {
    const { data: seeded } = await supabase
      .from("accounts")
      .insert([
        { user_id: userId, name: "Checking", type: "CHECKING", starting_balance: 0 },
        { user_id: userId, name: "Savings", type: "SAVINGS", starting_balance: 0 },
        { user_id: userId, name: "Investing", type: "INVESTMENT", starting_balance: 0 },
      ])
      .select();
    accounts = seeded || [];
  }

  // Backfill any account names referenced in transactions
  const knownLower = new Set(accounts.map((a) => a.name.trim().toLowerCase()));
  for (const t of transactions) {
    for (const candidate of [t.account, t.to_account]) {
      if (candidate && candidate.trim() && !knownLower.has(candidate.trim().toLowerCase())) {
        const trimmed = candidate.trim();
        const { data: inserted } = await supabase
          .from("accounts")
          .insert({
            user_id: userId,
            name: trimmed,
            type: inferTypeFromName(trimmed),
            starting_balance: 0,
          })
          .select()
          .maybeSingle();
        if (inserted) {
          accounts.push(inserted);
          knownLower.add(trimmed.toLowerCase());
        }
      }
    }
  }

  const statsByName = {};
  const countsByName = {};

  for (const t of transactions) {
    const amt = Number(t.amount || 0);
    const type = (t.type || "").toLowerCase();
    const src = (t.account || "").trim().toLowerCase();
    const dst = (t.to_account || "").trim().toLowerCase();

    if (src) {
      if (!statsByName[src]) statsByName[src] = [0, 0, 0];
      countsByName[src] = (countsByName[src] || 0) + 1;
      if (type === "income") {
        statsByName[src][0] += amt;
        statsByName[src][1] += amt;
      } else if (type === "expense") {
        statsByName[src][0] -= amt;
        statsByName[src][2] += amt;
      } else if (type === "transfer" && dst) {
        statsByName[src][0] -= amt;
      }
    }

    if (type === "transfer" && dst) {
      if (!statsByName[dst]) statsByName[dst] = [0, 0, 0];
      countsByName[dst] = (countsByName[dst] || 0) + 1;
      statsByName[dst][0] += amt;
    }
  }

  const enriched = accounts.map((acc) => {
    const key = acc.name.trim().toLowerCase();
    const stats = statsByName[key] || [0, 0, 0];
    const startingBalance = Number(acc.starting_balance || 0);
    const balance = Math.round((startingBalance + stats[0]) * 100) / 100;
    return {
      id: acc.id,
      name: acc.name,
      type: acc.type,
      startingBalance,
      balance,
      totalIncome: Math.round(stats[1] * 100) / 100,
      totalExpenses: Math.round(stats[2] * 100) / 100,
      transactionCount: countsByName[key] || 0,
      archived: Boolean(acc.archived),
      createdAt: acc.created_at,
    };
  });

  return { data: enriched };
};

export const createAccount = async (account) => {
  const supabase = requireSupabase();
  const userId = await getCurrentUserId();
  const name = (account?.name || "").trim();
  if (!name) throw toError({ message: "Account name is required" });

  const { data, error } = await supabase
    .from("accounts")
    .insert({
      user_id: userId,
      name,
      type: (account.type || inferTypeFromName(name)).toUpperCase(),
      starting_balance: Number(account.startingBalance || 0),
    })
    .select()
    .single();

  if (error) {
    if (error.code === "23505") {
      throw toError({ message: "An account with this name already exists" });
    }
    throw toError(error);
  }
  return { data };
};

export const updateAccount = async (id, account) => {
  const supabase = requireSupabase();
  const { data, error } = await supabase.rpc("rename_user_account", {
    p_account_id: id,
    p_new_name: account.name ?? "",
    p_new_type: account.type ?? null,
    p_new_starting_balance:
      account.startingBalance !== undefined ? Number(account.startingBalance) : null,
    p_archived: account.archived !== undefined ? Boolean(account.archived) : null,
  });

  if (error) throw toError(error);
  return { data };
};

export const deleteAccount = async (id) => {
  const supabase = requireSupabase();
  const userId = await getCurrentUserId();

  const { data: acc, error: findErr } = await supabase
    .from("accounts")
    .select("id, name")
    .eq("id", id)
    .eq("user_id", userId)
    .single();
  if (findErr || !acc) throw toError(findErr || { message: "Account not found" });

  const { count } = await supabase
    .from("transactions")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .or(`account.ilike.${acc.name},to_account.ilike.${acc.name}`);

  if ((count || 0) > 0) {
    const { error: archErr } = await supabase
      .from("accounts")
      .update({ archived: true })
      .eq("id", id)
      .eq("user_id", userId);
    if (archErr) throw toError(archErr);
  } else {
    const { error: delErr } = await supabase
      .from("accounts")
      .delete()
      .eq("id", id)
      .eq("user_id", userId);
    if (delErr) throw toError(delErr);
  }

  return { data: { message: "Account removed" } };
};
