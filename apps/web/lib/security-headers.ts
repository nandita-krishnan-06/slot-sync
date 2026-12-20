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

/**
 * Cross-origin isolation for the timetable editor, where the image reader
 * runs (Task 038, decision D3). Browsers allow the reader's threads, 2 to 3
 * times faster, only on isolated pages. It stays off everywhere else: it
 * stops pop-ups talking back to the page, which Google sign-in needs.
 * "credentialless" still loads other sites' public images (profile photos)
 * without cookies; browsers that don't know it just read on one thread.
 */
export const READER_PAGE_HEADERS: { key: string; value: string }[] = [
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  { key: "Cross-Origin-Embedder-Policy", value: "credentialless" },
];

/**
 * The commit a deployment was built from, so the release workflow can tell
 * when the new version is live (Task 035c). Vercel sets VERCEL_GIT_COMMIT_SHA
 * at build time; the repository is public, so the value is not a secret.
 */
export function commitHeaders(
  commit: string | undefined,
): { key: string; value: string }[] {
  return commit && /^[0-9a-f]{7,40}$/.test(commit)
    ? [{ key: "X-SlotSync-Commit", value: commit }]
    : [];
}
