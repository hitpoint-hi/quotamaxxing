import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Check, Copy, Link } from "lucide-react";

const useClientLayoutEffect =
  typeof document !== "undefined" ? useLayoutEffect : useEffect;

export const COPY_TOKEN_KEY = "qm:copy-token";
export class StaleCopyError extends Error {}
let latestCopy = 0;

export function invalidateCopies() {
  latestCopy += 1;
}

function writeCopyToken(token: string) {
  try {
    localStorage.setItem(COPY_TOKEN_KEY, token);
    return true;
  } catch {
    return false;
  }
}

function readCopyToken() {
  try {
    return localStorage.getItem(COPY_TOKEN_KEY);
  } catch {
    return null;
  }
}

function clearCopyToken(token: string) {
  try {
    if (localStorage.getItem(COPY_TOKEN_KEY) === token) {
      localStorage.removeItem(COPY_TOKEN_KEY);
    }
  } catch {
    /* Storage may be unavailable. */
  }
}

export async function copyText(
  text: string,
  isCurrent: () => boolean = () => true,
) {
  const seq = ++latestCopy;
  const myToken = `${Date.now()}-${seq}-${Math.random().toString(36).slice(2)}`;
  const tokenStored = writeCopyToken(myToken);
  let lostOwnership = false;
  const onBlur = () => {
    lostOwnership = true;
  };
  const onVisibility = () => {
    if (typeof document !== "undefined" && document.hidden)
      lostOwnership = true;
  };
  if (
    typeof window !== "undefined" &&
    typeof window.addEventListener === "function"
  ) {
    window.addEventListener("blur", onBlur);
  }
  if (
    typeof document !== "undefined" &&
    typeof document.addEventListener === "function"
  ) {
    document.addEventListener("visibilitychange", onVisibility);
  }
  const fresh = () =>
    seq === latestCopy &&
    isCurrent() &&
    !lostOwnership &&
    (!tokenStored || readCopyToken() === myToken);
  try {
    if (navigator.clipboard) {
      try {
        await navigator.clipboard.writeText(text);
        if (!fresh()) throw new StaleCopyError("Copy superseded");
        return;
      } catch (error) {
        if (error instanceof StaleCopyError) throw error;
        /* Fall back on HTTP and restricted browsers only while still current. */
      }
    }
    if (!fresh()) throw new StaleCopyError("Copy superseded");
    const el = document.createElement("textarea");
    el.value = text;
    el.className = "clipboard";
    const focused = document.activeElement as HTMLElement | null;
    (document.querySelector("dialog[open]") ?? document.body).append(el);
    try {
      el.select();
      if (!document.execCommand("copy")) throw Error("Copy blocked");
    } finally {
      el.remove();
      focused?.focus({ preventScroll: true });
    }
  } finally {
    if (
      typeof window !== "undefined" &&
      typeof window.removeEventListener === "function"
    ) {
      window.removeEventListener("blur", onBlur);
    }
    if (
      typeof document !== "undefined" &&
      typeof document.removeEventListener === "function"
    ) {
      document.removeEventListener("visibilitychange", onVisibility);
    }
    if (tokenStored) clearCopyToken(myToken);
  }
}

export function CopyButton({
  value,
  label = "Copy Prompt",
  link = false,
}: {
  value: string;
  label?: string;
  link?: boolean;
}) {
  const [copied, setCopied] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const manualRef = useRef<HTMLTextAreaElement>(null);
  const prevValueRef = useRef(value);
  const timeout = useRef<number>(undefined);
  const mounted = useRef(true);
  const request = useRef(0);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      request.current += 1;
      clearTimeout(timeout.current);
    };
  }, []);
  useClientLayoutEffect(() => {
    if (prevValueRef.current !== value) {
      prevValueRef.current = value;
      const manual = manualRef.current;
      if (manual && manual === document.activeElement) {
        const fallback =
          buttonRef.current?.isConnected
            ? buttonRef.current
            : manual
                .closest("dialog")
                ?.querySelector<HTMLElement>("#dialog-title");
        fallback?.focus({ preventScroll: true });
      }
      setCopied(false);
      setBlocked(false);
    }
    return () => {
      request.current += 1;
      clearTimeout(timeout.current);
    };
  }, [value]);
  async function copy() {
    const id = ++request.current;
    const isCurrent = () => mounted.current && request.current === id;
    try {
      await copyText(value, isCurrent);
      if (!isCurrent()) return;
      setCopied(true);
      setBlocked(false);
      clearTimeout(timeout.current);
      timeout.current = window.setTimeout(() => setCopied(false), 1800);
    } catch (error) {
      if (!isCurrent() || error instanceof StaleCopyError) return;
      setCopied(false);
      setBlocked(true);
    }
  }
  return (
    <>
      <button
        ref={buttonRef}
        className={link ? "secondary" : "primary"}
        onClick={copy}
        aria-live="polite"
      >
        {copied ? (
          <>
            <Check />
            Copied
          </>
        ) : (
          <>
            {link ? <Link /> : <Copy />}
            {label}
          </>
        )}
      </button>
      {blocked && (
        <label className="manual">
          Copy manually
          <textarea
            ref={manualRef}
            autoFocus
            readOnly
            value={value}
            onFocus={(e) => e.target.select()}
          />
        </label>
      )}
    </>
  );
}
