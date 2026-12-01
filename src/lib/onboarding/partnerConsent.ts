const PARTNER_EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Sharing consent identifies a recipient. The partner email is required only
 * while that consent is on; otherwise the field stays optional.
 */
export function partnerConsentEmailError(input: {
  partnerConsent: boolean;
  partnerEmail: string;
}): string | null {
  if (!input.partnerConsent) return null;

  const email = input.partnerEmail.trim();
  if (!email || !PARTNER_EMAIL_PATTERN.test(email)) {
    return "Partner email is required when you consent to share data.";
  }
  return null;
}
