import type { Metadata } from "next";
import { IdentityStudy } from "./study";
import "./fonts.css";
import "./identity.css";

export const metadata: Metadata = {
  title: "Identity study · SlotSync Laboratory",
};

export default function IdentityPage() {
  return <IdentityStudy />;
}
