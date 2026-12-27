"use client";

import * as React from "react";
import WorkspaceShell from "./WorkspaceShell";
import { useTheme } from "./hooks";
import "./rankings.css";

type ListProps = { apps: null; title: string };

/** Shows the hub's own ranking list (public/hub/ForgeList.jsx), which expects React as a global like every hub file. */
export default function RankingsPageClient({ children }: { children: React.ReactNode }) {
  const [theme, toggleTheme] = useTheme();
  const [List, setList] = React.useState<React.ComponentType<ListProps> | null>(null);
  React.useEffect(() => {
    let live = true;
    const w = window as unknown as { React?: typeof React; ForgeList?: React.ComponentType<ListProps> };
    w.React = React;
    // A plain hub script without exports; it sets window.ForgeList.
    import("@/public/hub/ForgeList.jsx").then(() => { if (live && w.ForgeList) setList(() => w.ForgeList!); }).catch(() => undefined);
    return () => { live = false; };
  }, []);
  return (
    <WorkspaceShell theme={theme} onToggleTheme={toggleTheme} section="RANKINGS" topline="Forge ranking">
      {List ? <List apps={null} title="College rankings" /> : children}
    </WorkspaceShell>
  );
}
