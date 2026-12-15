// Response headers for every page (Task 035a, release validation).
//
// No script or style directives: Next.js injects inline scripts, and a strict
// script policy needs per-request nonces, which would make every page dynamic.
// No form-action either: Google sign-in is a server action that redirects to
// the identity provider, and form-action also governs that redirect.
export const SECURITY_HEADERS: { key: string; value: string }[] = [
  // Nothing may frame SlotSync (clickjacking).
  {
    key: "Content-Security-Policy",
    value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'",
  },
  { key: "X-Frame-Options", value: "DENY" },
  // Browsers must not guess a different content type.
  { key: "X-Content-Type-Options", value: "nosniff" },
  // Invitation tokens live in paths, so other sites see the origin only.
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // Features SlotSync never uses. A file input's camera capture is unaffected.
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), browsing-topics=()",
  },
  // Browsers ignore this over plain http, so local development is unaffected.
  { key: "Strict-Transport-Security", value: "max-age=63072000" },
];
