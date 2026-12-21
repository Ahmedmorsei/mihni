"use client";

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { User } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabaseClient";

export type OwnProfile = {
  id: string;
  username: string | null;
  full_name: string | null;
  avatar_url: string | null;
  headline: string | null;
};

type AuthContextValue = {
  /** undefined = session still resolving; null = signed out. */
  user: User | null | undefined;
  profile: OwnProfile | null;
  refreshProfile: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue>({
  user: undefined,
  profile: null,
  refreshProfile: async () => {},
});

/**
 * Single session source for the whole app. Before this provider, Navbar,
 * BottomNav, NotificationBell, Home, StoriesBar and every PostSocialBar /
 * PostOwnerControls each called supabase.auth.getUser() on mount (43 call
 * sites, ~16 on Home alone) and INITIAL_SESSION re-ran full page loads.
 * Components now read the resolved user/profile from here.
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const [profile, setProfile] = useState<OwnProfile | null>(null);
  const profileForRef = useRef<string | null>(null);

  const loadProfile = async (userId: string) => {
    if (profileForRef.current === userId) return;
    profileForRef.current = userId;
    const { data } = await supabase
      .from("profiles")
      .select("id,username,full_name,avatar_url,headline")
      .eq("id", userId)
      .maybeSingle();
    // Ignore stale responses if the session changed meanwhile.
    if (profileForRef.current === userId) {
      setProfile((data as OwnProfile | null) ?? null);
    }
  };

  useEffect(() => {
    let cancelled = false;
    supabase.auth.getUser().then(({ data }) => {
      if (cancelled) return;
      setUser(data.user ?? null);
      if (data.user) void loadProfile(data.user.id);
    });
    const { data: subscription } = supabase.auth.onAuthStateChange(
      (event, session) => {
        if (cancelled) return;
        // INITIAL_SESSION duplicates the getUser() resolution above; the
        // user identity is the same, so skip re-rendering the whole tree.
        if (event === "INITIAL_SESSION") return;
        const nextUser = session?.user ?? null;
        setUser((prev) =>
          prev?.id === nextUser?.id ? prev : nextUser,
        );
        if (nextUser) {
          void loadProfile(nextUser.id);
        } else {
          profileForRef.current = null;
          setProfile(null);
        }
      },
    );
    return () => {
      cancelled = true;
      subscription.subscription.unsubscribe();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      profile,
      refreshProfile: async () => {
        if (!user) return;
        profileForRef.current = null;
        await loadProfile(user.id);
      },
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [user, profile],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  return useContext(AuthContext);
}
