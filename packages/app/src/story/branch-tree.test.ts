import { beforeAll, describe, expect, it } from "vitest";

import { i18n } from "../i18n";
import { branch, message } from "../storage/fixtures";
import { FIRST_BRANCH_ID } from "../stories/schema";
import { buildBranchTree, nameBranch, type BranchNode } from "./branch-tree";

beforeAll(async () => {
  await i18n.init({ locale: "en" });
});

const shape = (nodes: BranchNode[]): unknown[] =>
  nodes.map(({ branch: { id }, children }) => (children.length > 0 ? [id, shape(children)] : id));

describe("the tree of branches", () => {
  const first = branch({ id: FIRST_BRANCH_ID });
  const second = branch({ id: "b" });
  const third = branch({ id: "c", through: ["b"] });

  it("puts each under the one it split off from", () => {
    expect(shape(buildBranchTree([first, second, third, branch({ id: "d" })]))).toEqual([
      ["first", [["b", ["c"]], "d"]],
    ]);
  });

  it("puts one under the nearest before it when the one it split off from was deleted", () => {
    expect(shape(buildBranchTree([first, third]))).toEqual([["first", ["c"]]]);
    expect(shape(buildBranchTree([second, third]))).toEqual([["b", ["c"]]]);
    expect(shape(buildBranchTree([third, branch({ id: "d" })]))).toEqual(["c", "d"]);
  });
});

describe("what a branch is called", () => {
  const said = [
    message({ id: "1", text: "See that sail?" }),
    message({ id: "2", branchId: "b", text: "  " }),
    message({ id: "3", branchId: "b", text: "*She* **runs**." }),
    message({ id: "4", branchId: "b", text: "Wait." }),
  ];

  it.each([
    ["its name", { id: "b", name: "The storm" }, "The storm"],
    ["the first thing said in it", { id: "b", name: "" }, "She runs."],
    ["new, while nothing was", { id: "c", name: "" }, "Unnamed branch"],
    ["the first branch, whatever was said in it", { id: FIRST_BRANCH_ID, name: "" }, "First branch"],
    ["the name the first branch was given", { id: FIRST_BRANCH_ID, name: "Landfall" }, "Landfall"],
  ])("is %s", (_, named, expected) => {
    expect(nameBranch(named, said)).toBe(expected);
  });
});
