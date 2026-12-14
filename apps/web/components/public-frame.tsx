import Link from "next/link";
import type { ReactNode } from "react";
import { BrandMark, Wordmark } from "@/components/brand";

/**
 * The signed-out frame (Task 034b): the brand on warm paper above the
 * page, without any application navigation, for sign-in, sign-up,
 * password reset, onboarding and invitation pages (decision 111 keeps the
 * shell off these). The theme switch is not here, because without an
 * account the device setting is the better default once 034e makes it so.
 */
export function PublicFrame({
  children,
  width = "sm",
}: {
  children: ReactNode;
  /** Matches the page's own column so the brand lines up with it. */
  width?: "sm" | "lg";
}) {
  return (
    <div className="min-h-dvh bg-paper text-ink">
      <header className="px-5 pt-8 sm:pt-12">
        <div className={`mx-auto ${width === "lg" ? "max-w-lg" : "max-w-sm"}`}>
          <Link
            href="/"
            className="flex w-fit items-center gap-2 text-2xl focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-focus"
          >
            <BrandMark size={30} tone="colour" />
            <Wordmark />
          </Link>
        </div>
      </header>
      {children}
    </div>
  );
}
