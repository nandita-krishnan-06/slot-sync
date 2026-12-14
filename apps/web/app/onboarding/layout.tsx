import type { ReactNode } from "react";
import { PublicFrame } from "@/components/public-frame";

export default function Layout({ children }: { children: ReactNode }) {
  return <PublicFrame width="lg">{children}</PublicFrame>;
}
