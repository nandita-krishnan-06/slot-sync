"use client";

import { useEffect, useRef, useState } from "react";

const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://127.0.0.1:8000";
const REQUEST_TIMEOUT_MS = 5000;

type ConnectionState =
  | { status: "idle" | "loading" | "success" }
  | { status: "failure"; message: string };

const statusMessages = {
  idle: "Connection has not been checked yet.",
  loading: "Checking backend connection…",
  success: "Connected to the backend.",
};

export function BackendStatus() {
  const [connection, setConnection] = useState<ConnectionState>({
    status: "idle",
  });
  const activeRequest = useRef<{
    controller: AbortController;
    timeout: ReturnType<typeof setTimeout>;
  } | null>(null);

  useEffect(() => {
    return () => {
      const request = activeRequest.current;
      if (!request) return;

      activeRequest.current = null;
      clearTimeout(request.timeout);
      request.controller.abort();
    };
  }, []);

  async function checkConnection() {
    if (activeRequest.current) return;

    const controller = new AbortController();
    const request = {
      controller,
      timeout: setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS),
    };
    activeRequest.current = request;
    setConnection({ status: "loading" });

    try {
      const response = await fetch(
        `${API_BASE_URL.replace(/\/+$/, "")}/api/v1/health`,
        {
          signal: controller.signal,
          cache: "no-store",
          credentials: "omit",
        },
      );
      if (activeRequest.current !== request) return;

      if (!response.ok) {
        setConnection({
          status: "failure",
          message: `Backend returned HTTP ${response.status}. Try again.`,
        });
        return;
      }

      const body: unknown = await response.json();
      if (activeRequest.current !== request) return;

      if (
        typeof body !== "object" ||
        body === null ||
        !("status" in body) ||
        body.status !== "ok"
      ) {
        setConnection({
          status: "failure",
          message: "Backend returned an unexpected response. Try again.",
        });
        return;
      }

      setConnection({ status: "success" });
    } catch (error) {
      if (activeRequest.current !== request) return;

      let message =
        "Could not reach the backend. Check that it is running and try again.";
      if (controller.signal.aborted) {
        message = "Backend request timed out. Try again.";
      } else if (error instanceof SyntaxError) {
        message = "Backend returned invalid JSON. Try again.";
      }
      setConnection({ status: "failure", message });
    } finally {
      clearTimeout(request.timeout);
      if (activeRequest.current === request) activeRequest.current = null;
    }
  }

  return (
    <>
      <p role="status" className="min-h-6 text-ink">
        {connection.status === "failure"
          ? connection.message
          : statusMessages[connection.status]}
      </p>
      <button
        type="button"
        onClick={checkConnection}
        disabled={connection.status === "loading"}
        className="rounded-control bg-accent px-4 py-2.5 text-sm font-semibold text-on-accent hover:bg-accent-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:cursor-wait disabled:opacity-60"
      >
        Check backend connection
      </button>
    </>
  );
}
