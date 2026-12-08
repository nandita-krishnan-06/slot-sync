export const DEFAULT_AFTER_SIGN_IN = "/home";

/**
 * Accept only same-origin relative paths for post-sign-in redirects.
 * Anything else falls back to /home, which prevents open redirects such as
 * `?next=https://evil.example` or `?next=//evil.example`.
 */
export function safeNextPath(value: unknown): string {
  if (typeof value !== "string" || value.length === 0 || value.length > 512) {
    return DEFAULT_AFTER_SIGN_IN;
  }
  if (
    !value.startsWith("/") ||
    value.startsWith("//") ||
    value.startsWith("/\\")
  ) {
    return DEFAULT_AFTER_SIGN_IN;
  }
  // Control characters and backslashes can be normalised into a host by browsers.
  if (/[\u0000-\u001f\u007f\\]/.test(value)) {
    return DEFAULT_AFTER_SIGN_IN;
  }
  return value;
}
