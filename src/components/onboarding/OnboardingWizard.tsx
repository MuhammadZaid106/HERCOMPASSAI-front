"use client";

import {
  requestGuestSnapshot,
  GUEST_SNAPSHOT_STORAGE,
} from "@/lib/onboarding/guestSnapshotEngine";


import React, { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { Compass, Lock, ArrowRight, HeartHandshake, ShieldAlert, Sparkles } from "lucide-react";
import Link from "next/link";
import { OnboardingProgressHeader } from "./OnboardingProgressHeader";
import { Step1Welcome } from "./Step1Welcome";
import { Step2WhyHerCompass } from "./Step2WhyHerCompass";
import { Step3PrivacyConsent } from "./Step3PrivacyConsent";
import { Step2Stage } from "./Step2Stage";
import { Step3GoalsAndSymptoms } from "./Step3GoalsAndSymptoms";
import { Step5SleepEnergy } from "./Step5SleepEnergy";
import { Step6Lifestyle } from "./Step6Lifestyle";
import { Step7Mood } from "./Step7Mood";
import { Step8PriorityAndPartner } from "./Step8PriorityAndPartner";
import { Step10Generating } from "./Step10Generating";
import {
  onboardingClient,
  initialOnboardingValues,
} from "@/lib/onboarding/onboardingClient";
import type { OnboardingFormValues } from "@/lib/onboarding/onboardingTypes";
import { ONBOARDING_CONSENT_VERSION } from "@/lib/onboarding/onboardingTypes";
import { partnerConsentEmailError } from "@/lib/onboarding/partnerConsent";
import { homeRouteForRole } from "@/lib/auth/routeGuards";
import { useAuth } from "@/lib/auth/AuthContext";

const TOTAL_STEPS = 8;

export function OnboardingWizard() {
  const router = useRouter();
  const { user, loading: authLoading, isAuthenticated } = useAuth();

  // ALL HOOKS MUST BE DECLARED BEFORE ANY CONDITIONAL EARLY RETURN.
  // React Error #310 is caused by calling hooks after an early return.
  // We use a lazy initializer on useState to restore the draft synchronously
  // on mount, avoiding the need for a separate useEffect after early returns.

  const [currentStep, setCurrentStep] = useState(1);

  const [values, setValues] = useState<OnboardingFormValues>(() => {
    const draft = onboardingClient.getDraft();
    return draft ?? initialOnboardingValues;
  });

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isGuestOneTimeUsed, setIsGuestOneTimeUsed] = useState(false);
  // Set when the server refuses a second free Snapshot, so the wizard can offer
  // the signup path instead of a bare error.
  const [guestLimitReached, setGuestLimitReached] = useState(false);

  useEffect(() => {
    if (typeof window !== "undefined" && !isAuthenticated && !user) {
      const used = localStorage.getItem(GUEST_SNAPSHOT_STORAGE.used) === "true";
      setIsGuestOneTimeUsed(used);
    }
  }, [isAuthenticated, user]);

  // Auth + Role guard - declared BEFORE all early returns (Rules of Hooks)
  // Unauthenticated guests are welcomed to take the snapshot assessment!
  useEffect(() => {
    if (authLoading) return;
    if (user && user.role !== "member") {
      router.replace(homeRouteForRole(user.role));
    }
  }, [authLoading, user, router]);

  // Loading state while auth resolves
  if (authLoading) {
    return (
      <div className="min-h-screen bg-[#FBFBF9] flex items-center justify-center">
        <div className="flex flex-col items-center gap-4">
          <div className="relative flex items-center justify-center">
            <div className="absolute h-20 w-20 rounded-full bg-violet-500/15 blur-xl animate-pulse" />
            <div className="relative flex h-14 w-14 items-center justify-center rounded-2xl bg-linear-to-tr from-violet-600 to-indigo-600 shadow-xl text-white">
              <Compass className="h-7 w-7 animate-spin-slow" />
            </div>
          </div>
          <p className="text-xs font-semibold text-slate-500">Verifying your session...</p>
        </div>
      </div>
    );
  }


  // Unauthenticated guests proceed directly to answer questions

  // Partner guard - onboarding is ONLY for member accounts
  if (user && user.role === "partner") {
    return (
      <div className="min-h-screen bg-[#FBFBF9] flex items-center justify-center px-4">
        <div className="max-w-md w-full rounded-3xl border border-indigo-200/90 bg-white p-8 shadow-xl space-y-6 text-center animate-fadeIn">
          <div className="flex justify-center">
            <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-indigo-50 border border-indigo-200 text-indigo-600">
              <HeartHandshake className="h-7 w-7" />
            </div>
          </div>
          <div className="space-y-2">
            <h1 className="text-xl font-extrabold text-slate-900">Partner Account Detected</h1>
            <p className="text-sm text-slate-600 leading-relaxed">
              The 5-Minute Baseline Snapshot is tailored for women members
              tracking hormonal rhythms and symptoms. Partners do not take this
              assessment.
            </p>
            <p className="text-xs text-slate-500">
              Your partner companion portal delivers insights via the Consented
              Partner Digest and Men&apos;s Academy.
            </p>
          </div>
          <Link
            href="/partner"
            className="inline-flex items-center justify-center gap-2 w-full py-3.5 px-6 rounded-xl bg-linear-to-r from-indigo-600 to-violet-600 text-white font-bold text-sm hover:from-indigo-700 hover:to-violet-700 shadow-md transition-all cursor-pointer"
          >
            <span>Return to Partner home</span>
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </div>
    );
  }

  // Admin guard - admins manage the platform, they do not take member onboarding
  if (user && user.role === "admin") {
    return (
      <div className="min-h-screen bg-[#FBFBF9] flex items-center justify-center px-4">
        <div className="max-w-md w-full rounded-3xl border border-amber-200/90 bg-white p-8 shadow-xl space-y-6 text-center animate-fadeIn">
          <div className="flex justify-center">
            <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-amber-50 border border-amber-200 text-amber-600">
              <ShieldAlert className="h-7 w-7" />
            </div>
          </div>
          <div className="space-y-2">
            <h1 className="text-xl font-extrabold text-slate-900">Admin Account Detected</h1>
            <p className="text-sm text-slate-600 leading-relaxed">
              The 5-Minute Baseline Snapshot is exclusively for women member
              accounts. As an admin, please use the admin panel to manage the
              platform.
            </p>
            <p className="text-xs text-slate-500">
              Admin accounts manage platform settings, users, and system configurations.
            </p>
          </div>
          <Link
            href="/admin"
            className="inline-flex items-center justify-center gap-2 w-full py-3.5 px-6 rounded-xl bg-linear-to-r from-amber-500 to-orange-500 text-white font-bold text-sm hover:from-amber-600 hover:to-orange-600 shadow-md transition-all cursor-pointer"
          >
            <span>Go to Admin Panel</span>
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </div>
    );
  }

  // Authenticated member - render the wizard

  const updateValues = (fields: Partial<OnboardingFormValues>) => {
    setValues((prev) => {
      const updated = { ...prev, ...fields };
      onboardingClient.saveDraft(updated);
      return updated;
    });
  };

  const handleNext = () => {
    window.scrollTo({ top: 0, behavior: "smooth" });
    setErrorMessage(null);
    setCurrentStep((prev) => Math.min(prev + 1, 9));
  };

  const handleBack = () => {
    window.scrollTo({ top: 0, behavior: "smooth" });
    setErrorMessage(null);
    setCurrentStep((prev) => Math.max(prev - 1, 1));
  };

  const handleSubmit = async () => {
    if (!values.consentAccepted) {
      setErrorMessage("Review and accept the privacy notice before continuing.");
      setCurrentStep(3);
      return;
    }

    const partnerEmailError = partnerConsentEmailError(values);
    if (partnerEmailError) {
      setErrorMessage(partnerEmailError);
      setCurrentStep(9);
      return;
    }

    setIsSubmitting(true);
    setErrorMessage(null);

    // Unauthenticated visitors get one real Snapshot, produced by the AI Gateway
    // and enforced server-side. The browser only stores the result.
    if (!isAuthenticated || !user) {
      const result = await requestGuestSnapshot(values);

      if (!result.ok) {
        if (result.reason === "guest_limit_reached" || result.reason === "used") {
          setIsGuestOneTimeUsed(true);
          setGuestLimitReached(true);
          setErrorMessage(result.message);
          setIsSubmitting(false);
          return;
        }

        setErrorMessage(result.message);
        setIsSubmitting(false);
        return;
      }

      setIsSubmitting(false);
      setCurrentStep(10);
      return;
    }

    try {
      const result = await onboardingClient.submitAssessment(values);
      if (!result.success && result.message.includes("Authentication required")) {
        if (typeof window !== "undefined") {
          sessionStorage.setItem("hercompass_guest_assessment", JSON.stringify(values));
        }
        setCurrentStep(10);
        return;
      }

      if (!result.success) {
        setErrorMessage(result.message || "Failed to submit assessment.");
        setIsSubmitting(false);
        return;
      }

      setCurrentStep(10);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "An unexpected error occurred.";
      setErrorMessage(message);
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FBFBF9] flex flex-col">
      {currentStep > 1 && currentStep <= 9 && (
        <OnboardingProgressHeader
          currentStep={currentStep - 1}
          totalSteps={TOTAL_STEPS}
          onBack={handleBack}
          canGoBack={currentStep > 1}
          estimatedMinutes={Math.max(1, Math.round((TOTAL_STEPS - currentStep + 1) * 0.5))}
        />
      )}

      <main className="flex-1 flex flex-col justify-center py-8 px-4 sm:px-6">
        <div className="relative mx-auto w-full max-w-2xl">
          <div className="absolute top-1/4 left-1/2 -translate-x-1/2 -translate-y-1/2 w-125 h-87.5 bg-linear-to-tr from-violet-200/35 via-rose-100/25 to-amber-100/15 blur-[100px] pointer-events-none" />

          {errorMessage && (
            <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs font-semibold text-rose-700 shadow-sm animate-fadeIn">
              <p>{errorMessage}</p>
              {guestLimitReached && (
                <Link
                  href="/register?from=/snapshot&source=guest_snapshot"
                  className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-linear-to-r from-violet-600 to-indigo-600 px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:from-violet-700 hover:to-indigo-700"
                >
                  <span>Create a free account</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              )}
            </div>
          )}

          <div className="relative z-10">
            {currentStep === 1 && <Step1Welcome onStart={handleNext} />}
            {currentStep === 2 && <Step2WhyHerCompass onNext={handleNext} />}
            {currentStep === 3 && (
              <Step3PrivacyConsent
                accepted={values.consentAccepted}
                onChange={(consentAccepted) =>
                  updateValues({
                    consentAccepted,
                    consentVersion: consentAccepted ? ONBOARDING_CONSENT_VERSION : "",
                  })
                }
                onNext={handleNext}
              />
            )}
            {currentStep === 4 && (
              <Step2Stage values={values} onChange={updateValues} onNext={handleNext} />
            )}
            {currentStep === 5 && (
              <Step3GoalsAndSymptoms values={values} onChange={updateValues} onNext={handleNext} />
            )}
            {currentStep === 6 && (
              <Step5SleepEnergy values={values} onChange={updateValues} onNext={handleNext} />
            )}
            {currentStep === 7 && (
              <Step6Lifestyle values={values} onChange={updateValues} onNext={handleNext} />
            )}
            {currentStep === 8 && (
              <Step7Mood values={values} onChange={updateValues} onNext={handleNext} />
            )}
            {currentStep === 9 && (
              <Step8PriorityAndPartner
                values={values}
                onChange={updateValues}
                onSubmit={handleSubmit}
                isSubmitting={isSubmitting}
              />
            )}
            {currentStep === 10 && (
              <Step10Generating
                onComplete={() => {
                  // Direct both guests and members directly to view their Snapshot!
                  router.push("/snapshot");
                }}
              />
            )}
          </div>
        </div>
      </main>
    </div>
  );
}