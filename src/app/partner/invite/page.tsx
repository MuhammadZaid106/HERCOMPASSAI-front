"use client";

import { FormEvent, Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useAuth } from "@/lib/auth/AuthContext";
import { authClient, type AuthUser } from "@/lib/auth/authClient";

const API_BASE = "";

interface InviteView {
  status: "sent" | "accepted" | "declined" | "revoked" | "expired";
  invitedEmail: string;
  mayShare: string[];
  notShared: string[];
}

interface InviteApiResponse<T> {
  success?: boolean;
  message?: string;
  data?: T;
  errors?: Record<string, string[]>;
}

function responseError(payload: unknown, fallback: string): string {
  if (!payload || typeof payload !== "object") return fallback;
  const response = payload as InviteApiResponse<unknown>;
  const details = Object.values(response.errors ?? {})
    .flat()
    .filter((message): message is string => typeof message === "string");
  if (details.length > 0) return details.join(" ");
  return response.message || fallback;
}

function unavailableInviteMessage(status: InviteView["status"]): string {
  switch (status) {
    case "expired":
      return "This invitation has expired. Ask the person who invited you to send a new invitation link.";
    case "accepted":
      return "This invitation has already been accepted. If you still need access, ask the person who invited you to check the connection.";
    case "declined":
      return "This invitation was declined. Ask the person who invited you to send a new link if you want to join.";
    case "revoked":
      return "This invitation is no longer active. Ask the person who invited you to send a new invitation link.";
    default:
      return "This invitation link is invalid or no longer available. Ask the person who invited you to send a new link.";
  }
}

