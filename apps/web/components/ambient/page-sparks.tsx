"use client";

import type { ReactNode } from "react";
import ClickSpark from "@/components/react-bits/ClickSpark";
import { useMotionAllowed } from "@/lib/use-motion";

/**
 * Small sparks where you click or tap inside a page (Task 037a; Nandita
 * asked on 18 Dec for sparks in place of a big ring, with a small reach).
 * The React Bits ClickSpark draws them on short-lived canvases over the
 * page and never takes a pointer event. Off whenever the Motion setting
 * says still.
 */
export function PageSparks({ children }: { children: ReactNode }) {
  const moving = useMotionAllowed();
  return (
    <ClickSpark
      disabled={!moving}
      sparkColor={["#e08a70", "#7088bc"]}
      sparkCount={8}
      sparkRadius={22}
      sparkSize={9}
      sparkWidth={2.5}
      duration={550}
      easing="ease-out"
      shape="line"
      style={{ height: "auto", isolation: "auto" }}
    >
      {children}
    </ClickSpark>
  );
}
