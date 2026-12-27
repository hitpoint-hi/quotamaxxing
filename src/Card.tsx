import {
  Moon,
  Clock,
  Users,
  ArrowRight,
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
import { Add, CopyButton, Credit, type Selection } from "./Actions.tsx";
import { categories, modes, agents, type Playbook } from "./catalog.ts";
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
export function Card({
  p,
  plan,
  open,
}: { p: Playbook } & (
  { plan: Selection; open: () => void } | { plan?: never; open?: never }
)) {
  const n = categories.indexOf(p.category);
  const Icon = icons[n];
  return (
    <article>
      <div className="top">
        <span className={"badge tone" + n}>
          <Icon />
          {p.category}
        </span>
        {plan && <Add plan={plan} p={p} compact />}
      </div>
      <h2>
        {open ? (
          <a
            href={"#" + p.id}
            onClick={(e) => {
              if (!e.metaKey && !e.ctrlKey && !e.shiftKey) {
                e.preventDefault();
                open();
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
      {plan ? (
        <Credit p={p} />
      ) : (
        <div className="credits">{p.posts[0].author || "@author"}</div>
      )}
      {open && (
        <div className="card-actions">
          <CopyButton value={p.prompt} />
          <button onClick={open}>
            View Full
            <ArrowRight />
          </button>
        </div>
      )}
    </article>
  );
}
