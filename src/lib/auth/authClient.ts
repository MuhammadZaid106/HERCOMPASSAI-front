export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: "member" | "partner" | "admin";
  plan: "free" | "plus" | "premium";
  emailVerified?: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
}

/**
 * Sign-up payload.
 *
 * Deliberately carries no `role` and no `plan`. Both are server-owned: the
 * backend sets them itself and rejects a request that tries to set them, so
 * sending them here could only ever fail. A paid plan arrives through a verified
 * billing event, never through the sign-up form.
 *
 * The persona the person picked on screen stays on the client and is used only
 * to decide where to send them next.
 */
export interface RegisterPayload {
  name: string;
  email: string;
  password: string;
  /**
   * Optional handoff token from the no-signup Snapshot. When present, the server
   * upgrades the guest account so the free Snapshot and answers carry over. A
   * missing or expired token is ignored server-side and the signup proceeds.
   */
  guestClaimToken?: string;
}

export interface LoginPayload {
  email: string;
  password: string;
}

export interface ApiResponse<T = unknown> {
  success: boolean;
  message: string;
  status?: number;
  data?: T;
  errors?: Record<string, string[]>;
}

export interface AuthSuccessData {
  user: AuthUser;
  accessToken: string;
  refreshToken: string;
  /** True when a no-signup guest account was upgraded at this signup. */
  guestClaimed?: boolean;
}

/**
 * What a password change returns.
 *
 * `endedSessions` is the number of logins that were signed out by the change.
 * The new pair is returned so the member is not signed out of the device they
 * changed the password on.
 */
export interface ChangePasswordData extends AuthSuccessData {
  endedSessions: number;
}

const API_BASE =
  process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, "") || "http://localhost:5000";

const STORAGE_KEYS = {
  USER: "hercompass_user",
  ACCESS_TOKEN: "hercompass_access_token",
  REFRESH_TOKEN: "hercompass_refresh_token",
  OAUTH_CONSUMED_REFRESH: "hercompass_oauth_consumed_refresh_token",
};

const REFRESH_LOCK_NAME = "hercompass_token_refresh_lock";
const TOKEN_REFRESH_BUFFER_MS = 30_000;
export const SESSION_EXPIRED_EVENT = "hercompass:session-expired";

let refreshInFlight: Promise<boolean> | null = null;

function isTokenExpiringSoon(token: string | null | undefined, bufferMs = TOKEN_REFRESH_BUFFER_MS): boolean {
  if (!token) return true;
  const parts = token.split(".");
  if (parts.length !== 3) return false;
  try {
    const base64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), "=");
    const payload = JSON.parse(atob(padded)) as { exp?: unknown };
    if (typeof payload.exp !== "number") return false;
    return payload.exp * 1000 <= Date.now() + bufferMs;
  } catch {
    return false;
  }
}

async function withCrossTabRefreshLock<T>(task: () => Promise<T>): Promise<T> {
  if (typeof navigator !== "undefined" && navigator.locks?.request) {
    return navigator.locks.request(REFRESH_LOCK_NAME, task);
  }
  return task();
}

