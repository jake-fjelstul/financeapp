import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
};

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function getPlaidBaseUrl(env: string) {
  switch ((env || "sandbox").toLowerCase()) {
    case "production":
      return "https://production.plaid.com";
    case "development":
      return "https://development.plaid.com";
    default:
      return "https://sandbox.plaid.com";
  }
}

function mapPlaidAccountType(type: string, subtype: string) {
  const t = (type || "").toLowerCase();
  const s = (subtype || "").toLowerCase();
  if (t === "credit") return "CREDIT";
  if (t === "investment" || t === "brokerage") return "INVESTMENT";
  if (s.includes("saving") || s.includes("money market")) return "SAVINGS";
  return "CHECKING";
}

function formatPlaidCategory(raw: string) {
  const lower = (raw || "").replace(/_/g, " ").toLowerCase();
  if (lower.includes("food") || lower.includes("drink")) return "Food";
  if (lower.includes("grocer")) return "Groceries";
  if (lower.includes("travel")) return "Travel";
  if (lower.includes("transport")) return "Transport";
  if (lower.includes("rent") || lower.includes("utilities")) return "Utilities";
  if (lower.includes("entertainment")) return "Entertainment";
  if (lower.includes("income")) return "Salary";
  const first = lower.split(" ")[0];
  return first ? first.charAt(0).toUpperCase() + first.slice(1) : "Uncategorized";
}

