"use client";

import React, { createContext, useContext, useEffect, useState } from "react";
import { useSession, signOut as nextAuthSignOut } from "next-auth/react";
import {
  authClient,
  type AuthUser,
  type LoginPayload,
  type RegisterPayload,
  type ApiResponse,
  type AuthSuccessData,
  SESSION_EXPIRED_EVENT,
} from "./authClient";

interface AuthContextType {
  user: AuthUser | null;
  loading: boolean;
  isAuthenticated: boolean;
  login: (payload: LoginPayload) => Promise<ApiResponse<AuthSuccessData>>;
  register: (payload: RegisterPayload) => Promise<ApiResponse<AuthSuccessData>>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const { data: nextAuthSession, status: nextAuthStatus } = useSession();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let isMounted = true;
    const timers: number[] = [];
    // Every state change produced by reading external systems (a logout cookie
    // or stored tokens) is deferred to a timer; a synchronous setState in the
    // effect body is what react-hooks/set-state-in-effect rejects.
    const defer = (run: () => void) => {
      const id = window.setTimeout(() => {
        if (isMounted) run();
      }, 0);
      timers.push(id);
    };
    const cleanup = () => {
      isMounted = false;
      timers.forEach((id) => window.clearTimeout(id));
    };

    if (nextAuthStatus === "loading") {
      return cleanup;
    }

    const signedOut =
      typeof document !== "undefined" &&
      document.cookie.split(";").some((cookie) => cookie.trim() === "hercompass_logout=1");

    if (signedOut) {
      authClient.clearSession();
      defer(() => {
        setUser(null);
        setLoading(false);
      });
      return cleanup;
    }

    // Email/password and rotated OAuth sessions use localStorage tokens as the source
    // of truth. This prevents a stale NextAuth cookie from overwriting rotated tokens
    // or replaying an already-consumed refresh token (which triggers reuse detection).
    const storedUser = authClient.getStoredUser();
    const hasLocalSession = authClient.isAuthenticated();
    if (hasLocalSession) {
      if (storedUser) {
        defer(() => {
          setUser(storedUser);
          setLoading(false);
        });
      }
      authClient
        .getMe()
        .then((res) => {
          if (!isMounted) return;
          if (res.success && res.data?.user) {
            setUser(res.data.user);
          } else if (res.status === 401) {
            authClient.clearSession();
            setUser(null);
            if (nextAuthStatus === "authenticated") {
              void nextAuthSignOut({ redirect: false }).catch(() => undefined);
            }
          } else {
            const kept = authClient.getStoredUser();
            if (kept) {
              setUser(kept);
            }
          }
        })
        .catch(() => {
          if (!isMounted) return;
          const kept = authClient.getStoredUser();
          if (kept) {
            setUser(kept);
            return;
          }
          setUser(null);
        })
        .finally(() => {
          if (isMounted) {
            setLoading(false);
          }
        });
      return cleanup;
    }

    if (nextAuthStatus === "authenticated" && nextAuthSession?.user) {
      const u = nextAuthSession.user as {
        id?: string;
        name?: string | null;
        email?: string | null;
        role?: "member" | "partner" | "admin";
        plan?: "free" | "plus" | "premium";
        backendAccessToken?: string;
        backendRefreshToken?: string;
      };

      if (u.backendRefreshToken && authClient.hasConsumedOAuthRefreshToken(u.backendRefreshToken)) {
        void nextAuthSignOut({ redirect: false }).catch(() => undefined);
        defer(() => {
          setUser(null);
          setLoading(false);
        });
        return cleanup;
      }

      // Check if user explicitly selected a role on login/register screen
      const storedRole =
        typeof window !== "undefined"
          ? (localStorage.getItem("hercompass_selected_role") as "member" | "partner" | null)
          : null;

      const effectiveRole: "member" | "partner" | "admin" =
        (u.role as "member" | "partner" | "admin") || storedRole || "member";

      const googleUser: AuthUser = {
        id: u.id || `google-${u.email || "user"}`,
        name: u.name || (effectiveRole === "partner" ? "Partner" : "Member"),
        email: u.email || "",
        role: effectiveRole,
        plan: u.plan || "free",
        emailVerified: true,
      };

      if (u.backendAccessToken && u.backendRefreshToken) {
        authClient.markOAuthRefreshTokenConsumed(u.backendRefreshToken);
        authClient.setSession(googleUser, {
          accessToken: u.backendAccessToken,
          refreshToken: u.backendRefreshToken,
        });
      } else {
        authClient.setStoredUser(googleUser);
      }

      defer(() => {
        setUser(googleUser);
        setLoading(false);
      });
      return cleanup;
    }

    defer(() => {
      setUser(null);
      setLoading(false);
    });
    return cleanup;
  }, [nextAuthSession, nextAuthStatus]);

  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState !== "visible") return;
      if (authClient.getAccessToken()) {
        void authClient.getMe();
      }
    };

    const sessionCheck = window.setInterval(handleVisibility, 30_000);

    const handleStorage = (event: StorageEvent) => {
      if (event.key !== "hercompass_user") return;
      if (!event.newValue) {
        setUser(null);
        return;
      }
      try {
        setUser(JSON.parse(event.newValue) as AuthUser);
      } catch {
        setUser(null);
      }
    };

    const handleSessionExpired = () => {
      document.cookie = "hercompass_logout=1; path=/; max-age=604800; SameSite=Lax";
      authClient.clearSession();
      setUser(null);
      void nextAuthSignOut({ redirect: false }).catch(() => undefined);
    };

    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("storage", handleStorage);
    window.addEventListener(SESSION_EXPIRED_EVENT, handleSessionExpired);
    return () => {
      window.clearInterval(sessionCheck);
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("storage", handleStorage);
      window.removeEventListener(SESSION_EXPIRED_EVENT, handleSessionExpired);
    };
  }, []);

  const login = async (payload: LoginPayload) => {
    const res = await authClient.login(payload);
    if (res.success && res.data) {
      setUser(res.data.user);
    }
    return res;
  };

  const register = async (payload: RegisterPayload) => {
    const res = await authClient.register(payload);
    if (res.success && res.data) {
      setUser(res.data.user);
    }
    return res;
  };

  const logout = async () => {
    // Capture and clear local auth synchronously, then revoke remotely without blocking navigation.
    document.cookie = "hercompass_logout=1; path=/; max-age=604800; SameSite=Lax";
    void authClient.logout();
    setUser(null);

    if (nextAuthSession) {
      const nextAuthLogout = nextAuthSignOut({ redirect: false }).catch(() => undefined);
      await Promise.race([
        nextAuthLogout,
        new Promise<void>((resolve) => {
          window.setTimeout(resolve, 2000);
        }),
      ]);
    }
  };

  const refreshUser = async () => {
    if (nextAuthSession?.user) {
      return;
    }
    const res = await authClient.getMe();
    if (res.success && res.data?.user) {
      setUser(res.data.user);
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        isAuthenticated: Boolean(user),
        login,
        register,
        logout,
        refreshUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextType {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return ctx;
}
