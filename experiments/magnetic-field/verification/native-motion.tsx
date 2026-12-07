"use client";

import type { ComponentProps, ReactNode } from "react";

// Used only by the reference build to measure Motion's route-level transfer cost.
export const motion = {
  span({ children, className, "aria-hidden": hidden }: ComponentProps<"span">) {
    return (
      <span className={className} aria-hidden={hidden}>
        {children}
      </span>
    );
  },
  li({ children }: ComponentProps<"li">) {
    return <li>{children}</li>;
  },
};

export function MotionConfig({ children }: { children: ReactNode }) {
  return children;
}

export const AnimatePresence = MotionConfig;
