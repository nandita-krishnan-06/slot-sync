import type { ReactNode } from "react";
import { AppShell } from "@/components/app-shell";
import "@/app/people/people.css";
import "./settings.css";

export default function Layout({ children }: { children: ReactNode }) {
  return <AppShell>{children}</AppShell>;
}
