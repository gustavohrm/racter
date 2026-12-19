import type { Probe, RunConfig, Transcript, Version } from "./data.ts";
import { describeSpending, type Spending } from "./spend.ts";
import { accuracy, score } from "./stats.ts";

interface Observation {
  story: string;
  index: number;
  model: string;
  kind: Probe["kind"];
}
export interface Reply extends Observation {
  version: Version;
  text: string;
  correct?: boolean;
}
export interface Comparison extends Observation {
  opponent: Version;
  point: number;
}
interface Report {
  date: string;
  config: RunConfig;
  seed: number;
  source: string;
  embedder: string;
  transcripts: Transcript[];
  estimate: number;
  spent: number;
  spending: Spending;
  replies: Reply[];
  comparisons: Comparison[];
  completed: string[];
  stopped: boolean;
  ablations: boolean;
}
function percent(value: number): string {
  return (100 * value).toFixed(1) + "%";
}
function interval(result: ReturnType<typeof score>): string {
  return percent(result.rate) + " [" + percent(result.low) + ", " + percent(result.high) + "]";
}
export function renderReport(input: Report): string {
  const {
    date,
    config,
    seed,
    source,
    transcripts,
    estimate,
    spent,
    spending,
    replies,
    comparisons,
    completed,
    stopped,
    ablations,
  } = input;
  const lines = [
    "# Reply evaluation, " + date,
    "",
    stopped ? "**Budget reached. Partial results follow.**" : "Completed.",
    "",
    "- Versions: " + config.versions.join(", "),
    "- Overrides: `" + JSON.stringify(config.values ?? {}) + "`",
    "- Panel: " + config.panel.join(", "),
    "- Judge: " + config.judge,
    "- Seed: " + seed,
    "- Embedding model: " + input.embedder,
    "- App source SHA-256: " + source,
    ...transcripts.map((t) => "- " + t.name + " SHA-256: " + t.hash),
    "- Estimated spending: USD " +
      spent.toFixed(6) +
      " (preflight " +
      estimate.toFixed(6) +
      ", budget " +
      config.budget +
      ").",
    "- " + describeSpending(spending),
    ...(spending.fallback ? ["- The budget relied on the estimate alone when key usage was unavailable."] : []),
    "- Completed: " + replies.length + " probe replies, " + comparisons.length + " comparisons.",
    "- Memory ready: " + (completed.join(", ") || "none") + ".",
    "",
    "## Paired wins",
    "",
    "Ties count half. A difference counts only if the 95% Wilson interval excludes 50%.",
    "",
    "| Opponent | Model | Kind | Pairs | Full | Opponent wins | Winner |",
    "| --- | --- | --- | ---: | --- | --- | --- |",
  ];
  for (const opponent of new Set(comparisons.map((c) => c.opponent))) {
    const group = comparisons.filter((c) => c.opponent === opponent);
    for (const model of ["all", ...config.panel]) {
      const rows = group.filter((c) => model === "all" || c.model === model);
      if (!rows.length) {
        continue;
      }
      for (const kind of ["all", ...new Set(rows.map((r) => r.kind))]) {
        const points = rows.filter((c) => kind === "all" || c.kind === kind).map((c) => c.point);
        const full = score(points);
        const winner = full.winner === "first" ? "full" : full.winner === "second" ? opponent : "No difference";
        lines.push(
          `| ${opponent} | ${model} | ${kind} | ${points.length} | ${interval(full)} | ${interval(score(points.map((p) => 1 - p)))} | ${winner} |`,
        );
      }
    }
  }
  if (!ablations && config.versions.length > 2) {
    lines.push("", "Ablations skipped. Full must first beat baseline across the complete panel.");
  }
  const exact = replies.filter((r) => r.correct !== undefined);
  if (exact.length) {
    lines.push(
      "",
      "## Exact accuracy",
      "",
      "| Version | Model | Answers | Accuracy (95% Wilson) |",
      "| --- | --- | ---: | --- |",
    );
    for (const version of config.versions) {
      for (const model of config.panel) {
        const results = exact.filter((r) => r.version === version && r.model === model).map((r) => r.correct!);
        if (results.length) {
          lines.push(`| ${version} | ${model} | ${results.length} | ${interval(accuracy(results))} |`);
        }
      }
    }
  }
  return lines.join("\n") + "\n";
}
