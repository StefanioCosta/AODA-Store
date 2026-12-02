import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import type { User } from "@supabase/supabase-js";
import { supabase, supabaseConfigured } from "@/lib/supabase";
import { trpc } from "@/lib/trpc";
export type AccountRole = "client" | "admin";
export type Profile = { id: string; name: string; email: string; role: AccountRole };
export type MfaState = { currentLevel: string | null; nextLevel: string | null; enrolled: boolean; required: boolean };
type SessionValue = { user: User | null; profile: Profile | null; role: AccountRole | null; isAdmin: boolean; loading: boolean; roleReady: boolean; roleError: boolean; mfa: MfaState; refreshMfa: () => Promise<void>; refreshProfile: () => void };
const SessionContext = createContext<SessionValue | null>(null);
const EMPTY_MFA: MfaState = { currentLevel: null, nextLevel: null, enrolled: false, required: false };
export function SessionProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const [mfa, setMfa] = useState<MfaState>(EMPTY_MFA);
  const [mfaLoading, setMfaLoading] = useState(false);

  const utils = trpc.useUtils();
  const me = trpc.auth.me.useQuery(undefined, { enabled: Boolean(user), retry: false, staleTime: 0, refetchOnWindowFocus: true });

  const refreshProfile = useCallback(() => {
    void utils.auth.me.invalidate();
  }, [utils]);

  const refreshMfa = useCallback(async () => {
    if (!supabase) {
      setMfa(EMPTY_MFA);
      return;
    }
    setMfaLoading(true);
    try {
      const { data, error } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
      if (error) throw error;
      const currentLevel = data?.currentLevel ?? null;
      const nextLevel = data?.nextLevel ?? null;
      setMfa({
        currentLevel,
        nextLevel,
        enrolled: nextLevel === "aal2",
        required: nextLevel === "aal2" && currentLevel !== "aal2",
      });
    } catch {
      setMfa(EMPTY_MFA);
    } finally {
      setMfaLoading(false);
    }
  }, []);

  useEffect(() => {
    const client = supabase;

    if (!supabaseConfigured || !client) {
      setLoading(false);
      return;
    }

    let mounted = true;

    const restoreSession = async () => {
      try {
        const { data } = await client.auth.getSession();
        if (mounted) {
          setUser(data.session?.user ?? null);
          setLoading(false);
        }
      } catch {
        if (mounted) {
          setUser(null);
          setLoading(false);
        }
      }
    };

    restoreSession();

    const { data: subscription } = client.auth.onAuthStateChange((_event, session) => {
      if (!mounted) return;
      setUser(session?.user ?? null);
      setLoading(false);
    });

    return () => {
      mounted = false;
      subscription.subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!user) {
      setMfa(EMPTY_MFA);
      return;
    }
    void refreshMfa();
  }, [user, refreshMfa]);

  useEffect(() => {
    if (!user) {
      setProfile(null);
      return;
    }

    const fallbackProfile: Profile = {
      id: user.id,
      name: user.user_metadata?.name || user.email?.split("@")[0] || "Cliente AODA",
      email: user.email || "",
      role: "client",
    };

    if (me.data) {
      setProfile({ ...fallbackProfile, ...me.data, email: me.data.email || fallbackProfile.email, name: me.data.name || fallbackProfile.name });
      return;
    }

    setProfile(me.isError ? fallbackProfile : null);
  }, [me.data, me.isError, user]);

  const roleReady = !user || Boolean(me.data) || me.isError;
  const roleError = Boolean(user && me.isError);

  const value = useMemo(() => ({
    user,
    profile,
    role: profile?.role || null,
    isAdmin: profile?.role === "admin",
    loading: loading || mfaLoading || (Boolean(user) && me.isLoading),
    roleReady,
    roleError,
    mfa,
    refreshMfa,
    refreshProfile,
  }), [user, profile, loading, mfaLoading, me.isLoading, roleReady, roleError, mfa, refreshMfa, refreshProfile]);

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}
export function useSession() { const context = useContext(SessionContext); if (!context) throw new Error("useSession deve ser usado dentro de SessionProvider"); return context; }
