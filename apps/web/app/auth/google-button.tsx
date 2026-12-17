"use client";

import Script from "next/script";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { signInWithGoogle, signInWithGoogleIdToken } from "./actions";
import { BUTTON_SECONDARY } from "@/components/ui";
import { SubmitButton } from "@/components/ui/submit-button";

type GoogleId = {
  initialize: (config: Record<string, unknown>) => void;
  renderButton: (el: HTMLElement, options: Record<string, unknown>) => void;
};

declare global {
  interface Window {
    google?: { accounts: { id: GoogleId } };
  }
}

async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(text),
  );
  return Array.from(new Uint8Array(digest), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
}

/** The redirect flow through Supabase: used when Google's button can't be. */
function RedirectButton({ intent }: { intent?: "sign-in" }) {
  return (
    <form action={signInWithGoogle}>
      {intent ? <input type="hidden" name="intent" value={intent} /> : null}
      <SubmitButton className={`${BUTTON_SECONDARY} w-full`}>
        Continue with Google
      </SubmitButton>
    </form>
  );
}

/**
 * "Continue with Google" (Task 036, 2026-12-17). With a Google client id
 * configured, this shows Google's own button: Google's window then names
 * SlotSync's address rather than the Supabase project's, and the ID token
 * it returns is checked by Supabase (signInWithGoogleIdToken). Without a
 * client id, or if Google's script fails to load, it falls back to the
 * redirect flow.
 */
export function GoogleButton({
  clientId,
  next,
  intent,
}: {
  clientId?: string;
  next?: string;
  /** "sign-in" makes a brand-new account land on a "no account found" note. */
  intent?: "sign-in";
}) {
  const router = useRouter();
  const target = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<"loading" | "ready" | "busy" | "failed">(
    "loading",
  );

  const setup = useCallback(async () => {
    const google = window.google?.accounts.id;
    if (!clientId || !google || !target.current) return;
    // A fresh nonce per page: Google signs its hash into the token, and
    // Supabase checks the raw value, so a stolen token can't be replayed.
    const raw = crypto.randomUUID();
    const hashed = await sha256Hex(raw);
    google.initialize({
      client_id: clientId,
      nonce: hashed,
      ux_mode: "popup",
      use_fedcm_for_button: true,
      callback: async ({ credential }: { credential: string }) => {
        setState("busy");
        const result = await signInWithGoogleIdToken(
          credential,
          raw,
          next,
          intent,
        );
        if (result.ok) {
          router.replace(result.next);
          router.refresh();
        } else {
          setState("failed");
        }
      },
    });
    google.renderButton(target.current, {
      type: "standard",
      theme: "outline",
      size: "large",
      text: "continue_with",
      shape: "rectangular",
      width: target.current.clientWidth || 320,
    });
    setState("ready");
  }, [clientId, next, intent, router]);

  useEffect(() => {
    // The script may already be on the page after client navigation.
    if (window.google?.accounts.id) void setup();
  }, [setup]);

  if (!clientId) return <RedirectButton intent={intent} />;

  return (
    <div className="space-y-2">
      <Script
        src="https://accounts.google.com/gsi/client"
        strategy="afterInteractive"
        onReady={() => void setup()}
        onError={() => setState("failed")}
      />
      {state === "failed" ? (
        <>
          <p role="alert" className="text-sm text-danger">
            Google sign-in didn&apos;t work. Try again with the button below.
          </p>
          <RedirectButton intent={intent} />
        </>
      ) : null}
      <div
        ref={target}
        className={`flex min-h-11 w-full justify-center ${state === "failed" ? "hidden" : ""}`}
        aria-busy={state !== "ready"}
      />
      {state === "busy" ? (
        <p role="status" className="text-center text-sm text-ink-quiet">
          Signing you in…
        </p>
      ) : null}
    </div>
  );
}
