/** shadcn's color tokens: its Tailwind theme, loaded in every preview, maps each `--x` to the class color `x`. */
export const STOCK_COLORS = [
  "background", "foreground", "card", "card-foreground", "popover", "popover-foreground", "primary", "primary-foreground", "secondary", "secondary-foreground",
  "muted", "muted-foreground", "accent", "accent-foreground", "destructive", "destructive-foreground", "border", "input", "ring",
];

const TRIPLET = /(--[\w-]+\s*:\s*)(-?[\d.]+(?:deg)?\s+[\d.]+%\s+[\d.]+%)(\s*[;}])/g;

/** Make uploaded CSS work in the preview, where nothing can be imported and Tailwind 4 runs without a config file. */
export function cleanCss(css: string): string {
  let out = css
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/@(?:import|plugin|config|source|reference|charset)\s+(?:url\([^)]*\)|not\s+)?\s*(?:inline\([^)]*\)|"[^"]*"|'[^']*')?[^;{]*(?:;|\{[^}]*\})/g, "")
    .replace(/@tailwind\s+[\w-]+\s*;/g, "")
    // Set by next/font in the app; without it they would point at nothing (or themselves).
    .replace(/(--font-([\w-]+)\s*:\s*)var\(--font-[\w-]+\)(?=\s*[;}])/g, (_, name: string, font: string) => name + (/mono|code/.test(font) ? "ui-monospace, monospace" : "system-ui, sans-serif"));
  // Tailwind 3 style: `--primary: 222 47% 11%`, used as hsl(var(--primary)).
  if (out.search(TRIPLET) >= 0) {
    out = out
      .replace(TRIPLET, "$1hsl($2)$3")
      .replace(/hsla?\(\s*var\((--[\w-]+)\)\s*\)/g, "var($1)")
      .replace(/hsla?\(\s*var\((--[\w-]+)\)\s*\/\s*([^()]+)\)/g, "hsl(from var($1) h s l / $2)");
  }
  return out.trim();
}

/** Color names the CSS defines for Tailwind classes: `--color-x` in @theme, and shadcn's names set anywhere. */
export function colorNames(css: string): string[] {
  const theme = [...css.matchAll(/--color-([a-zA-Z][\w-]*)\s*:/g)].map((m) => m[1]);
  const stock = [...css.matchAll(/--([a-z][\w-]*)\s*:/g)].map((m) => m[1]).filter((n) => STOCK_COLORS.includes(n));
  return [...new Set([...theme, ...stock])];
}
