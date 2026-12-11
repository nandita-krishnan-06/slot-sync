import type { ReactNode } from "react";
import { AppShell } from "@/components/app-shell";
import { PeopleTabs } from "@/components/people-tabs";

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <AppShell>
      <PeopleTabs />
      {children}
    </AppShell>
  );
}
