import { execFileSync, spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { join } from "node:path";

import { expect, it } from "vitest";
it.each(["run", "draft", "calibrate", "clean"])("loads the Node host and shows %s help without a key", (command) => {
  expect(
    execFileSync(process.execPath, [join(import.meta.dirname, "../start.ts"), command, "--help"], {
      encoding: "utf8",
      env: { ...process.env, OPENROUTER_API_KEY: "" },
    }),
  ).toContain(command === "run" ? "run --resume SLUG" : command);
});
it.each([
  [["run", "--resume", "../outside"], "run name"],
  [["run", "--resume", "2026-12-19-harbour-00000000", "--config", "file"], "either"],
  [["run", "--resume", "2026-12-19-harbour-00000000", "--budget", "3", "--yes"], "OPENROUTER_API_KEY"],
  [["run", "--config", "missing", "--budget", "0"], "budget"],
  [["run", "--config", "missing", "--budget", "10usd"], "budget"],
  [["calibrate", "--judge", "d/judge"], "--pairs"],
  [["calibrate", "--judge", "d/judge", "--run", "../outside"], "run name"],
  [["draft", "--model", "a/model"], "--plan"],
  [["run", "--config", "missing"], "OPENROUTER_API_KEY"],
  [["other"], "help"],
] as const)("rejects %j without a stack trace", (args, reason) => {
  const result = spawnSync(process.execPath, [join(import.meta.dirname, "../start.ts"), ...args], {
    encoding: "utf8",
    env: { ...process.env, OPENROUTER_API_KEY: "" },
  });
  expect(result.status).toBe(1);
  expect(result.stderr.trim().split("\n")).toHaveLength(1);
  expect(result.stderr).toContain(reason);
});
it("loads the Node provider and rejects an invalid local config before any network operation", () => {
  const marker = randomUUID();
  const result = spawnSync(
    process.execPath,
    [join(import.meta.dirname, "../start.ts"), "run", "--config", join(import.meta.dirname, "../plans/harbour.json")],
    { encoding: "utf8", env: { ...process.env, OPENROUTER_API_KEY: marker } },
  );
  expect((result.stderr + result.stdout).includes(marker)).toBe(false);
  expect(result.status).toBe(1);
  expect(result.stderr).toContain("Invalid run config");
});
