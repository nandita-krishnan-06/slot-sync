"use client";

import { useRouter } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  useTransition,
} from "react";

/**
 * Live search (Task 037b, plan D2): the page searches as you pick. Each
 * change asks for the new address after a short pause (400 ms after the
 * last tap by default), and the server renders the result for it, exactly
 * as for a submitted form. While it loads, the results dim and say so.
 * Without JavaScript the form's Find times button does the same.
 */
type Live = {
  /** Ask for this query string after `delay` milliseconds. */
  go: (search: string, delay?: number) => void;
  /** Query strings this page asked for, newest last. */
  sent: string[];
  pending: boolean;
};

const LiveContext = createContext<Live>({
  go: () => {},
  sent: [],
  pending: false,
});

export function useLive(): Live {
  return useContext(LiveContext);
}

export const DEBOUNCE_MS = 400;

export function FindLive({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [sent, setSent] = useState<string[]>([]);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const go = useCallback(
    (search: string, delay = DEBOUNCE_MS) => {
      clearTimeout(timer.current);
      setSent((list) => [...list.slice(-19), search]);
      timer.current = setTimeout(() => {
        startTransition(() => {
          router.replace(`/find?${search}`, { scroll: false });
        });
      }, delay);
    },
    [router],
  );

  useEffect(() => () => clearTimeout(timer.current), []);

  return (
    <LiveContext value={{ go, sent, pending }}>
      <div className="find-live" data-pending={pending || undefined}>
        {children}
      </div>
    </LiveContext>
  );
}

/** "Updating…" while a search loads, for sighted and screen reader users. */
export function LiveStatus() {
  const { pending } = useLive();
  return (
    <p role="status" className="find-status">
      {pending ? "Updating…" : ""}
    </p>
  );
}
