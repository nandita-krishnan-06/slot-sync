import Link from "next/link";
import type { ReactNode } from "react";
import { BrandMark, Wordmark } from "@/components/brand";
import "./public-frame.css";

/**
 * The signed-out frame (Task 034b, redesigned in Task 037g from the
 * milestone 19 approved design): a dark brand panel with slowly drifting
 * colours and one line on what SlotSync does, beside the page's form. On
 * a phone the panel is a short band above the form. There is no
 * application navigation here (decision 111), and no theme switch:
 * signed out, the page follows the device or the choice saved earlier on
 * this device. Reduced motion and Motion Off stop the drift through
 * app/globals.css.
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
    <div className="pub">
      <aside className="pub-panel" aria-hidden="true">
        <span className="pub-orb" />
        <span className="pub-orb" />
        <span className="pub-orb" />
        <p className="pub-line">See when your friends are free.</p>
        <p className="pub-sub">
          Add your timetable once. SlotSync finds the gaps you share.
        </p>
      </aside>
      <div className="pub-side" data-width={width}>
        <header className="pub-head">
          <Link href="/" className="pub-brand">
            <BrandMark size={30} tone="colour" />
            <Wordmark />
          </Link>
        </header>
        <div className="pub-main">{children}</div>
      </div>
    </div>
  );
}
