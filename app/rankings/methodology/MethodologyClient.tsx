"use client";

import ForgeMethodology from "../ForgeMethodology";
import KickstartMethodology from "../KickstartMethodology";
import Methodology from "../Methodology";
import WorkspaceShell from "../WorkspaceShell";
import { useTheme } from "../hooks";
import "../rankings.css";

type Props = { count: number; generated: string; editions: Record<string, string> };

export default function MethodologyClient({ count, generated, editions }: Props) {
  const [theme, toggleTheme] = useTheme();
  return (
    <WorkspaceShell theme={theme} onToggleTheme={toggleTheme} section="RANKING METHODOLOGY" topline="Forge, career and Kickstart rankings">
      <div className="cf-page rk-page rk-methodpage">
        <header className="rk-header">
          <h1 className="cf-page-title">Our ranking methodology</h1>
          <p className="rk-lede">
            Forge has three rankings. The <a href="#forge">Forge ranking</a> averages the published lists. The{" "}
            <a href="#methodology">career ranking</a> is our own measure of where the majors you can reach lead. The{" "}
            <a href="#kickstart">Kickstart ranking</a> measures how well a college gets your career started. None of them is an
            estimate of your chance of getting in.
          </p>
        </header>
        <ForgeMethodology editions={editions} />
        <Methodology count={count} generated={generated} />
        <KickstartMethodology />
      </div>
    </WorkspaceShell>
  );
}
