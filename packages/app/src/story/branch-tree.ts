import { t } from "../i18n";
import { FIRST_BRANCH_ID, type Branch, type BranchRef, type Message } from "../stories/schema";
import { excerpt } from "../ui/excerpt";

/** As much of what was said as tells two branches apart in a narrow panel. */
const LABEL_MAX = 60;

/** A branch, with the ones that split off from it. */
export interface BranchNode {
  branch: Branch;
  children: BranchNode[];
}

export function pathOf({ storyId, branchId }: BranchRef): string {
  return `/stories/${storyId}/branches/${branchId}`;
}

/** Puts each branch under the one it split off from, or under the nearest one before that when it was deleted. */
export function buildBranchTree(branches: readonly Branch[]): BranchNode[] {
  const nodes = new Map(branches.map((branch) => [branch.id, { branch, children: [] } as BranchNode]));
  const roots: BranchNode[] = [];
  for (const node of nodes.values()) {
    const { id, through } = node.branch;
    const from =
      id === FIRST_BRANCH_ID ? undefined : [FIRST_BRANCH_ID, ...through].findLast((known) => nodes.has(known));
    (from === undefined ? roots : nodes.get(from)!.children).push(node);
  }
  return roots;
}

/** What a branch is called: its name or, until it has one, the first thing said in it. */
export function nameBranch({ id, name }: Pick<Branch, "id" | "name">, messages: readonly Message[]): string {
  if (name) {
    return name;
  }
  if (id === FIRST_BRANCH_ID) {
    return t("story.branches.first");
  }
  const said = messages.find(({ branchId, text }) => branchId === id && excerpt(text, LABEL_MAX))?.text ?? "";
  return excerpt(said, LABEL_MAX) || t("story.branches.new");
}
