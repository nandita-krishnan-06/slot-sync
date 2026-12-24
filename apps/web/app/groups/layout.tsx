import type { ReactNode } from "react";
import { AppShell } from "@/components/app-shell";
import "@/app/people/people.css";

// The Groups list draws the People header and tabs itself (Task 037e).
export default function Layout({ children }: { children: ReactNode }) {
  return <AppShell>{children}</AppShell>;
}
