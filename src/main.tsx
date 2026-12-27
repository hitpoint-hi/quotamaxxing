import { useState, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
  ArrowLeft,
  Search,
  Sun,
  Moon,
  Layers,
  LayoutGrid,
  Clock,
  ShieldCheck,
  Users,
  ChevronDown,
  X,
} from "lucide-react";
import { catalog, type Playbook } from "./catalog.ts";
import {
  filter,
  keys,
  parseFilters,
  dimensions,
  type Filters,
} from "./engine.ts";
import {
  CopyButton,
  Plan,
  Detail,
  Drawer,
  type Selection,
} from "./Actions.tsx";
import { Card } from "./Card.tsx";
import { Submit } from "./Submit.tsx";
import { HANDOFF, REPO_URL } from "./config.ts";
import { legal as legalPages, pages } from "./pages.ts";
import { Hero } from "./Hero.tsx";
import "./style.css";

function local(key: string) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function save(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* Storage may be disabled. */
  }
}
const media = matchMedia("(prefers-color-scheme: dark)");
function Theme() {
  const [dark, set] = useState(() =>
    local("theme") ? local("theme") === "dark" : media.matches,
  );
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    const change = () => {
      if (!local("theme")) set(media.matches);
    };
    media.addEventListener("change", change);
    return () => media.removeEventListener("change", change);
  }, [dark]);
  return (
    <button
      className="icon theme"
      aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
      onClick={() => {
        save("theme", dark ? "light" : "dark");
        set(!dark);
      }}
    >
      {dark ? <Sun /> : <Moon />}
    </button>
  );
}
const facets = {
  category: ["Category", LayoutGrid],
  size: ["Burn Size", Clock],
  safety: ["Safety Mode", ShieldCheck],
  agent: ["Agent Mode", Users],
} as const;

function Toolbar({
  values,
  update,
  count,
}: {
  values: Filters;
  update: (f: Filters) => void;
  count: number;
}) {
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    function key(event: KeyboardEvent) {
      if (
        event.key === "/" &&
        !event.metaKey &&
        !event.ctrlKey &&
        !event.altKey &&
        !document.querySelector("dialog[open]") &&
        !(event.target instanceof HTMLInputElement) &&
        !(event.target instanceof HTMLTextAreaElement)
      ) {
        event.preventDefault();
        input.current?.focus();
      }
    }
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, []);
  return (
    <search>
      <div className="bar">
        <label className="search">
          <Search />
          <input
            type="search"
            aria-label="Search playbooks"
            placeholder="Search playbooks, prompts, @authors…"
            ref={input}
            value={values.q || ""}
            onChange={(e) => update({ ...values, q: e.target.value })}
          />
          {!values.q && <kbd>/</kbd>}
        </label>
        {keys.map((k) => {
          const [name, Icon] = facets[k];
          return (
            <label className={"facet" + (values[k] ? " active" : "")} key={k}>
              <Icon />
              <span>{values[k] || name}</span>
              <ChevronDown />
              <select
                aria-label={name}
                value={values[k] || ""}
                onChange={(e) => update({ ...values, [k]: e.target.value })}
              >
                <option value="">All</option>
                {dimensions[k].map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            </label>
          );
        })}
      </div>
      <div role="status">
        {Object.values(values).some(Boolean) && (
          <div className="results">
            {count} {count === 1 ? "playbook" : "playbooks"}
            <button onClick={() => update({})}>
              Clear filters
              <X />
            </button>
          </div>
        )}
      </div>
    </search>
  );
}