export const authClient = {
  /**
   * Register a new member or partner
   */
  async register(payload: RegisterPayload): Promise<ApiResponse<AuthSuccessData>> {
    const res = await fetch(`${API_BASE}/api/auth/register`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    });

    const json: ApiResponse<AuthSuccessData> = await res.json().catch(() => ({
      success: false,
      message: `Server returned ${res.status} ${res.statusText}`,
    }));

    if (res.ok && json.success && json.data) {
      authClient.setSession(json.data.user, {
        accessToken: json.data.accessToken,
        refreshToken: json.data.refreshToken,
      });
    }

    return json;
  },

  /**
   * Log in an existing user
   */
  async login(payload: LoginPayload): Promise<ApiResponse<AuthSuccessData>> {
    const res = await fetch(`${API_BASE}/api/auth/login`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    });

    const json: ApiResponse<AuthSuccessData> = await res.json().catch(() => ({
      success: false,
      message: `Server returned ${res.status} ${res.statusText}`,
    }));

    if (res.ok && json.success && json.data) {
      authClient.setSession(json.data.user, {
        accessToken: json.data.accessToken,
        refreshToken: json.data.refreshToken,
      });
    }

    return json;
  },

  /**
   * Log out and revoke refresh token in database
   */
  async logout(): Promise<void> {
    const refreshToken = authClient.getRefreshToken();
    authClient.clearSession();

    if (refreshToken) {
      const controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), 4000);
      try {
        await fetch(`${API_BASE}/api/auth/logout`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ refreshToken }),
          signal: controller.signal,
        });
      } catch {
        // Fallback silently if server unreachable during logout
      } finally {
        window.clearTimeout(timeoutId);
      }
    }
  },

  async refreshSession(failedAccessToken?: string): Promise<boolean> {
    if (refreshInFlight) return refreshInFlight;

    refreshInFlight = withCrossTabRefreshLock(async () => {
      const initialRefreshToken = authClient.getRefreshToken();
      if (!initialRefreshToken) return false;

      // Another tab may have rotated the token while we waited for the cross-tab lock.
      // Only proceed if the current access token is still missing/expiring or matches
      // the token that just received a 401.
      const currentAccessToken = authClient.getAccessToken();
      if (
        currentAccessToken &&
        !isTokenExpiringSoon(currentAccessToken, 5_000) &&
        (!failedAccessToken || currentAccessToken !== failedAccessToken)
      ) {
        return true;
      }

      let response: Response;
      try {
        response = await fetch(`${API_BASE}/api/auth/refresh`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ refreshToken: initialRefreshToken }),
        });
      } catch {
        return false;
      }

      const json: ApiResponse<{ accessToken: string; refreshToken: string }> =
        await response.json().catch(() => ({ success: false, message: "Network error" }));

      if (!response.ok || !json.success || !json.data) {
        // Only clear local tokens when the backend explicitly rejects the refresh token.
        // Transient 429/5xx/network errors must preserve the refresh token so the user
        // is not needlessly logged out.
        if (response.status === 401 || response.status === 403) {
          authClient.clearSession();
          if (typeof window !== "undefined") {
            window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT));
          }
        }
        return false;
      }

      const user = authClient.getStoredUser();
      if (user) {
        authClient.setSession(user, json.data);
      } else {
        localStorage.setItem(STORAGE_KEYS.ACCESS_TOKEN, json.data.accessToken);
        localStorage.setItem(STORAGE_KEYS.REFRESH_TOKEN, json.data.refreshToken);
        document.cookie = `hercompass_access_token=${json.data.accessToken}; path=/; max-age=604800; SameSite=Lax`;
      }
      return true;
    }).finally(() => {
      refreshInFlight = null;
    });

    return refreshInFlight;
  },

  async authenticatedFetch(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
    let accessToken = authClient.getAccessToken();
    const refreshToken = authClient.getRefreshToken();

    // Proactively rotate before sending a doomed request when the JWT is expired or
    // about to expire (e.g. user returns to an idle tab after 15+ minutes).
    if ((!accessToken || isTokenExpiringSoon(accessToken)) && refreshToken) {
      await authClient.refreshSession(accessToken ?? undefined);
      accessToken = authClient.getAccessToken();
    }

    const headers = new Headers(init.headers);
    if (accessToken) {
      headers.set("Authorization", `Bearer ${accessToken}`);
    }

    const response = await fetch(input, { ...init, headers });
    if (response.status !== 401) return response;

    if (!(await authClient.refreshSession(accessToken ?? undefined))) {
      return response;
    }

    const refreshedAccessToken = authClient.getAccessToken();
    const retryHeaders = new Headers(init.headers);
    if (refreshedAccessToken) {
      retryHeaders.set("Authorization", `Bearer ${refreshedAccessToken}`);
    }
    return fetch(input, { ...init, headers: retryHeaders });
  },

  async forgotPassword(email: string): Promise<ApiResponse> {
    const res = await fetch(`${API_BASE}/api/auth/forgot-password`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email }),
    });
    return res.json().catch(() => ({ success: false, message: "Network error" }));
  },

  async resetPassword(token: string, password: string): Promise<ApiResponse> {
    const res = await fetch(`${API_BASE}/api/auth/reset-password`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token, password }),
    });
    return res.json().catch(() => ({ success: false, message: "Network error" }));
  },

  async verifyEmail(token: string): Promise<ApiResponse<{ verified?: boolean; alreadyVerified?: boolean }>> {
    const res = await fetch(`${API_BASE}/api/auth/verify-email`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token }),
    });
    return res.json().catch(() => ({ success: false, message: "Network error" }));
  },

  async resendVerification(): Promise<ApiResponse<{ mailed?: boolean; alreadyVerified?: boolean }>> {
    return authClient
      .authenticatedFetch(`${API_BASE}/api/auth/resend-verification`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      })
      .then((res) =>
        res.json().catch(() => ({ success: false, message: "Network error" })),
      );
  },

  async requestEmailChange(
    newEmail: string,
    currentPassword: string,
  ): Promise<ApiResponse<{ pendingEmail?: string; mailed?: boolean }>> {
    return authClient
      .authenticatedFetch(`${API_BASE}/api/auth/request-email-change`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ newEmail, currentPassword }),
      })
      .then((res) =>
        res.json().catch(() => ({ success: false, message: "Network error" })),
      );
  },

  async confirmEmailChange(
    token: string,
  ): Promise<ApiResponse<{ email?: string; verified?: boolean }>> {
    const res = await fetch(`${API_BASE}/api/auth/confirm-email-change`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token }),
    });
    return res.json().catch(() => ({ success: false, message: "Network error" }));
  },

  async getMe(): Promise<ApiResponse<{ user: AuthUser }>> {
    if (!authClient.getAccessToken() && !authClient.getRefreshToken()) {
      return { success: false, status: 401, message: "No access token found" };
    }

    const res = await authClient.authenticatedFetch(`${API_BASE}/api/auth/me`);

    const json: ApiResponse<{ user: AuthUser }> = await res.json().catch(() => ({
      success: false,
      message: "Network error",
    }));

    if (res.ok && json.success && json.data?.user) {
      authClient.setStoredUser(json.data.user);
    }

    return {
      ...json,
      status: res.status,
    };
  },

  /**
   * Replace the password on a signed-in account.
   *
   * The server ends every existing session and hands back a fresh pair, so the
   * new tokens are stored here immediately. Without that the member would keep
   * using a refresh token the server has already revoked and the next request
   * would bounce them to the login page for no reason.
   */
  async changePassword(
    currentPassword: string,
    newPassword: string,
  ): Promise<ApiResponse<ChangePasswordData>> {
    const json = await authClient.authenticatedFetch(
      `${API_BASE}/api/auth/change-password`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword, newPassword }),
      },
    ).then((res) =>
      res.json().catch(() => ({ success: false, message: "Network error" })),
    ) as ApiResponse<ChangePasswordData>;

    if (json.success && json.data?.accessToken && json.data?.refreshToken) {
      authClient.setSession(json.data.user, {
        accessToken: json.data.accessToken,
        refreshToken: json.data.refreshToken,
      });
    }

    return json;
  },

  /**
   * How many logins are currently live for this account.
   *
   * A count, not a list: the backend deliberately does not return per-device
   * rows, because identifying a device would mean trusting a header a client can
   * choose. "Sign out other devices" below is the control that actually matters.
   */
  async getSessions(): Promise<ApiResponse<{ activeSessions: number }>> {
    return authClient
      .authenticatedFetch(`${API_BASE}/api/auth/sessions`)
      .then((res) =>
        res.json().catch(() => ({ success: false, message: "Network error" })),
      ) as Promise<ApiResponse<{ activeSessions: number }>>;
  },

  /**
   * End every session except this one.
   *
   * The current refresh token is sent so the server can tell which lineage this
   * browser belongs to. It is sent in the body, never the query string, so it
   * stays out of access logs.
   */
  async revokeOtherSessions(): Promise<ApiResponse<{ revokedSessions: number }>> {
    if (authClient.isAccessTokenExpiringSoon() && authClient.getRefreshToken()) {
      await authClient.refreshSession(authClient.getAccessToken() ?? undefined);
    }

    const refreshToken = authClient.getRefreshToken();
    if (!refreshToken) {
      return { success: false, message: "No session found to keep" };
    }

    return authClient
      .authenticatedFetch(`${API_BASE}/api/auth/sessions/revoke-others`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ refreshToken }),
      })
      .then((res) =>
        res.json().catch(() => ({ success: false, message: "Network error" })),
      ) as Promise<ApiResponse<{ revokedSessions: number }>>;
  },

  /**
   * Storage helpers
   */
  setSession(user: AuthUser, tokens: AuthTokens): void {
    if (typeof window === "undefined") return;
    document.cookie = "hercompass_logout=; path=/; max-age=0; SameSite=Lax";
    localStorage.setItem(STORAGE_KEYS.USER, JSON.stringify(user));
    localStorage.setItem(STORAGE_KEYS.ACCESS_TOKEN, tokens.accessToken);
    localStorage.setItem(STORAGE_KEYS.REFRESH_TOKEN, tokens.refreshToken);
    // CRITICAL: Synchronously set cookies so Next.js edge middleware can authenticate the user
    document.cookie = `hercompass_access_token=${tokens.accessToken}; path=/; max-age=604800; SameSite=Lax`;
    document.cookie = `hercompass_user_role=${user.role}; path=/; max-age=604800; SameSite=Lax`;
  },

  clearSession(): void {
    if (typeof window === "undefined") return;
    localStorage.removeItem(STORAGE_KEYS.USER);
    localStorage.removeItem(STORAGE_KEYS.ACCESS_TOKEN);
    localStorage.removeItem(STORAGE_KEYS.REFRESH_TOKEN);
    document.cookie = "hercompass_access_token=; path=/; max-age=0; SameSite=Lax";
    document.cookie = "hercompass_user_role=; path=/; max-age=0; SameSite=Lax";
  },

  clearLogoutMarker(): void {
    if (typeof window === "undefined") return;
    document.cookie = "hercompass_logout=; path=/; max-age=0; SameSite=Lax";
  },

  getStoredUser(): AuthUser | null {
    if (typeof window === "undefined") return null;
    const str = localStorage.getItem(STORAGE_KEYS.USER);
    if (!str) return null;
    try {
      return JSON.parse(str) as AuthUser;
    } catch {
      return null;
    }
  },

  setStoredUser(user: AuthUser): void {
    if (typeof window === "undefined") return;
    document.cookie = "hercompass_logout=; path=/; max-age=0; SameSite=Lax";
    localStorage.setItem(STORAGE_KEYS.USER, JSON.stringify(user));
    document.cookie = `hercompass_user_role=${user.role}; path=/; max-age=604800; SameSite=Lax`;
  },

  getAccessToken(): string | null {
    if (typeof window === "undefined") return null;
    return localStorage.getItem(STORAGE_KEYS.ACCESS_TOKEN);
  },

  getRefreshToken(): string | null {
    if (typeof window === "undefined") return null;
    return localStorage.getItem(STORAGE_KEYS.REFRESH_TOKEN);
  },

  getStoredTokens(): AuthTokens | null {
    if (typeof window === "undefined") return null;
    const accessToken = localStorage.getItem(STORAGE_KEYS.ACCESS_TOKEN);
    const refreshToken = localStorage.getItem(STORAGE_KEYS.REFRESH_TOKEN);
    if (!accessToken || !refreshToken) return null;
    return { accessToken, refreshToken };
  },

  isAuthenticated(): boolean {
    if (typeof window === "undefined") return false;
    return Boolean(
      localStorage.getItem(STORAGE_KEYS.ACCESS_TOKEN) ||
        localStorage.getItem(STORAGE_KEYS.REFRESH_TOKEN),
    );
  },

  isAccessTokenExpiringSoon(bufferMs = TOKEN_REFRESH_BUFFER_MS): boolean {
    return isTokenExpiringSoon(authClient.getAccessToken(), bufferMs);
  },

  hasConsumedOAuthRefreshToken(refreshToken: string): boolean {
    if (typeof window === "undefined") return false;
    return localStorage.getItem(STORAGE_KEYS.OAUTH_CONSUMED_REFRESH) === refreshToken;
  },

  markOAuthRefreshTokenConsumed(refreshToken: string): void {
    if (typeof window === "undefined") return;
    localStorage.setItem(STORAGE_KEYS.OAUTH_CONSUMED_REFRESH, refreshToken);
  },
};
