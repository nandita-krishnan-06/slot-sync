import Link from "next/link";

/**
 * The header of a settings page (Task 037f): a round button back to
 * Settings, then the title.
 */
export function SettingsHead({ title }: { title: string }) {
  return (
    <header className="st-head">
      <Link href="/settings" className="st-back" aria-label="Back to Settings">
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M15 5l-7 7 7 7" />
        </svg>
      </Link>
      <h1 className="pp-title">{title}</h1>
    </header>
  );
}
