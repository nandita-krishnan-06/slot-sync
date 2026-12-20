import type { ReactNode } from "react";
import { AppShell } from "@/components/app-shell";
import "./people.css";

// The People page draws its own tabs (with the request count); a person's
// page has none.
export default function Layout({ children }: { children: ReactNode }) {
  return <AppShell>{children}</AppShell>;
}
