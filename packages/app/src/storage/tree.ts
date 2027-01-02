import type { MemoryVersion } from "../memory/schema";
import { FIRST_BRANCH_ID, type Branch, type Message } from "../stories/schema";

/*
 * A story's messages as the tree docs/specs/branches.md#how-a-story-with-branches-is-read describes, and the one
 * line of them each branch reads.
 *
 * Ids sort in the order things were made, and a message's id always sorts after that of the one before it. So a
 * path is one ordered list, and a branch's id is a place on it: right after the message the branch split off at,
 * and before the branch's own first message. What was remembered there belongs to that branch and those made from
 * it, and to no other that shares the message.
 *
 * What cannot be read must not take the rest with it. A message that is missing still has its place, so the
 * messages before it are found and the memory written after it is kept.
 */

interface Node {
  id: string;
  /** The branch it was written on. */
  branchId: string;
  parentId: string | undefined;
  /** Left out for a message that cannot be read. */
  message?: Message;
}

interface StoryRecords {
  messages: readonly Message[];
  /** Every branch with a record of its own. */
  branches: readonly Branch[];
  /** The ids of the messages that cannot be read. */
  unreadable?: readonly string[];
  memory?: readonly MemoryVersion[];
}

/** One branch's line through the tree. */
export interface Path {
  /** Oldest first. */
  messages: Message[];
  /** Whether what a version remembers is part of this branch. */
  holds(version: MemoryVersion): boolean;
}

export interface Tree {
  path(branchId: string): Path;
  /** The message before this one, if there is one. */
  before(messageId: string): string | undefined;
  /** Every place memory can have been written at from this message on, along every path through it. */
  placesFrom(messageId: string): Set<string>;
  /**
   * Every message some branch uses: those on its path, those written on it, and the other versions of either.
   * Branches that cannot be read are named apart, and only what was written on them is known.
   */
  used(unreadableBranches?: readonly string[]): Set<string>;
}

/** The places right after each split a branch's path runs through, its own last. */
function startsOf({ id, through }: Branch): string[] {
  return id === FIRST_BRANCH_ID ? [] : [...through, id];
}

export function createTree({ messages, branches, unreadable = [], memory = [] }: StoryRecords): Tree {
  const records = new Map(branches.map((branch) => [branch.id, branch]));
  const allStarts = new Set(branches.flatMap(startsOf));
  const nodes = placeMessages({ messages, branches, unreadable, memory }, { records, allStarts });
  const children = new Map<string | undefined, Node[]>();
  for (const node of nodes.values()) {
    const siblings = children.get(node.parentId);
    if (siblings) {
      siblings.push(node);
    } else {
      children.set(node.parentId, [node]);
    }
  }

  /** The branch's line, oldest first. */
  function walk(branchId: string): Node[] {
    const record = records.get(branchId);
    let latest = record?.latestId === undefined ? undefined : nodes.get(record.latestId);
    for (;;) {
      // A message is saved before its branch says it is the latest, so a save cut short leaves newer ones.
      const next = children.get(latest?.id)?.findLast((node) => node.branchId === branchId);
      if (!next) {
        break;
      }
      latest = next;
    }
    const line: Node[] = [];
    for (let node = latest; node; node = node.parentId === undefined ? undefined : nodes.get(node.parentId)) {
      line.push(node);
    }
    return line.reverse();
  }

  function path(branchId: string): Path {
    const line = walk(branchId);
    const record = records.get(branchId);
    const starts = record ? startsOf(record) : [];
    const places = new Set([...line.map(({ id }) => id), ...starts]);
    return {
      messages: line.flatMap(({ message }) => message ?? []),
      holds({ id, afterMessageId, source, characterId }) {
        // What was corrected before the story's first message names a place no message and no branch has.
        const isOnPath = places.has(afterMessageId) || !(nodes.has(afterMessageId) || allStarts.has(afterMessageId));
        // What another branch added to the shared part after this one split off stays there. A reflection of a
        // reply is the exception: it says what came of a message both have, whichever of them was open.
        const isReflectedReply = source === "reflect" && nodes.get(afterMessageId)?.message?.author === characterId;
        return isOnPath && (isReflectedReply || starts.every((start) => afterMessageId >= start || id < start));
      },
    };
  }

  return {
    path,
    before: (messageId) => nodes.get(messageId)?.parentId,
    placesFrom(messageId) {
      const found = new Set([messageId]);
      // A set can be added to while it is read, and each message has one before it, so this ends.
      for (const id of found) {
        for (const child of children.get(id) ?? []) {
          found.add(child.id);
        }
      }
      for (const branch of branches) {
        if (walk(branch.id).some(({ id }) => id === messageId)) {
          startsOf(branch)
            .filter((start) => start > messageId)
            .forEach((start) => found.add(start));
        }
      }
      return found;
    },
    used(unreadableBranches = []) {
      const found = new Set<string>();
      const branchIds = new Set([...records.keys(), ...unreadableBranches]);
      const ends = [...nodes.values()].filter(({ branchId }) => branchIds.has(branchId));
      for (const end of [...branches.flatMap(({ id }) => walk(id)), ...ends]) {
        for (let node: Node | undefined = end; node && !found.has(node.id);) {
          found.add(node.id);
          node = node.parentId === undefined ? undefined : nodes.get(node.parentId);
        }
      }
      const replies = new Set(messages.filter(({ id }) => found.has(id)).map(replyOf));
      messages.filter((message) => replies.has(replyOf(message))).forEach(({ id }) => found.add(id));
      return found;
    },
  };
}

