import React, { createContext, useContext, useState, useEffect } from "react";
import { supabase, requireSupabase, isSupabaseConfigured } from "../supabaseClient";

const AuthContext = createContext();

function mapSessionUser(sessionUser, profileRow = null) {
  if (!sessionUser) return null;
  const meta = sessionUser.user_metadata || {};
  const fullName = meta.full_name || meta.name || "";
  const firstFromMeta =
    meta.first_name ||
    meta.firstName ||
    meta.given_name ||
    (fullName ? fullName.trim().split(/\s+/)[0] : "");
  const lastFromMeta = meta.last_name || meta.lastName || meta.family_name || "";

  return {
    id: sessionUser.id,
    email: sessionUser.email || "",
    firstName: (profileRow?.first_name ?? firstFromMeta ?? "").trim(),
    lastName: (profileRow?.last_name ?? lastFromMeta ?? "").trim(),
    avatarUrl: profileRow?.avatar_url || meta.avatar_url || "",
  };
}

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) {
      setUser(null);
      setLoading(false);
      return;
    }

    let mounted = true;

    const loadSessionAndProfile = async (session) => {
      if (!session?.user) {
        if (mounted) {
          setUser(null);
          setLoading(false);
        }
        return;
      }

      try {
        const { data: profile } = await supabase
          .from("profiles")
          .select("first_name, last_name, avatar_url")
          .eq("id", session.user.id)
          .maybeSingle();

        if (mounted) {
          setUser(mapSessionUser(session.user, profile));
        }
      } catch {
        if (mounted) {
          setUser(mapSessionUser(session.user, null));
        }
      } finally {
        if (mounted) setLoading(false);
      }
    };

    supabase.auth.getSession().then(({ data }) => {
      loadSessionAndProfile(data?.session || null);
    });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      loadSessionAndProfile(session || null);
    });

    return () => {
      mounted = false;
      listener?.subscription?.unsubscribe();
    };
  }, []);

  const login = async (email, password) => {
    const client = requireSupabase();
    const { data, error } = await client.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    if (error) throw new Error(error.message);
    return data;
  };

  const signInWithGoogle = async () => {
    const client = requireSupabase();
    const { data, error } = await client.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: `${window.location.origin}/dashboard`,
      },
    });
    if (error) throw new Error(error.message);
    return data;
  };

  const register = async (email, password, firstName, lastName) => {
    const client = requireSupabase();
    const { data, error } = await client.auth.signUp({
      email: email.trim(),
      password,
      options: {
        data: {
          first_name: firstName.trim(),
          last_name: lastName.trim(),
        },
        emailRedirectTo: `${window.location.origin}/dashboard`,
      },
    });
    if (error) throw new Error(error.message);
    return data;
  };

  const logout = async () => {
    if (supabase) {
      await supabase.auth.signOut();
    }
    setUser(null);
  };

  return (
    <AuthContext.Provider
      value={{ user, login, signInWithGoogle, register, logout, setUser, loading, isSupabaseConfigured }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
