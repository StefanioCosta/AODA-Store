import { useCallback } from "react";
import { useSession } from "@/contexts/SessionContext";
import { trpc } from "@/lib/trpc";

export function useAuth() {
  const { user, loading, isAdmin, role, profile } = useSession();
  const utils = trpc.useUtils();

  const logout = useCallback(async () => {
    try {
      await utils.client.auth.logout.mutate();
    } catch (error) {
      console.warn("[Logout] Falha ao revogar a sessão no servidor:", error);
    } finally {
      await utils.auth.me.invalidate();
    }
  }, [utils]);

  return {
    user,
    loading,
    isAdmin,
    role,
    profile,
    isAuthenticated: Boolean(user),
    logout,
  };
}
