import { memo, useEffect, useState } from "react";

type KatexModule = typeof import("katex");

let katexLoaded: KatexModule | null = null;
let katexPromise: Promise<KatexModule> | null = null;

function loadKatex(): Promise<KatexModule> {
  if (katexLoaded) return Promise.resolve(katexLoaded);
  if (!katexPromise) {
    katexPromise = Promise.all([
      import("katex"),
      import("katex/dist/katex.min.css"),
    ]).then(([mod]) => {
      const resolved = ("default" in mod && mod.default ? mod.default : mod) as KatexModule;
      katexLoaded = resolved;
      return resolved;
    });
  }
  return katexPromise;
}

/**
 * Lightweight fallback formatter shown for a single frame while KaTeX lazy-loads.
 */
export function prettifyMathFallback(raw: string): string {
  let out = raw.trim();
  out = out.replace(/\\binom\{([^{}]+)\}\{([^{}]+)\}/g, "C($1, $2)");
  out = out.replace(/\\frac\{([^{}]+)\}\{([^{}]+)\}/g, "($1)/($2)");
  out = out.replace(/\\text\{([^{}]+)\}/g, "$1");
  out = out.replace(/\\left|\\right|\\;|\\,|\\!/g, "");
  const replacements: Array<[RegExp, string]> = [
    [/\\implies|\\Rightarrow/g, "⇒"],
    [/\\to\b/g, "→"],
    [/\\le\b/g, "≤"],
    [/\\ge\b/g, "≥"],
    [/\\neq\b/g, "≠"],
    [/\\pm\b/g, "±"],
    [/\\times\b/g, "×"],
    [/\\cdot\b/g, "·"],
    [/\\infty\b/g, "∞"],
    [/\\iiint\b/g, "∭"],
    [/\\iint\b/g, "∬"],
    [/\\int\b/g, "∫"],
    [/\\sum\b/g, "∑"],
    [/\\partial\b/g, "∂"],
    [/\\nabla\b/g, "∇"],
    [/\\alpha\b/g, "α"],
    [/\\beta\b/g, "β"],
    [/\\lambda\b/g, "λ"],
    [/\\mu\b/g, "μ"],
    [/\\sigma\b/g, "σ"],
    [/\\theta\b/g, "θ"],
    [/\\pi\b/g, "π"],
    [/\\mid\b/g, "|"],
    [/\\in\b/g, "∈"],
    [/\\cup\b/g, "∪"],
    [/\\cap\b/g, "∩"],
    [/\\dots\b/g, "…"],
  ];
  for (const [re, rep] of replacements) {
    out = out.replace(re, rep);
  }
  return out;
}

interface MathFormulaProps {
  tex: string;
  displayMode?: boolean;
}

export const MathFormula = memo(function MathFormula({
  tex,
  displayMode = false,
}: MathFormulaProps) {
  const [katex, setKatex] = useState<KatexModule | null>(() => katexLoaded);

  useEffect(() => {
    if (katexLoaded) {
      setKatex(katexLoaded);
      return;
    }
    let alive = true;
    void loadKatex().then((mod) => {
      if (alive) setKatex(mod);
    });
    return () => {
      alive = false;
    };
  }, []);

  if (!katex) {
    if (displayMode) {
      return (
        <div
          className="my-2 overflow-x-auto rounded-xl px-4 py-3 text-center font-serif text-sm tracking-wide"
          style={{
            background: "var(--bg-inset)",
            border: "1px solid var(--border-subtle)",
            color: "var(--text-primary)",
          }}
        >
          {prettifyMathFallback(tex)}
        </div>
      );
    }
    return (
      <span
        className="rounded px-1 py-0.5 font-serif text-[13px] tracking-wide"
        style={{
          background: "var(--accent-soft)",
          color: "var(--text-primary)",
        }}
      >
        {prettifyMathFallback(tex)}
      </span>
    );
  }

  let html = "";
  try {
    html = katex.renderToString(tex.trim(), {
      displayMode,
      throwOnError: false,
      strict: false,
      trust: false,
    });
  } catch {
    html = "";
  }

  if (!html) {
    return <span>{prettifyMathFallback(tex)}</span>;
  }

  if (displayMode) {
    return (
      <div
        className="my-2.5 overflow-x-auto rounded-xl px-4 py-3 text-center"
        style={{
          background: "var(--bg-inset)",
          border: "1px solid var(--border-subtle)",
          color: "var(--text-primary)",
        }}
        // Safe: KaTeX runs with trust: false (disallows raw HTML/scripts/links)
        dangerouslySetInnerHTML={{ __html: html }}
      />
    );
  }

  return (
    <span
      className="study-inline-math inline-block align-baseline rounded px-1 py-0.5"
      style={{
        background: "var(--accent-soft)",
        color: "var(--text-primary)",
      }}
      // Safe: KaTeX runs with trust: false
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
});
