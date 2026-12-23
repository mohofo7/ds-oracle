import type { UiState } from "../ui-states";

export type MechanicalSource = "typecheck" | "lint" | "axe" | "render";
export type GuidelineProblemSource = "ux" | "guidelines";
export interface Problem {
  source: MechanicalSource | GuidelineProblemSource;
  line?: number;
  message: string;
  /** Guideline chunk id for findings from the review. */
  guideline?: string;
}

/** Only mechanical problems decide success; guideline findings are advice. */
export const isMechanical = (p: Problem) => p.source !== "ux" && p.source !== "guidelines";

export interface RenderOutcome {
  ok: boolean;
  phase?: string;
  message?: string;
  violations?: { id: string; impact: string | null; help: string; targets: string[] }[];
}

/**
 * Render failures and serious/critical accessibility violations, as problems for the repair loop.
 * `skipContrast`: a brand kit chose the colors, so the model can't fix `color-contrast`.
 */
export function renderProblems(r: RenderOutcome, opts: { skipContrast?: boolean } = {}): Problem[] {
  if (!r.ok) return [{ source: "render", message: `${r.phase ?? "render"} error: ${r.message ?? "unknown"}` }];
  return (r.violations ?? [])
    .filter((v) => (v.impact === "serious" || v.impact === "critical") && !(opts.skipContrast && v.id === "color-contrast"))
    .map((v) => ({ source: "axe", message: `${v.id} (${v.impact}): ${v.help}. Elements: ${v.targets.join(", ")}` }));
}

/** Problems of one extra state that the normal screen doesn't have too, so shared ones are reported once. */
export const stateProblems = (state: UiState, found: Problem[], known: Problem[]): Problem[] =>
  found.filter((p) => !known.some((k) => k.source === p.source && k.message === p.message)).map((p) => ({ ...p, message: `In the ${state} state: ${p.message}` }));

/** One line per problem, for the generator and the UI. Capped so a broken file can't flood the prompt. */
export function formatProblems(problems: Problem[], max = 30): string {
  const lines = problems.slice(0, max).map((p) => `- [${p.source}]${p.line ? ` line ${p.line}` : ""}: ${p.message}`);
  if (problems.length > max) lines.push(`- …and ${problems.length - max} more`);
  return lines.join("\n");
}

/** Feedback for the repair loop (server eval and the browser use the same words). The last 5 instructions, cut short, keep it under the route's 8000-char limit. */
export const repairFeedback = (problems: string, instructions: string[] = []) =>
  `Validation found these problems in your code:\n${problems}\n\nFix every one. Keep everything else the same.${instructions.length ? `\nThe user asked for these changes after the request. Keep them, and where a problem conflicts with one, change the rest of the code to match the user's choice:\n${instructions.slice(-5).map((i) => `- ${i.slice(0, 300)}`).join("\n")}` : ""}`;
