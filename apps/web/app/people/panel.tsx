"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, type ReactNode } from "react";
import {
  motionAllowed,
  motionChoice,
  REDUCED_MOTION_QUERY,
} from "@/lib/motion";

/** Where the last friend card was tapped, so the panel grows from it. */
let origin: { x: number; y: number } | null = null;

/**
 * A friend's card on People (Task 037e). A real link to the panel's
 * address; a tap also remembers where it landed.
 */
export function CardLink({
  href,
  className,
  children,
  label,
}: {
  href: string;
  className: string;
  children: ReactNode;
  label: string;
}) {
  return (
    <Link
      href={href}
      scroll={false}
      className={className}
      aria-label={label}
      onClick={(event) => {
        const box = event.currentTarget.getBoundingClientRect();
        origin = { x: box.left + box.width / 2, y: box.top + box.height / 2 };
      }}
    >
      {children}
    </Link>
  );
}

/**
 * The panel a friend's profile opens in (Task 037e, approved design): from
 * the right, growing out of the card you tapped. Like the Timetable's
 * sheets it is a native <dialog> whose open state lives in the address:
 * open in the page without JavaScript, modal with it, and closing goes
 * back to `closeHref`.
 */
export function PersonPanel({
  closeHref,
  label,
  children,
  className = "pp-panel",
}: {
  closeHref: string;
  label: string;
  children: ReactNode;
  /** pp-panel slides in from the right; pp-modal sits in the middle. */
  className?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const router = useRouter();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (!dialog.matches(":modal")) {
      dialog.close();
      dialog.showModal();
      const from = origin;
      origin = null;
      const moves = motionAllowed(
        motionChoice(document.documentElement),
        matchMedia(REDUCED_MOTION_QUERY).matches,
      );
      if (from && moves) {
        const box = dialog.getBoundingClientRect();
        const at = `${from.x - box.left}px ${from.y - box.top}px`;
        dialog.animate(
          [
            { clipPath: `circle(40px at ${at})` },
            { clipPath: `circle(150% at ${at})` },
          ],
          { duration: 700, easing: "cubic-bezier(.6,0,.2,1)" },
        );
      }
    }
    // close() above queues a "close" event that arrives once the panel is
    // open again; that one is ignored.
    const onClose = () => {
      if (!dialog.open) router.replace(closeHref, { scroll: false });
    };
    dialog.addEventListener("close", onClose);
    return () => dialog.removeEventListener("close", onClose);
  }, [closeHref, router]);

  return (
    <dialog
      ref={ref}
      open
      aria-label={label}
      className={className}
      onClick={(event) => {
        // A click on the backdrop lands on the dialog itself, outside its box.
        const dialog = event.currentTarget;
        if (event.target !== dialog) return;
        const box = dialog.getBoundingClientRect();
        const inside =
          event.clientX >= box.left &&
          event.clientX <= box.right &&
          event.clientY >= box.top &&
          event.clientY <= box.bottom;
        if (!inside) dialog.close();
      }}
    >
      <Link
        href={closeHref}
        scroll={false}
        className="pp-close"
        aria-label="Close"
        onClick={(event) => {
          event.preventDefault();
          ref.current?.close();
        }}
      >
        <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
          <path
            d="M6 6l12 12M18 6 6 18"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
        </svg>
      </Link>
      {children}
    </dialog>
  );
}
