import Link from "next/link";
import { BackendStatus } from "./backend-status";

export default function HomePage() {
  return (
    <main className="min-h-dvh bg-slate-50 px-5 py-12 text-slate-950 sm:py-20">
      <div className="mx-auto max-w-lg space-y-6">
        <header className="space-y-2">
          <h1 className="text-4xl font-semibold">SlotSync</h1>
          <p className="text-slate-700">Engineering foundation milestone</p>
        </header>
        <nav aria-label="Account" className="flex gap-4">
          <Link href="/sign-in" className="text-blue-800 underline">
            Sign in
          </Link>
          <Link href="/sign-up" className="text-blue-800 underline">
            Create an account
          </Link>
        </nav>
        <section
          aria-labelledby="backend-status-heading"
          className="space-y-3 rounded-lg border border-slate-300 bg-white p-5"
        >
          <h2 id="backend-status-heading" className="text-lg font-semibold">
            Backend connection
          </h2>
          <BackendStatus />
        </section>
      </div>
    </main>
  );
}
