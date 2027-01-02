import type { ReactNode } from "react";
import {
  Moon,
  Clock,
  Users,
  BrushCleaning,
  Shield,
  TestTubes,
  PanelsTopLeft,
  Gauge,
  BookOpen,
  FlaskConical,
  Eye,
  GitPullRequest,
  User,
} from "lucide-react";
import { categories, modes, agents, type BrowserPlaybook } from "./types.ts";

const icons = [
  BrushCleaning,
  Shield,
  TestTubes,
  PanelsTopLeft,
  Gauge,
  BookOpen,
  FlaskConical,
  Moon,
];

export function CardView({
  p,
  topAction,
  titleLink,
  credit,
  actions,
}: {
  p: BrowserPlaybook;
  topAction?: ReactNode;
  titleLink?: () => void;
  credit?: ReactNode;
  actions?: ReactNode;
}) {
  const n = categories.indexOf(p.category);
  const Icon = icons[n];
  return (
    <article>
      <div className="top">
        <span className={"badge tone" + n}>
          <Icon />
          {p.category}
        </span>
        {topAction}
      </div>
      <h2>
        {titleLink ? (
          <a
            href={"#" + p.id}
            onClick={(e) => {
              if (!e.metaKey && !e.ctrlKey && !e.shiftKey) {
                e.preventDefault();
                titleLink();
              }
            }}
          >
            {p.title}
          </a>
        ) : (
          p.title || "Your playbook title"
        )}
      </h2>
      <p>{p.summary || "Describe the result someone can expect."}</p>
      <div className="meta">
        <span>
          <Clock />
          {p.size.split(" ")[0]}
        </span>
        <span>
          {p.safety === modes[0] ? <Eye /> : <GitPullRequest />}
          {p.safety === modes[0] ? "Read-only" : "PR-producing"}
        </span>
        <span>
          {p.agent === agents[0] ? <User /> : <Users />}
          {p.agent === agents[0] ? "Single" : "Multi-agent"}
        </span>
      </div>
      {credit ?? (
        <div className="credits">{p.posts[0].author || "@author"}</div>
      )}
      {actions}
    </article>
  );
}
