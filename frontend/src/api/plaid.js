import { requireSupabase } from "../supabaseClient";

function toError(err, fallback = "Bank sync request failed") {
  const error = new Error(err?.message || fallback);
  error.response = { data: { error: err?.message || fallback } };
  return error;
}

async function invokePlaidEdge(action, payload = {}) {
  const supabase = requireSupabase();
  const { data, error } = await supabase.functions.invoke("plaid", {
    body: { action, ...payload },
  });
  if (error) throw error;
  if (data?.error) throw new Error(data.error);
  return data;
}

async function getCurrentUserId() {
  const supabase = requireSupabase();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data?.user) throw toError(error || { message: "Not authenticated" });
  return data.user.id;
}

export const getPlaidStatus = async () => {
  try {
    const data = await invokePlaidEdge("status");
    return { data };
  } catch {
    // Fallback to querying plaid_connections table directly if Edge Function is not yet deployed
    const supabase = requireSupabase();
    const userId = await getCurrentUserId();
    const { data: rows } = await supabase
      .from("plaid_connections")
      .select("id, item_id, institution_name, institution_id, last_synced_at, demo_mode, created_at")
      .eq("user_id", userId)
      .order("id", { ascending: false });

    return {
      data: {
        configured: false,
        env: "sandbox",
        connections: (rows || []).map((c) => ({
          id: c.id,
          itemId: c.item_id,
          institutionName: c.institution_name,
          institutionId: c.institution_id,
          lastSyncedAt: c.last_synced_at,
          demoMode: Boolean(c.demo_mode),
          createdAt: c.created_at,
        })),
      },
    };
  }
};

export const createPlaidLinkToken = async () => {
  try {
    const data = await invokePlaidEdge("create-link-token");
    return { data };
  } catch {
    return {
      data: {
        linkToken: `demo-link-token-${Date.now()}`,
        demoMode: true,
      },
    };
  }
};

export const exchangePlaidToken = async (payload) => {
  try {
    const data = await invokePlaidEdge("exchange-token", payload);
    return { data };
  } catch (edgeErr) {
    if (payload?.demoMode !== "true") {
      throw toError(edgeErr, "Deploy the Supabase 'plaid' Edge Function to connect live Plaid institutions.");
    }

    // Local/Postgres Demo Sandbox fallback when Edge Function isn't deployed yet
    const supabase = requireSupabase();
    const userId = await getCurrentUserId();
    const inst = (payload?.institutionName || "Connected Bank").trim();

    const { data: conn, error: connErr } = await supabase
      .from("plaid_connections")
      .insert({
        user_id: userId,
        item_id: `demo-item-${Date.now()}`,
        institution_name: inst,
        institution_id: payload?.institutionId || "ins_demo",
        demo_mode: true,
      })
      .select()
      .single();

    if (connErr) throw toError(connErr);

    const syncRes = await runLocalDemoSync(conn, userId);
    return {
      data: {
        connectionId: conn.id,
        institutionName: inst,
        demoMode: true,
        ...syncRes,
      },
    };
  }
};

export const syncPlaidConnection = async (connectionId) => {
  try {
    const data = await invokePlaidEdge("sync", { connectionId });
    return { data };
  } catch (edgeErr) {
    const supabase = requireSupabase();
    const userId = await getCurrentUserId();
    const { data: conn } = await supabase
      .from("plaid_connections")
      .select("*")
      .eq("id", connectionId)
      .eq("user_id", userId)
      .single();

    if (!conn || !conn.demo_mode) {
      throw toError(edgeErr, "Sync failed. Ensure the Supabase 'plaid' Edge Function is deployed.");
    }

    const res = await runLocalDemoSync(conn, userId);
    return { data: res };
  }
};

export const disconnectPlaidConnection = async (connectionId) => {
  try {
    const data = await invokePlaidEdge("disconnect", { connectionId });
    return { data };
  } catch {
    const supabase = requireSupabase();
    const userId = await getCurrentUserId();
    const { error } = await supabase
      .from("plaid_connections")
      .delete()
      .eq("id", connectionId)
      .eq("user_id", userId);
    if (error) throw toError(error);
    return { data: { message: "Bank disconnected" } };
  }
};

async function runLocalDemoSync(conn, userId) {
  const supabase = requireSupabase();
  const inst = conn.institution_name || "Chase";
  const checkingName = `${inst} Checking`;
  const cardName = `${inst} Credit Card`;

  for (const acc of [
    { user_id: userId, name: checkingName, type: "CHECKING", starting_balance: 3250 },
    { user_id: userId, name: cardName, type: "CREDIT", starting_balance: 0 },
  ]) {
    const { data: existing } = await supabase
      .from("accounts")
      .select("id")
      .eq("user_id", userId)
      .ilike("name", acc.name)
      .maybeSingle();
    if (!existing) {
      await supabase.from("accounts").insert(acc);
    }
  }

  const daysAgo = (n) => {
    const d = new Date();
    d.setDate(d.getDate() - n);
    return d.toISOString().split("T")[0];
  };

  const seeds = [
    { key: "seed-1", date: daysAgo(28), title: "Payroll Direct Deposit", amount: 2850, type: "income", category: "Salary", account: checkingName, is_recurring: true, recurring_frequency: "BIWEEKLY" },
    { key: "seed-2", date: daysAgo(24), title: "Whole Foods Market", amount: 112.45, type: "expense", category: "Groceries", account: cardName, is_recurring: false },
    { key: "seed-3", date: daysAgo(21), title: "Con Edison Electric", amount: 86.2, type: "expense", category: "Utilities", account: checkingName, is_recurring: true, recurring_frequency: "MONTHLY" },
    { key: "seed-4", date: daysAgo(18), title: "Blue Bottle Coffee", amount: 6.75, type: "expense", category: "Food", account: cardName, is_recurring: false },
    { key: "seed-5", date: daysAgo(14), title: "Payroll Direct Deposit", amount: 2850, type: "income", category: "Salary", account: checkingName, is_recurring: true, recurring_frequency: "BIWEEKLY" },
    { key: "seed-6", date: daysAgo(11), title: "Trader Joe's", amount: 74.8, type: "expense", category: "Groceries", account: cardName, is_recurring: false },
    { key: "seed-7", date: daysAgo(7), title: "Spotify Premium", amount: 11.99, type: "expense", category: "Entertainment", account: cardName, is_recurring: true, recurring_frequency: "MONTHLY" },
    { key: "seed-8", date: daysAgo(4), title: "Uber Trip", amount: 24.3, type: "expense", category: "Transport", account: cardName, is_recurring: false },
    { key: "seed-9", date: daysAgo(1), title: "Sweetgreen", amount: 16.4, type: "expense", category: "Food", account: cardName, is_recurring: false },
  ];

  let added = 0;
  for (const s of seeds) {
    const extId = `demo-${conn.id}-${s.key}`;
    const { data: existing } = await supabase
      .from("transactions")
      .select("id")
      .eq("user_id", userId)
      .eq("external_id", extId)
      .maybeSingle();

    if (!existing) {
      await supabase.from("transactions").insert({
        user_id: userId,
        title: s.title,
        amount: s.amount,
        type: s.type,
        category: s.category,
        account: s.account,
        date: s.date,
        notes: `Synced from ${inst}`,
        is_recurring: s.is_recurring,
        recurring_frequency: s.recurring_frequency || null,
        external_id: extId,
      });
      added++;
    }
  }

  await supabase
    .from("plaid_connections")
    .update({ last_synced_at: new Date().toISOString() })
    .eq("id", conn.id);

  return { added, modified: 0, removed: 0 };
}
