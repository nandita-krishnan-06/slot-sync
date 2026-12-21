import type { ReactNode } from "react";
import { AppShell } from "@/components/app-shell";
import { PeopleTabs } from "@/components/people-tabs";

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <AppShell>
      <div className="pp-tabs-bar">
        <PeopleTabs current="groups" />
      </div>
      {children}
    </AppShell>
  );
}