async function postPlaid(baseUrl: string, path: string, body: Record<string, unknown>) {
  const resp = await fetch(`${baseUrl}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await resp.json();
  if (!resp.ok) {
    throw new Error(data?.error_message || `Plaid error (${resp.status})`);
  }
  return data;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
    const plaidClientId = (Deno.env.get("PLAID_CLIENT_ID") ?? "").trim();
    const plaidSecret = (Deno.env.get("PLAID_SECRET") ?? "").trim();
    const plaidEnv = (Deno.env.get("PLAID_ENV") ?? "sandbox").trim().toLowerCase();

    const authHeader = req.headers.get("Authorization") ?? "";
    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: userData, error: userErr } = await userClient.auth.getUser();
    if (userErr || !userData?.user) {
      return jsonResponse({ error: "Unauthorized" }, 401);
    }

    const user = userData.user;
    const adminClient = createClient(supabaseUrl, serviceRoleKey);
    const isConfigured = Boolean(plaidClientId && plaidSecret);
    const baseUrl = getPlaidBaseUrl(plaidEnv);

    const payload = req.method === "GET" ? {} : await req.json().catch(() => ({}));
    const action = payload.action || "status";

    if (action === "status") {
      const { data: connections, error } = await adminClient
        .from("plaid_connections")
        .select("id, item_id, institution_name, institution_id, last_synced_at, demo_mode, created_at")
        .eq("user_id", user.id)
        .order("id", { ascending: false });
      if (error) throw error;

      return jsonResponse({
        configured: isConfigured,
        env: plaidEnv,
        connections: (connections || []).map((c) => ({
          id: c.id,
          itemId: c.item_id,
          institutionName: c.institution_name,
          institutionId: c.institution_id,
          lastSyncedAt: c.last_synced_at,
          demoMode: c.demo_mode,
          createdAt: c.created_at,
        })),
      });
    }

    if (action === "create-link-token") {
      if (!isConfigured) {
        return jsonResponse({
          linkToken: `demo-link-token-${crypto.randomUUID()}`,
          demoMode: true,
        });
      }
      const data = await postPlaid(baseUrl, "/link/token/create", {
        client_id: plaidClientId,
        secret: plaidSecret,
        client_name: "Ledger Personal Finance",
        country_codes: ["US"],
        language: "en",
        products: ["transactions"],
        user: { client_user_id: user.id },
      });
      return jsonResponse({ linkToken: data.link_token, demoMode: false });
    }

    if (action === "exchange-token") {
      const publicToken = String(payload.publicToken || "");
      const institutionName = String(payload.institutionName || "Connected Bank").trim() || "Connected Bank";
      const institutionId = String(payload.institutionId || "");
      const useDemo = !isConfigured || !publicToken || publicToken.startsWith("demo-") || payload.demoMode === "true";

      let itemId = `demo-item-${crypto.randomUUID()}`;
      let accessToken = `demo-access-${crypto.randomUUID()}`;

      if (!useDemo) {
        const exchange = await postPlaid(baseUrl, "/item/public_token/exchange", {
          client_id: plaidClientId,
          secret: plaidSecret,
          public_token: publicToken,
        });
        itemId = exchange.item_id;
        accessToken = exchange.access_token;
      }

      const { data: conn, error: connErr } = await adminClient
        .from("plaid_connections")
        .insert({
          user_id: user.id,
          item_id: itemId,
          institution_name: institutionName,
          institution_id: institutionId,
          demo_mode: useDemo,
        })
        .select()
        .single();
      if (connErr) throw connErr;

      const { error: secErr } = await adminClient
        .from("plaid_secrets")
        .insert({ connection_id: conn.id, access_token: accessToken });
      if (secErr) throw secErr;

      const syncStats = await syncConnection(adminClient, conn, accessToken, user.id, {
        isConfigured,
        baseUrl,
        plaidClientId,
        plaidSecret,
      });

      return jsonResponse({
        connectionId: conn.id,
        institutionName: conn.institution_name,
        demoMode: useDemo,
        ...syncStats,
      });
    }

    if (action === "sync") {
      const connectionId = Number(payload.connectionId);
      const { data: conn, error: connErr } = await adminClient
        .from("plaid_connections")
        .select("*")
        .eq("id", connectionId)
        .eq("user_id", user.id)
        .single();
      if (connErr || !conn) return jsonResponse({ error: "Connection not found" }, 404);

      const { data: secretRow } = await adminClient
        .from("plaid_secrets")
        .select("access_token")
        .eq("connection_id", conn.id)
        .single();

      const syncStats = await syncConnection(adminClient, conn, secretRow?.access_token || "", user.id, {
        isConfigured,
        baseUrl,
        plaidClientId,
        plaidSecret,
      });

      return jsonResponse(syncStats);
    }

    if (action === "disconnect") {
      const connectionId = Number(payload.connectionId);
      const { data: conn, error: connErr } = await adminClient
        .from("plaid_connections")
        .select("*")
        .eq("id", connectionId)
        .eq("user_id", user.id)
        .single();
      if (connErr || !conn) return jsonResponse({ error: "Connection not found" }, 404);

      if (!conn.demo_mode && isConfigured) {
        const { data: secretRow } = await adminClient
          .from("plaid_secrets")
          .select("access_token")
          .eq("connection_id", conn.id)
          .single();
        if (secretRow?.access_token) {
          await postPlaid(baseUrl, "/item/remove", {
            client_id: plaidClientId,
            secret: plaidSecret,
            access_token: secretRow.access_token,
          }).catch(() => {});
        }
      }

      await adminClient.from("plaid_connections").delete().eq("id", conn.id).eq("user_id", user.id);
      return jsonResponse({ message: "Bank disconnected" });
    }

    return jsonResponse({ error: "Unknown action" }, 400);
  } catch (err) {
    return jsonResponse({ error: err instanceof Error ? err.message : "Server error" }, 400);
  }
});

async function syncConnection(
  adminClient: ReturnType<typeof createClient>,
  conn: Record<string, unknown>,
  accessToken: string,
  userId: string,
  cfg: { isConfigured: boolean; baseUrl: string; plaidClientId: string; plaidSecret: string }
) {
  if (conn.demo_mode || !cfg.isConfigured) {
    return syncDemo(adminClient, conn, userId);
  }

  const accountsResp = await postPlaid(cfg.baseUrl, "/accounts/get", {
    client_id: cfg.plaidClientId,
    secret: cfg.plaidSecret,
    access_token: accessToken,
  });

  const plaidAccNames: Record<string, string> = {};
  for (const acc of accountsResp.accounts || []) {
    const accName = `${conn.institution_name} ${acc.name || "Bank Account"}`;
    const mappedType = mapPlaidAccountType(acc.type, acc.subtype);
    const rawBal = Number(acc.balances?.current || 0);
    const startingBalance = mappedType === "CREDIT" ? -Math.abs(rawBal) : rawBal;
    plaidAccNames[acc.account_id] = accName;

    await adminClient
      .from("accounts")
      .upsert(
        { user_id: userId, name: accName, type: mappedType, starting_balance: startingBalance },
        { onConflict: "user_id,lower(name)", ignoreDuplicates: true }
      );
  }

  let cursor = (conn.sync_cursor as string | null) || null;
  let hasMore = true;
  let added = 0;
  let modified = 0;
  let removed = 0;

  while (hasMore) {
    const body: Record<string, unknown> = {
      client_id: cfg.plaidClientId,
      secret: cfg.plaidSecret,
      access_token: accessToken,
      count: 100,
    };
    if (cursor) body.cursor = cursor;

    const syncResp = await postPlaid(cfg.baseUrl, "/transactions/sync", body);

    for (const tx of syncResp.added || []) {
      const rawAmt = Number(tx.amount || 0);
      const row = {
        user_id: userId,
        title: tx.merchant_name || tx.name || "Bank Transaction",
        amount: Math.abs(rawAmt),
        type: rawAmt < 0 ? "income" : "expense",
        category: tx.personal_finance_category?.primary
          ? formatPlaidCategory(tx.personal_finance_category.primary)
          : tx.category?.[0] || "Uncategorized",
        account: plaidAccNames[tx.account_id] || "Checking",
        date: tx.date || new Date().toISOString().split("T")[0],
        notes: "Synced via Plaid",
        external_id: tx.transaction_id,
      };
      const { error } = await adminClient
        .from("transactions")
        .upsert(row, { onConflict: "user_id,external_id", ignoreDuplicates: true });
      if (!error) added++;
    }

    for (const tx of syncResp.modified || []) {
      const rawAmt = Number(tx.amount || 0);
      await adminClient
        .from("transactions")
        .update({
          title: tx.merchant_name || tx.name || "Bank Transaction",
          amount: Math.abs(rawAmt),
          type: rawAmt < 0 ? "income" : "expense",
          date: tx.date,
        })
        .eq("user_id", userId)
        .eq("external_id", tx.transaction_id);
      modified++;
    }

    for (const rem of syncResp.removed || []) {
      await adminClient
        .from("transactions")
        .delete()
        .eq("user_id", userId)
        .eq("external_id", rem.transaction_id);
      removed++;
    }

    cursor = syncResp.next_cursor || cursor;
    hasMore = Boolean(syncResp.has_more);
  }

  await adminClient
    .from("plaid_connections")
    .update({ sync_cursor: cursor, last_synced_at: new Date().toISOString() })
    .eq("id", conn.id);

  return { added, modified, removed };
}

async function syncDemo(
  adminClient: ReturnType<typeof createClient>,
  conn: Record<string, unknown>,
  userId: string
) {
  const inst = String(conn.institution_name || "Chase");
  const checkingName = `${inst} Checking`;
  const cardName = `${inst} Credit Card`;

  for (const acc of [
    { user_id: userId, name: checkingName, type: "CHECKING", starting_balance: 3250 },
    { user_id: userId, name: cardName, type: "CREDIT", starting_balance: 0 },
  ]) {
    const { data: existing } = await adminClient
      .from("accounts")
      .select("id")
      .eq("user_id", userId)
      .ilike("name", acc.name)
      .maybeSingle();
    if (!existing) {
      await adminClient.from("accounts").insert(acc);
    }
  }

  const daysAgo = (n: number) => {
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
    const { data: existing } = await adminClient
      .from("transactions")
      .select("id")
      .eq("user_id", userId)
      .eq("external_id", extId)
      .maybeSingle();

    if (!existing) {
      await adminClient.from("transactions").insert({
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

  await adminClient
    .from("plaid_connections")
    .update({ last_synced_at: new Date().toISOString() })
    .eq("id", conn.id);

  return { added, modified: 0, removed: 0 };
}
