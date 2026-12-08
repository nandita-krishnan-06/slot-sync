import type { ReactNode } from "react";
import { Stamp } from "../identity/graphics";
import { SoftJoin } from "../identity/soft-join";
import { Shell } from "./shell";
import "../identity/fonts.css";
import "./score.css";
export const metadata = { title: "Common Ground · SlotSync" };
export default function Layout({ children }: { children: ReactNode }) {
  return (
    <Shell
      brand={
        <>
          <Stamp mark="pinch" ink="mono" size={30} />
          <SoftJoin className="cg-word" />
        </>
      }
    >
      {children}
    </Shell>
  );
}
