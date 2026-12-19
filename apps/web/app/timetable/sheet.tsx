"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, type ReactNode } from "react";

/**
 * The Timetable's side sheet (Task 037d, plan D7): adding or changing a
 * class, a day's changes, semester settings. Which sheet is open lives in
 * the address, so the server renders its form and Back closes it.
 *
 * It is a native <dialog>. Without JavaScript it is simply open in the
 * page; with JavaScript it becomes modal (focus moves in and stays, Escape
 * and the backdrop close it) and closing goes back to `closeHref`.
 */
export function Sheet({
  title,
  closeHref,
  children,
}: {
  title: string;
  closeHref: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const router = useRouter();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (!dialog.matches(":modal")) {
      dialog.close();
      dialog.showModal();
    }
    // close() above queues a "close" event that arrives after showModal();
    // the sheet is open again by then, so that one is ignored.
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
      aria-labelledby="sheet-title"
      className="tt-sheet"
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
      <div className="tt-sheet-head">
        <h2 id="sheet-title">{title}</h2>
        <Link
          href={closeHref}
          scroll={false}
          className="tt-sheet-close"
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
      </div>
      <div className="tt-sheet-body">{children}</div>
    </dialog>
  );
}
