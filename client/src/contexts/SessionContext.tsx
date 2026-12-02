import { createContext, useCallback, useContext, useMemo } from "react";
import type { ReactNode } from "react";
import { trpc } from "@/lib/trpc";

export type AccountRole = "client" | "admin";
export type Profile = { id: string; name: string; email: string; role: AccountRole; avatarUrl?: string | null };

type SessionValue = {
  user: Profile | null;
  profile: Profile | null;
  role: AccountRole | null;
  isAdmin: boolean;
  loading: boolean;
  roleReady: boolean;
  roleError: boolean;
  refreshProfile: () => void;
};

const SessionContext = createContext<SessionValue | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const utils = trpc.useUtils();
  const me = trpc.auth.me.useQuery(undefined, {
    retry: false,
    staleTime: 0,
    refetchOnWindowFocus: true,
  });

  const refreshProfile = useCallback(() => {
    void utils.auth.me.invalidate();
  }, [utils]);

  const profile: Profile | null = me.data
    ? {
        id: me.data.id,
        name: me.data.name,
        email: me.data.email,
        role: me.data.role,
        avatarUrl: me.data.avatarUrl,
      }
    : null;

  const value = useMemo<SessionValue>(
    () => ({
      user: profile,
      profile,
      role: profile?.role ?? null,
      isAdmin: profile?.role === "admin",
      loading: me.isLoading,
      roleReady: !me.isLoading,
      roleError: me.isError,
      refreshProfile,
    }),
    [profile, me.isLoading, me.isError, refreshProfile],
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession() {
  const context = useContext(SessionContext);
  if (!context) throw new Error("useSession deve ser usado dentro de SessionProvider");
  return context;
}