function Legal({ path }: { path: keyof typeof legalPages }) {
  const page = legalPages[path];
  return (
    <section className="legal">
      <a href="/">
        <ArrowLeft />
        All playbooks
      </a>
      <h1>{page.heading}</h1>
      {"updated" in page && <p>Last Updated {page.updated}</p>}
      {page.sections.map(({ heading, text }) => (
        <section key={heading}>
          <h2>{heading}</h2>
          <p>{text}</p>
        </section>
      ))}
      {path === "/privacy" && (
        <p>
          For attribution or removal requests,{" "}
          <a href={REPO_URL + "/issues"}>open an issue on GitHub</a>.
        </p>
      )}
    </section>
  );
}
const readUrl = () => ({
  filters: parseFilters(new URLSearchParams(location.search)),
  id: location.hash.slice(1),
});
function App() {
  const [{ filters, id }, setUrl] = useState(readUrl);
  const [show, setShow] = useState(false);
  const [list, setList] = useState<Playbook[]>(() => {
    try {
      const ids: unknown = JSON.parse(local("plan") || "[]");
      return Array.isArray(ids)
        ? [...new Set(ids)].flatMap((id) => catalog.filter((p) => p.id === id))
        : [];
    } catch {
      return [];
    }
  });
  const plan = {
    list,
    toggle(p: Playbook) {
      const next = list.includes(p)
        ? list.filter((row) => row !== p)
        : [...list, p];
      setList(next);
      save("plan", JSON.stringify(next.map((row) => row.id)));
    },
  };
  const path = location.pathname.replace(/\/(?:index\.html)?$/, "");
  const page =
    path === "/terms" || path === "/privacy" || path === "/submit" ? path : "/";
  const legal = page === "/terms" || page === "/privacy";
  const submit = page === "/submit";
  const current = !submit && !legal && catalog.find((p) => p.id === id);
  const matches = filter(filters);
  useEffect(() => {
    const sync = () => {
      setShow(false);
      setUrl(readUrl());
    };
    window.addEventListener("popstate", sync);
    window.addEventListener("hashchange", sync);
    return () => {
      window.removeEventListener("popstate", sync);
      window.removeEventListener("hashchange", sync);
    };
  }, []);
  useEffect(() => {
    document.title =
      (current ? current.title : pages[page].title) + " · QuotaMaxxing";
    const canonical = document.querySelector<HTMLLinkElement>(
      'link[rel="canonical"]',
    )!;
    canonical.href = new URL(page, canonical.href).href;
    document.querySelector<HTMLMetaElement>(
      'meta[property="og:url"]',
    )!.content = canonical.href;
    document.querySelector<HTMLMetaElement>(
      'meta[property="og:title"]',
    )!.content = document.title;
  }, [current, page]);
  function update(next: Filters) {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(next))
      if (value) query.set(key, value);
    history.replaceState(
      null,
      "",
      location.pathname + (query.size ? "?" + query : ""),
    );
    setUrl(readUrl());
  }
  function open(p: Playbook) {
    history.pushState({ detail: true }, "", "#" + p.id);
    setUrl(readUrl());
  }
  function close() {
    if (show) {
      setShow(false);
      return;
    }
    if (history.state?.detail) history.back();
    else update(filters);
  }
  return (
    <>
      <a className="skip" href="#content">
        Skip to content
      </a>
      <header className="mast">
        <div className="container">
          <a href="/" className="brand">
            <img src="/flame.svg" width="24" height="32" alt="" />
            QuotaMaxxing
          </a>
          <a className="submit-link" href={submit ? "/" : "/submit"}>
            {submit ? "Back" : "Submit"}
          </a>
          {!legal && !submit && (
            <div className="handoff">
              <CopyButton label="Hand to an agent" value={HANDOFF} />
            </div>
          )}
          <Theme />
          <button className="plan" onClick={() => setShow(true)}>
            <Layers />
            <strong className="plan-label">Burn Plan</strong>{" "}
            <span>{list.length}</span>
          </button>
        </div>
      </header>
      <main className="container" id="content" tabIndex={-1}>
        {submit ? (
          <Submit />
        ) : legal ? (
          <Legal path={page} />
        ) : (
          <>
            <Hero />
            <Toolbar values={filters} update={update} count={matches.length} />
            <section className="grid" aria-label="Playbooks">
              {matches.map((p) => (
                <Card key={p.id} p={p} open={() => open(p)} plan={plan} />
              ))}
            </section>
            {!matches.length && (
              <section className="empty">
                <h2>No playbooks match</h2>
                <p>Try a shorter search or clear a filter.</p>
              </section>
            )}
          </>
        )}
      </main>
      <footer className="container">
        <a href="/">QuotaMaxxing · quotamaxxing.dev</a>
        <a href="/submit">Submit</a>
        <a href="/privacy">Privacy</a>
        <a href="/terms">Terms</a>
        <a href="/prompts.json">prompts.json</a>
        <a href="/llms.txt">llms.txt</a>
      </footer>
      {show ? (
        <Drawer close={close} title={"Burn Plan (" + list.length + ")"}>
          <Plan plan={plan} close={close} />
        </Drawer>
      ) : (
        current && (
          <Drawer key={current.id} title={current.title} close={close}>
            <Detail p={current} plan={plan} />
          </Drawer>
        )
      )}
    </>
  );
}

createRoot(document.getElementById("root")!).render(<App />);
