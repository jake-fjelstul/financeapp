import { requireSupabase } from "../supabaseClient";

function toError(err, fallback = "Budget request failed") {
  const error = new Error(err?.message || fallback);
  error.response = { data: { error: err?.message || fallback } };
  return error;
}

async function getCurrentUserId() {
  const supabase = requireSupabase();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data?.user) throw toError(error || { message: "Not authenticated" });
  return data.user.id;
}

export const getAllBudgets = async () => {
  const supabase = requireSupabase();
  const userId = await getCurrentUserId();
  const { data, error } = await supabase
    .from("budgets")
    .select("*")
    .eq("user_id", userId);

  if (error) throw toError(error);

  const map = {};
  for (const b of data || []) {
    map[b.month_key] = {
      id: b.id,
      monthKey: b.month_key,
      expectedIncome: Number(b.expected_income || 0),
      categories: b.categories || {},
    };
  }
  return { data: map };
};

export const upsertBudget = async (monthKey, payload) => {
  const supabase = requireSupabase();
  const userId = await getCurrentUserId();

  const { data, error } = await supabase
    .from("budgets")
    .upsert(
      {
        user_id: userId,
        month_key: monthKey,
        expected_income: Math.max(0, Number(payload?.expectedIncome || 0)),
        categories: payload?.categories || {},
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id,month_key" }
    )
    .select()
    .single();

  if (error) throw toError(error);

  return {
    data: {
      id: data.id,
      monthKey: data.month_key,
      expectedIncome: Number(data.expected_income || 0),
      categories: data.categories || {},
    },
  };
};
