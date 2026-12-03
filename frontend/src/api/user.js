import { requireSupabase } from "../supabaseClient";

function toError(err, fallback = "Profile request failed") {
  const error = new Error(err?.message || fallback);
  error.response = { data: { error: err?.message || fallback } };
  return error;
}

export const getProfile = async () => {
  const supabase = requireSupabase();
  const { data: authData, error: authErr } = await supabase.auth.getUser();
  if (authErr || !authData?.user) throw toError(authErr || { message: "Not authenticated" });

  const user = authData.user;
  const { data: row, error } = await supabase
    .from("profiles")
    .select("email, first_name, last_name")
    .eq("id", user.id)
    .maybeSingle();

  if (error) throw toError(error);

  const meta = user.user_metadata || {};
  return {
    data: {
      email: row?.email || user.email || "",
      firstName: row?.first_name || meta.first_name || meta.given_name || "",
      lastName: row?.last_name || meta.last_name || meta.family_name || "",
    },
  };
};

export const updateProfile = async (payload) => {
  const supabase = requireSupabase();
  const { data: authData, error: authErr } = await supabase.auth.getUser();
  if (authErr || !authData?.user) throw toError(authErr || { message: "Not authenticated" });

  const user = authData.user;
  const firstName = (payload?.firstName || "").trim();
  const lastName = (payload?.lastName || "").trim();

  if (!firstName) {
    throw toError({ message: "First name cannot be empty" });
  }

  const { data, error } = await supabase
    .from("profiles")
    .upsert({
      id: user.id,
      email: user.email,
      first_name: firstName,
      last_name: lastName,
      updated_at: new Date().toISOString(),
    })
    .select()
    .single();

  if (error) throw toError(error);

  await supabase.auth.updateUser({
    data: { first_name: firstName, last_name: lastName },
  });

  return {
    data: {
      email: data.email || user.email,
      firstName: data.first_name || "",
      lastName: data.last_name || "",
    },
  };
};