function InviteScreen() {
  const params = useSearchParams();
  const token = params.get("token") ?? "";
  // Derived, not stored: a link with no token can never become valid, so it does
  // not belong in state that an effect would have to write and reconcile.
  const missingToken = token === "";
  const linkError = missingToken ? "This invitation link is missing." : null;
  const router = useRouter();
  const { user, loading, register } = useAuth();
  const [invite, setInvite] = useState<InviteView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [welcome, setWelcome] = useState(false);
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    // A missing token is derived from the URL, not from a response, so it is
    // computed during render rather than written to state from an effect body.
    if (!token) return;
    void fetch(`${API_BASE}/api/partner/invite/${encodeURIComponent(token)}`)
      .then(async (response) => {
        const json = (await response.json().catch(() => null)) as
          | InviteApiResponse<InviteView>
          | null;
        if (!response.ok || !json?.success || !json.data) {
          setError(
            responseError(
              json,
              "This invitation link is invalid or no longer available. Ask the person who invited you to send a new link.",
            ),
          );
          return;
        }
        setInvite(json.data);
        if (json.data.status !== "sent") {
          setError(unavailableInviteMessage(json.data.status));
        }
      })
      .catch(() =>
        setError(
          "We couldn't check this invitation. Check your connection, then reopen the link. If it still fails, ask the sender for a new link.",
        ),
      );
  }, [token]);

  async function accept() {
    if (!token || !invite || invite.status !== "sent") return;
    setBusy(true);
    setError(null);
    try {
      const response = await authClient.authenticatedFetch(
        `${API_BASE}/api/partner/invite/${encodeURIComponent(token)}/accept`,
        { method: "POST" },
      );
      const json = (await response.json().catch(() => null)) as
        | InviteApiResponse<{
            accessToken?: string;
            refreshToken?: string;
            user?: AuthUser;
          }>
        | null;
      if (!response.ok || !json?.success) {
        setError(
          responseError(
            json,
            "We couldn't accept this invitation. Sign in with the invited email and try again.",
          ),
        );
        return;
      }

      // Reload the partner page after this state change so AuthContext reads the
      // newly stored partner role instead of retaining the pre-accept member role.
      const session = json.data;
      if (session?.accessToken && session.refreshToken && session.user) {
        authClient.setSession(session.user, {
          accessToken: session.accessToken,
          refreshToken: session.refreshToken,
        });
      } else {
        setError("The invitation was accepted, but we couldn't update your session. Sign in again to continue.");
        return;
      }

      setWelcome(true);
    } catch {
      setError(
        "We couldn't accept this invitation because the server could not be reached. Check your connection and try again.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function decline() {
    if (!token || !invite || invite.status !== "sent") return;
    setBusy(true);
    try {
      const response = await fetch(`${API_BASE}/api/partner/invite/${encodeURIComponent(token)}/decline`, {
        method: "POST",
      });
      const json = (await response.json().catch(() => null)) as InviteApiResponse<unknown> | null;
      if (!response.ok || !json?.success) {
        setError(responseError(json, "We couldn't decline this invitation. Please try again."));
        return;
      }
      setError("You declined Partner Support. Nothing was shared.");
      setInvite((current) => (current ? { ...current, status: "declined" } : current));
    } catch {
      setError("We couldn't decline this invitation because the server could not be reached.");
    } finally {
      setBusy(false);
    }
  }

  /**
   * Create the account, then accept the invitation.
   *
   * The sign-up call carries no role. Accepting a valid invitation is what grants
   * the partner role, on the server, because the invitation proves this address
   * was invited. Asking the register endpoint for a role would be trusting the
   * browser to decide who is a partner.
   */
  async function createAccount(event: FormEvent) {
    event.preventDefault();
    if (!token || !invite || invite.status !== "sent") return;
    setBusy(true);
    setError(null);
    try {
      const result = await register({
        name,
        email: invite.invitedEmail,
        password,
      });
      if (!result.success) {
        setError(responseError(result, "We couldn't create that account."));
        return;
      }
      await accept();
    } catch {
      setError(
        "We couldn't create your account because the server could not be reached. Check your connection and try again.",
      );
    } finally {
      setBusy(false);
    }
  }

  if (welcome) {
    return (
      <main className="mx-auto max-w-lg px-4 py-16">
        <p className="text-xs font-bold uppercase tracking-wider text-violet-700">Partner Support</p>
        <h1 className="mt-2 text-3xl font-extrabold text-slate-900">Welcome</h1>
        <p className="mt-3 text-sm leading-relaxed text-slate-600">
          You joined HerCompassAI Partner Support. You will not see personal symptoms, raw tracking logs, or private notes.
        </p>
        <a href="/partner" className="mt-6 inline-flex rounded-full bg-violet-600 px-5 py-3 text-sm font-bold text-white">
          Continue
        </a>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-lg space-y-6 px-4 py-10 sm:py-16">
      <header>
        <p className="text-xs font-bold uppercase tracking-wider text-violet-700">Partner Support</p>
        <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-slate-900">You&apos;ve been invited to HerCompassAI Partner Support</h1>
        <p className="mt-3 text-sm leading-relaxed text-slate-600">
          Partner support is a consented summary. You can decline, and you can leave later.
        </p>
      </header>
      {(linkError ?? error) && (
        <p className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
          {linkError ?? error}
        </p>
      )}
      {invite && invite.status === "sent" && (
        <section className="space-y-4 rounded-3xl border border-slate-200 bg-white p-5 sm:p-6">
          <div>
            <h2 className="text-sm font-extrabold text-slate-900">What may be shared</h2>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-600">
              {invite.mayShare.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>
          <div>
            <h2 className="text-sm font-extrabold text-slate-900">What is not shared</h2>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-600">
              {invite.notShared.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>
          {loading ? (
            <p className="text-sm text-slate-500">Checking your session...</p>
          ) : user ? (
            <div className="flex flex-col gap-2 sm:flex-row">
              <button type="button" disabled={busy} onClick={() => void accept()} className="min-h-11 rounded-full bg-violet-600 px-5 text-sm font-bold text-white">
                Accept Partner Support
              </button>
              <button type="button" disabled={busy} onClick={() => void decline()} className="min-h-11 rounded-full border border-slate-300 px-5 text-sm font-bold text-slate-800">
                Decline
              </button>
            </div>
          ) : (
            <form onSubmit={(event) => void createAccount(event)} className="space-y-3">
              <p className="text-sm text-slate-600">Create the partner account for {invite.invitedEmail}, or sign in if you already have one.</p>
              <input value={name} onChange={(event) => setName(event.target.value)} required minLength={2} maxLength={100} placeholder="Your name" className="w-full rounded-xl border border-slate-200 px-3 py-3 text-sm" />
              <input value={invite.invitedEmail} readOnly className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-3 text-sm" />
              <input type="password" value={password} onChange={(event) => setPassword(event.target.value)} required minLength={8} pattern="(?=.*[A-Z])(?=.*[0-9]).{8,}" title="Use at least 8 characters, including one uppercase letter and one number." placeholder="Password" className="w-full rounded-xl border border-slate-200 px-3 py-3 text-sm" />
              <p className="text-xs text-slate-500">Use at least 8 characters, including one uppercase letter and one number.</p>
              <button type="submit" disabled={busy} className="min-h-11 w-full rounded-full bg-violet-600 px-5 text-sm font-bold text-white sm:w-auto">
                Create partner account
              </button>
              <button
                type="button"
                className="block text-sm font-bold text-violet-700"
                onClick={() => router.push(`/login?from=${encodeURIComponent(`/partner/invite?token=${token}`)}`)}
              >
                I already have an account
              </button>
            </form>
          )}
        </section>
      )}
    </main>
  );
}

export default function PartnerInvitePage() {
  return (
    <Suspense fallback={<main className="px-4 py-16 text-sm text-slate-500">Opening the invitation...</main>}>
      <InviteScreen />
    </Suspense>
  );
}
