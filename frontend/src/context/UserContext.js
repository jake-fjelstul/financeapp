import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from "react";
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
  const mountedRef = useRef(true);

  const loadSessionAndProfile = useCallback(async (session) => {
    if (!session?.user) {
      if (mountedRef.current) {
        setUser(null);
        setLoading(false);
      }
      return;
    }

    if (mountedRef.current) {
      setUser((prev) => (prev?.id === session.user.id ? prev : mapSessionUser(session.user, null)));
    }

    try {
      const { data: profile } = await supabase
        .from("profiles")
        .select("first_name, last_name, avatar_url")
        .eq("id", session.user.id)
        .maybeSingle();

      if (mountedRef.current) {
        setUser(mapSessionUser(session.user, profile));
      }
    } catch {
      if (mountedRef.current) {
        setUser(mapSessionUser(session.user, null));
      }
    } finally {
      if (mountedRef.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;

    if (!isSupabaseConfigured || !supabase) {
      setUser(null);
      setLoading(false);
      return () => {
        mountedRef.current = false;
      };
    }

    supabase.auth.getSession().then(({ data }) => {
      loadSessionAndProfile(data?.session || null);
    });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      loadSessionAndProfile(session || null);
    });

    return () => {
      mountedRef.current = false;
      listener?.subscription?.unsubscribe();
    };
  }, [loadSessionAndProfile]);

  const login = async (email, password) => {
    const client = requireSupabase();
    const { data, error } = await client.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    if (error) throw new Error(error.message);
    if (data?.session) {
      await loadSessionAndProfile(data.session);
    }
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
    if (data?.session) {
      await loadSessionAndProfile(data.session);
    }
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
