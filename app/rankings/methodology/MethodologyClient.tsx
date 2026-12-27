"use client";

import type { ReactNode } from "react";
import WorkspaceShell from "../WorkspaceShell";
import { useTheme } from "../hooks";
import "../rankings.css";

export default function MethodologyClient({ children }: { children: ReactNode }) {
  const [theme, toggleTheme] = useTheme();
  return <WorkspaceShell theme={theme} onToggleTheme={toggleTheme} section="RANKINGS" topline="Methodology">{children}</WorkspaceShell>;
}
