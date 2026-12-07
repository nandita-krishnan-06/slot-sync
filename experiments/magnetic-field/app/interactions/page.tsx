import type { Metadata } from "next";
import { InteractionStudy } from "./study";
import "../identity/fonts.css";
import "./interactions.css";

export const metadata: Metadata = {
  title: "Fluid controls · SlotSync Laboratory",
};

export default function InteractionsPage() {
  return <InteractionStudy />;
}
