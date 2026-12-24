import type { Probe, RunConfig, Transcript, Version } from "./data.ts";
import { accuracy, score } from "./stats.ts";
import type { RequestUsage } from "./usage.ts";

interface Observation {
  story: string;
  index: number;
  model: string;
  kind: Probe["kind"];
}
export interface Reply extends Observation {
  version: Version;
  text: string;
  isFiltered: boolean;
  isStopped: boolean;
  correct?: boolean;
  /** Who spoke, in order, in a story with several characters. */
  speakers?: string[];
  /** What Recall asked to search for, as the model wrote it; only a reply that ran Recall has it. */
  queries?: string[];
}
export interface Comparison extends Observation {
  opponent: Version;
  point: number;
}
export interface PhaseCost {
  actual?: number;
  fallback: boolean;
  spent: number;
}
interface Report {
  usage?: RequestUsage[];
  date: string;
  config: RunConfig;
  seed: number;
  source: string;
  embedder: string;
  transcripts: Transcript[];
  // How many characters of memory the baseline's notes may hold, on each panel model.
  noteBudgets?: { model: string; characters: number }[];
  estimate?: number;
  replyCost?: PhaseCost;
  judgeCost?: PhaseCost;
  replies: Reply[];
  comparisons: Comparison[];
  completed: string[];
  stopReason?: string;
  ablations: boolean;
}
function percent(value: number): string {
  return (100 * value).toFixed(1) + "%";
}
function interval(result: ReturnType<typeof score>): string {
  return percent(result.rate) + " [" + percent(result.low) + ", " + percent(result.high) + "]";
}
function usageLines(records: RequestUsage[]) {
  if (!records.length) {
    return [];
  }
  const lines: string[] = [];
  const missing = records.filter((record) => record.cost === undefined).length;
  const sum = (rows: RequestUsage[], key: "input" | "cached" | "output" | "written" | "reasoning" | "cost") =>
    rows.reduce((total, row) => total + (row[key] ?? 0), 0);
  const cost = missing === records.length ? "unavailable" : "USD " + sum(records, "cost").toFixed(6);
  lines.push(
    "## Request usage",
    "",
    `Reported cost ${cost} across ${records.length} requests. ${missing} without reported cost.`,
    ...(records.every((row) => row.step === "judge") ? ["Earlier reply usage is unavailable."] : []),
    "",
    "Totals include reported values only. A dash means unavailable. Memory counts under the version that built it, judging under the opponent of full.",
    "",
  );
  for (const [label, group] of Map.groupBy(records, (row) => row.model + " / " + row.version)) {
    lines.push(
      "### " + label,
      "",
      "| Step | Requests | Tool rounds | Input | Cached | Cache share | Written | Output | Reasoning | USD |",
      "| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |",
    );
    const steps = Map.groupBy(group, (row): string => row.step);
    steps.set("Total", group);
    for (const [step, rows] of steps) {
      function total(key: Parameters<typeof sum>[1]) {
        if (!rows.some((row) => row[key] !== undefined)) {
          return "-";
        }
        const value = sum(rows, key);
        return key === "cost" ? value.toFixed(6) : value;
      }
      const input = sum(rows, "input");
      const share =
        input && rows.every((row) => row.input !== undefined && row.cached !== undefined)
          ? percent(sum(rows, "cached") / input)
          : "-";
      lines.push(
        "| " +
          [
            step,
            rows.length,
            rows.filter((row) => row.toolRound).length,
            total("input"),
            total("cached"),
            share,
            total("written"),
            total("output"),
            total("reasoning"),
            total("cost"),
          ].join(" | ") +
          " |",
      );
    }
    lines.push("");
  }
  return lines;
}
export function renderReport(input: Report): string {
  const {
    date,
    config,
    seed,
    source,
    transcripts,
    estimate,
    replyCost,
    judgeCost,
    replies,
    comparisons,
    completed,
    stopReason,
    ablations,
  } = input;
  const lines = [
    "# Reply evaluation, " + date,
    "",
    stopReason ? "**" + stopReason + " Partial results follow.**" : "Completed.",
    "",
    ...(transcripts.length < 3
      ? [
          "This first run uses fewer transcripts than Evaluation requires. Under the roadmap it can settle only whether full beats baseline.",
          "",
        ]
      : []),
    "- Versions: " + config.versions.join(", "),
    "- Overrides: `" + JSON.stringify(config.values ?? {}) + "`",
    "- Panel: " + config.panel.join(", "),
    ...(input.noteBudgets?.length
      ? [
          "- Baseline notes: up to " +
            input.noteBudgets
              .map(({ model, characters }, index) => characters + (index ? "" : " characters") + " on " + model)
              .join(", ") +
            ".",
        ]
      : []),
    "- Judge: " + config.judge,
    "- Seed: " + seed,
    "- Embedding model: " + input.embedder,
    "- App source SHA-256: " + source,
    ...transcripts.map((t) => "- " + t.name + " SHA-256: " + t.hash),
    ...(replyCost && judgeCost && estimate !== undefined
      ? [
          `- Estimated spending${breakdown(replyCost.spent, judgeCost.spent)}. Initial preflight USD ${estimate.toFixed(6)}, budget ${config.budget}.`,
          `- Real spending${breakdown(replyCost.actual, judgeCost.actual)} across this key.`,
        ]
      : ["- No paid requests."]),
    ...(replyCost?.fallback || judgeCost?.fallback
      ? ["- The budget relied on the estimate alone when key usage was unavailable."]
      : []),
    "- Completed: " + replies.length + " probe replies, " + comparisons.length + " comparisons.",
    "- Memory ready: " + (completed.join(", ") || "none") + ".",
    "",
    ...usageLines(input.usage ?? []),
    "## Paired wins",
    "",
    "Ties count half. A difference counts only if the 95% Wilson interval excludes 50%.",
    "",
    "| Opponent | Model | Kind or story | Pairs | Full | Opponent wins | Winner |",
    "| --- | --- | --- | ---: | --- | --- | --- |",
  ];
  for (const opponent of new Set(comparisons.map((c) => c.opponent))) {
    const group = comparisons.filter((c) => c.opponent === opponent);
    for (const model of ["all", ...config.panel]) {
      const rows = group.filter((c) => model === "all" || c.model === model);
      if (!rows.length) {
        continue;
      }
      const groups = new Map<string, Comparison[]>([["all", rows]]);
      for (const row of rows) {
        const labels = model === "all" ? [row.kind, "Story: " + row.story] : [row.kind];
        for (const label of labels) {
          const entries = groups.get(label) ?? [];
          entries.push(row);
          groups.set(label, entries);
        }
      }
      for (const [kind, entries] of groups) {
        const points = entries.map((c) => c.point);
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
  if (replies.length) {
    lines.push(
      "",
      "## Reply outcomes",
      "",
      "| Version | Model | Replies | Filtered | Stopped |",
      "| --- | --- | ---: | ---: | ---: |",
    );
    for (const version of config.versions) {
      for (const model of config.panel) {
        const rows = replies.filter((r) => r.version === version && r.model === model);
        if (rows.length) {
          lines.push(
            `| ${version} | ${model} | ${rows.length} | ${rows.filter((r) => r.isFiltered).length} | ${rows.filter((r) => r.isStopped).length} |`,
          );
        }
      }
    }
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

function breakdown(replies: number | undefined, judging: number | undefined) {
  const total = replies === undefined || judging === undefined ? undefined : replies + judging;
  const usd = (amount: number | undefined) => amount?.toFixed(6) ?? "unavailable";
  const summary = total === undefined ? " unavailable" : ": USD " + usd(total);
  return `${summary} (replies ${usd(replies)}, judging ${usd(judging)})`;
}
