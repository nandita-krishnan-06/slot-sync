// NEXT_PUBLIC_ variables are inlined into the browser bundle at build time,
// so each must be referenced literally. None of them is a secret: the
// publishable key is designed to be public, and the Data API it would unlock
// is disabled for application tables.

function required(name: string, value: string | undefined): string {
  if (!value) {
    throw new Error(
      `${name} is not set. Copy apps/web/.env.example to .env.local.`,
    );
  }
  return value;
}

/**
 * Whether the API reads timetable images. A host too small for image reading
 * (Task 035b) sets TIMETABLE_IMAGE_IMPORT=off here and EXTRACTION_IMAGES=false
 * on the API. Server-only and read per request, so no rebuild is needed.
 */
export function imageImportEnabled(): boolean {
  return process.env.TIMETABLE_IMAGE_IMPORT !== "off";
}

export function publicEnv() {
  return {
    supabaseUrl: required(
      "NEXT_PUBLIC_SUPABASE_URL",
      process.env.NEXT_PUBLIC_SUPABASE_URL,
    ),
    supabasePublishableKey: required(
      "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    ),
    apiBaseUrl: required(
      "NEXT_PUBLIC_API_BASE_URL",
      process.env.NEXT_PUBLIC_API_BASE_URL,
    ),
    siteUrl: required("NEXT_PUBLIC_SITE_URL", process.env.NEXT_PUBLIC_SITE_URL),
  };
}
