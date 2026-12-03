import { requireSupabase } from "../supabaseClient";
import { getTodayIsoDate } from "../utils/dateUtils";

function toError(err, fallback = "Goal request failed") {
  const error = new Error(err?.message || fallback);
  error.response = { data: { error: err?.message || fallback } };
  return error;
}

function mapGoalFromDb(row) {
  if (!row) return null;
  return {
    id: row.id,
    text: row.text,
    steps: row.steps || null,
    timeframe: row.timeframe || null,
    targetAmount: row.target_amount !== null && row.target_amount !== undefined ? Number(row.target_amount) : null,
    currentAmount: Number(row.current_amount || 0),
    targetDate: row.target_date || null,
    createdAt: row.created_at,
    completed: Boolean(row.completed),
    completedAt: row.completed_at || null,
  };
}

async function getCurrentUserId() {
  const supabase = requireSupabase();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data?.user) throw toError(error || { message: "Not authenticated" });
  return data.user.id;
}

export const getAllGoals = async () => {
  const supabase = requireSupabase();
  const userId = await getCurrentUserId();
  const { data, error } = await supabase
    .from("goals")
    .select("*")
    .eq("user_id", userId)
    .order("id", { ascending: false });

  if (error) throw toError(error);
  return { data: (data || []).map(mapGoalFromDb) };
};

export const addGoal = async (goal) => {
  const supabase = requireSupabase();
  const userId = await getCurrentUserId();

  const targetAmount =
    goal.targetAmount !== null && goal.targetAmount !== undefined && Number(goal.targetAmount) > 0
      ? Number(goal.targetAmount)
      : null;
  const currentAmount = Math.max(0, Number(goal.currentAmount || 0));
  const autoDone = Boolean(goal.completed) || (targetAmount !== null && currentAmount >= targetAmount);

  const { data, error } = await supabase
    .from("goals")
    .insert({
      user_id: userId,
      text: String(goal.text || "").trim(),
      steps: goal.steps || null,
      timeframe: goal.timeframe || null,
      target_amount: targetAmount,
      current_amount: currentAmount,
      target_date: goal.targetDate || null,
      completed: autoDone,
      completed_at: autoDone ? getTodayIsoDate() : null,
    })
    .select()
    .single();

  if (error) throw toError(error);
  return { data: mapGoalFromDb(data) };
};

export const updateGoal = async (id, goal) => {
  const supabase = requireSupabase();
  const userId = await getCurrentUserId();

  const patch = {};
  if (goal.text !== undefined) patch.text = String(goal.text).trim();
  if (goal.timeframe !== undefined) patch.timeframe = goal.timeframe;
  if (goal.targetAmount !== undefined) patch.target_amount = goal.targetAmount;
  if (goal.currentAmount !== undefined) patch.current_amount = goal.currentAmount;
  if (goal.targetDate !== undefined) patch.target_date = goal.targetDate;
  if (goal.completed !== undefined) {
    patch.completed = Boolean(goal.completed);
    patch.completed_at = goal.completed ? getTodayIsoDate() : null;
  }

  const { data, error } = await supabase
    .from("goals")
    .update(patch)
    .eq("id", id)
    .eq("user_id", userId)
    .select()
    .single();

  if (error) throw toError(error);
  return { data: mapGoalFromDb(data) };
};

export const contributeToGoal = async (id, amount) => {
  const amt = Number(amount);
  if (!Number.isFinite(amt) || amt <= 0) {
    throw toError({ message: "Contribution amount must be positive" });
  }

  const supabase = requireSupabase();
  const userId = await getCurrentUserId();

  const { data: existing, error: fetchErr } = await supabase
    .from("goals")
    .select("*")
    .eq("id", id)
    .eq("user_id", userId)
    .single();
  if (fetchErr || !existing) throw toError(fetchErr || { message: "Goal not found" });

  const updatedAmount = Math.round((Number(existing.current_amount || 0) + amt) * 100) / 100;
  const target = existing.target_amount !== null ? Number(existing.target_amount) : null;
  const isNowComplete = Boolean(existing.completed) || (target !== null && target > 0 && updatedAmount >= target);

  const { data, error } = await supabase
    .from("goals")
    .update({
      current_amount: updatedAmount,
      completed: isNowComplete,
      completed_at: isNowComplete ? existing.completed_at || getTodayIsoDate() : null,
    })
    .eq("id", id)
    .eq("user_id", userId)
    .select()
    .single();

  if (error) throw toError(error);
  return { data: mapGoalFromDb(data) };
};

export const completeGoal = async (id) => updateGoal(id, { completed: true });

export const deleteGoal = async (id) => {
  const supabase = requireSupabase();
  const userId = await getCurrentUserId();
  const { error } = await supabase
    .from("goals")
    .delete()
    .eq("id", id)
    .eq("user_id", userId);

  if (error) throw toError(error);
  return { data: { message: "Goal deleted" } };
};
