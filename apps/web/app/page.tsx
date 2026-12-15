import Link from "next/link";
import { BackendStatus } from "./backend-status";
import { HEADING, LINK, SECTION } from "@/components/ui";

export default function HomePage() {
  return (
    <main className="min-h-dvh bg-paper px-5 py-12 text-ink sm:py-20">
      <div className="mx-auto max-w-lg space-y-6">
        <header className="space-y-2">
          <h1 className="text-4xl font-semibold">SlotSync</h1>
          <p className="text-ink-quiet">Engineering foundation milestone</p>
        </header>
        <nav aria-label="Account" className="flex gap-4">
          <Link href="/sign-in" className={LINK}>
            Sign in
          </Link>
          <Link href="/sign-up" className={LINK}>
            Create an account
          </Link>
        </nav>
        <section
          aria-labelledby="backend-status-heading"
          className={`space-y-3 ${SECTION}`}
        >
          <h2 id="backend-status-heading" className={HEADING}>
            Backend connection
          </h2>
          <BackendStatus />
        </section>
      </div>
    </main>
  );
}