/** What the versions of one reply have in common. */
function replyOf({ id, versionOf }: Message): string {
  return versionOf ?? id;
}

/** Works out the message before each one, in order, those that cannot be read among them. */
function placeMessages(
  { messages, branches, unreadable = [], memory = [] }: StoryRecords,
  { records, allStarts }: { records: ReadonlyMap<string, Branch>; allStarts: ReadonlySet<string> },
): Map<string, Node> {
  const readable = new Map(messages.map((message) => [message.id, message]));
  const firstId = [...readable.keys()].sort()[0];
  // The branch of a missing message is the one of whatever names it. Nothing names one from before branches.
  const missing = new Map<string, string>();
  const addMissing = (id: string | null | undefined, branchId = FIRST_BRANCH_ID) => {
    if (id && !readable.has(id) && !missing.has(id) && !allStarts.has(id)) {
      missing.set(id, branchId);
    }
  };
  messages.forEach(({ parentId, branchId }) => addMissing(parentId, branchId));
  branches.forEach(({ id, latestId, splitId }) => {
    addMissing(latestId, id);
    addMissing(splitId, id);
  });
  unreadable.forEach((id) => addMissing(id));
  memory.forEach(({ afterMessageId }) => {
    if (firstId !== undefined && afterMessageId > firstId) {
      addMissing(afterMessageId);
    }
  });

  const nodes = new Map<string, Node>();
  /** The latest message so far on each branch. */
  const latest = new Map<string, string>();
  /** For a message that a late one from before branches follows, that one. */
  const late = new Map<string | undefined, string>();
  const latestOn = (branchId: string) =>
    [branchId, ...(records.get(branchId)?.through.toReversed() ?? []), FIRST_BRANCH_ID]
      .map((id) => latest.get(id))
      .find((id) => id !== undefined);

  for (const id of [...readable.keys(), ...missing.keys()].sort()) {
    const message = readable.get(id);
    const branchId = message?.branchId ?? missing.get(id) ?? FIRST_BRANCH_ID;
    let parentId: string | undefined;
    if (!message || message.parentId === undefined) {
      parentId = latestOn(branchId);
      if (message) {
        late.set(parentId, id);
      }
    } else if (message.parentId !== null) {
      // One that does not sort before it is no place to go back to, and following it could go round for ever.
      parentId = nodes.has(message.parentId) ? message.parentId : latestOn(branchId);
      // A tab of an older Racter can save a message late, which then stands before those written meanwhile.
      while (branchId === FIRST_BRANCH_ID && message.versionOf === undefined && late.has(parentId)) {
        parentId = late.get(parentId);
      }
    }
    nodes.set(id, { id, branchId, parentId, ...(message ? { message } : {}) });
    latest.set(branchId, id);
  }
  return nodes;
}
