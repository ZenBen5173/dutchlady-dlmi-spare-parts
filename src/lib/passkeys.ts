"use client";
/**
 * Biometric sign-in (passkeys / WebAuthn) on top of Supabase Auth.
 *
 * A passkey is a key pair kept on the device (iCloud Keychain, Google Password Manager, Windows Hello…). The phone or
 * laptop unlocks it with Face ID, a fingerprint or the device PIN; Supabase only ever stores the public half.
 * Supabase must have passkeys switched on (Authentication → Passkeys) with a relying party that matches the site.
 */

/** The browser can do WebAuthn at all. */
export function passkeysSupported() {
  return typeof window !== "undefined" && "PublicKeyCredential" in window && window.isSecureContext;
}

/** The device has a built-in unlock (Face ID, Touch ID, fingerprint, Windows Hello). */
export async function biometricsAvailable() {
  if (!passkeysSupported()) return false;
  try {
    return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
  } catch {
    return false;
  }
}

// whether we already offered to set it up for this user on this device
const offerKey = (userId: string) => `dlmi-passkey-offer:${userId}`;
export const offerSeen = (userId: string) => typeof window !== "undefined" && !!localStorage.getItem(offerKey(userId));
export const markOfferSeen = (userId: string, value: "done" | "dismissed") => localStorage.setItem(offerKey(userId), value);

/** A short message for the user, or null when they simply cancelled the prompt. */
export function passkeyErrorMessage(error: unknown): string | null {
  const e = error as { code?: string; name?: string; message?: string; cause?: { name?: string } } | null;
  const code = e?.code ?? "";
  const name = e?.cause?.name ?? e?.name ?? "";
  if (code === "ERROR_CEREMONY_ABORTED" || name === "NotAllowedError" || name === "AbortError") return null;
  if (code === "passkey_disabled") return "Biometric sign-in isn't switched on for this site yet.";
  if (code === "webauthn_credential_not_found")
    return "This device isn't set up yet. Sign in with your password once, then turn on biometric sign-in.";
  if (code === "webauthn_credential_exists" || code === "ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED")
    return "This device is already set up.";
  if (code === "too_many_passkeys") return "You've added the most devices allowed. Remove one first.";
  if (code === "webauthn_challenge_expired") return "That took too long. Please try again.";
  if (code === "ERROR_INVALID_DOMAIN" || code === "ERROR_INVALID_RP_ID")
    return "Biometric sign-in isn't set up for this web address yet.";
  return "Biometric sign-in didn't work. Use your password instead.";
}
