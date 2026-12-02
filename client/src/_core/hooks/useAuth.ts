import { useCallback, useMemo } from "react";
import { useSession } from "@/contexts/SessionContext";
import { supabase } from "@/lib/supabase";
import { trpc } from "@/lib/trpc";

export function useAuth() {
  const { user: authUser, loading, isAdmin, role, profile } = useSession();
  const utils = trpc.useUtils();
  const user = useMemo(() => authUser ? { ...authUser, name: profile?.name || authUser.user_metadata?.name || "Cliente AODA", role: profile?.role || "client" } : null, [authUser, profile]);

  const logout = useCallback(async () => {
    try {
      await utils.client.auth.logout.mutate();
    } catch (error) {
      console.warn("[Logout] Falha ao revogar a sessão no servidor:", error);
    }
    await supabase?.auth.signOut();
  }, [utils]);

  return { user, loading, isAdmin, role, profile, isAuthenticated: Boolean(authUser), logout };
}
