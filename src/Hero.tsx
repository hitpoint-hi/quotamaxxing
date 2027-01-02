import { useState } from "react";
import {
  BookOpen,
  Boxes,
  FileText,
  Terminal,
  ShieldAlert,
  ChevronDown,
  X,
  BadgeCheck,
} from "lucide-react";
import { catalog, verifiedSourceCount } from "./browser-catalog.ts";
import { categories } from "./types.ts";

const safety = catalog.find((p) => p.id === "skills-provenance")!.posts[0];
const jfrog =
  "https://research.jfrog.com/post/leaderboardcoup-skills-sh-campaign-windows-infostealer/";

function Illustration() {
  const heights = [
    1, 1, 1, 1, 1, 2, 2, 1, 2, 2, 2, 3, 3, 3, 2, 2, 3, 3, 4, 5, 5, 4, 4, 3, 4,
    5, 6, 6, 7, 6, 5, 5, 6, 7, 8, 10, 11, 9, 8, 7, 8, 9, 11, 12, 14, 15, 13, 12,
    11, 12, 14, 16, 18, 20, 22,
  ];
  return (
    <svg
      className="chart"
      aria-hidden="true"
      viewBox="0 0 520 180"
      fill="currentColor"
    >
      <defs>
        <pattern id="dots" width="8" height="8" patternUnits="userSpaceOnUse">
          <circle cx="3" cy="3" r=".9" />
        </pattern>
        <pattern id="bars" width="8" height="6" patternUnits="userSpaceOnUse">
          <rect width="6" height="4" />
        </pattern>
      </defs>
      <rect width="520" height="168" fill="url(#dots)" opacity=".22" />
      {heights.map((height, i) => (
        <g key={i}>
          <rect
            x={8 * i}
            y={162 - height * 6}
            width="6"
            height={height * 6}
            fill="url(#bars)"
            opacity={0.2 + i / 75}
          />
          <rect x={8 * i} y={162 - height * 6} width="6" height="4" />
        </g>
      ))}
      <image href="/flame.svg" x="456" y="4" width="40" height="50" />
      {[
        [448, 4],
        [496, 32],
        [456, 12],
        [508, 12],
        [464, 64],
        [496, 52],
      ].map(([x, y]) => (
        <rect key={`${x},${y}`} x={x} y={y} width="4" height="4" />
      ))}
    </svg>
  );
}

export function Hero({ onDismissNotice }: { onDismissNotice?: () => void } = {}) {
  const [dismissed, setDismissed] = useState(false);
  return (
    <>
      <section className="hero">
        <div>
          <h1>
            Invest spare quota now.
            <br />
            Compound forever at 1x.
          </h1>
          <div className="stats">
            <span>
              <BookOpen />
              {catalog.length} playbooks
            </span>
            <span>
              <Boxes />
              {categories.length} categories
            </span>
            <span title="Community playbooks can cite multiple posts. Source verification comes from the supplied research.">
              <BadgeCheck />
              {verifiedSourceCount}{" "}
              verified X sources
            </span>
            <div className="stats-links">
              <a href="/llms.txt">
                <FileText />
                llms.txt
              </a>
              <a href="/skills/quotamaxx/SKILL.md">
                <Terminal />
                /quotamaxx skill
              </a>
            </div>
          </div>
        </div>
        <Illustration />
      </section>
      {!dismissed && (
        <aside className="notice">
          <details>
            <summary>
              <ShieldAlert />
              <strong>Supply-chain safety notice</strong>
              <span className="warn">
                Verify skills before installing.{" "}
                <span className="extra">Check the publisher and code.</span>
              </span>
              <ChevronDown className="caret" />
            </summary>
            <div>
              On December 21, 2026,{" "}
              <a href={jfrog} target="_blank" rel="noreferrer">
                JFrog’s LeaderboardCoup report
              </a>{" "}
              documented malicious skills at the top of skills.sh. Check the
              publisher and inspect the code before installing, even when badges
              look safe.{" "}
              <a href={safety.url} target="_blank" rel="noreferrer">
                {safety.author} on X
              </a>
            </div>
          </details>
          <button
            className="icon"
            aria-label="Dismiss safety notice"
            onClick={() => {
              setDismissed(true);
              onDismissNotice?.();
            }}
          >
            <X />
          </button>
        </aside>
      )}
    </>
  );
}
