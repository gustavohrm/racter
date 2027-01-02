import { entryKey } from "../memory/order";
import { isPinned } from "../memory/pins";
import type { MemoryVersion } from "../memory/schema";
import { FIRST_BRANCH_ID, replyOf, type Branch, type Message } from "../stories/schema";

/*
 * A story's messages as the tree docs/specs/branches.md#how-a-story-with-branches-is-read describes, and the one
 * line of them each branch reads.
 *
 * Ids sort in the order things were made, and a message's id always sorts after that of the one before it. So a
 * path is one ordered list, and a branch's id is a place on it: right after the message the branch split off at,
 * and before the branch's own first message. What was remembered there belongs to that branch and those made from
 * it, and to no other that shares the message.
 *
 * A branch that splits off at a reply can show another version of it, and then no longer runs through the split.
 * Of what was remembered right after the split, it keeps what corrects something known before that reply, and what
 * the user pinned there, unless that came from a message the branch no longer shows.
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
  /** The branch's line, or the part of it up to one message: `null` for what stood before the first. */
  path(branchId: string, upTo?: string | null): Path;
  /** The message before this one, if there is one. */
  before(messageId: string): string | undefined;
  /** Every place memory can have been written at from this message on, along every path through it. */
  placesFrom(messageId: string): Set<string>;
  /** The ids of the branches whose line runs through this message. */
  branchesThrough(messageId: string): string[];
  /** Other versions of this reply that no branch shows, each with what followed it, those that follow first. */
  spareVersions(messageId: string): string[];
  /** This message and everything that follows it on any line, those that follow first. */
  withFollowing(messageId: string): string[];
  /**
   * The messages no branch uses. One uses those on its path, those written on it, and the other versions of either.
   * Branches that cannot be read are named apart, and only what was written on them is known.
   */
  unused(unreadableBranches?: readonly string[]): string[];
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

  function latestOf(branchId: string): Node | undefined {
    const record = records.get(branchId);
    let latest = record?.latestId === undefined ? undefined : nodes.get(record.latestId);
    for (;;) {
      // A message is saved before its branch says it is the latest, so a save cut short leaves newer ones.
      const next = children.get(latest?.id)?.findLast((node) => node.branchId === branchId);
      if (!next) {
        return latest;
      }
      latest = next;
    }
  }

  /** The branch's line, oldest first. */
  function walk(branchId: string, upTo?: string | null): Node[] {
    const latest = upTo === undefined ? latestOf(branchId) : nodes.get(upTo ?? "");
    const line: Node[] = [];
    for (let node = latest; node; node = node.parentId === undefined ? undefined : nodes.get(node.parentId)) {
      line.push(node);
    }
    return line.reverse();
  }

  /** Every branch a line can be read for: a story that has no record of one has its first alone. */
  const branchIds = records.size > 0 ? [...records.keys()] : [FIRST_BRANCH_ID];

  function path(branchId: string, upTo?: string | null): Path {
    const line = walk(branchId, upTo);
    const record = records.get(branchId);
    const starts = record ? startsOf(record) : [];
    const lineIds = new Set(line.map(({ id }) => id));
    const places = new Set([...lineIds, ...starts]);
    const isOffLine = (start: string) => {
      const splitId = records.get(start)?.splitId;
      return splitId !== undefined && !lineIds.has(splitId);
    };
    const left = new Set(starts.filter(isOffLine));
    const isKnown = ({ afterMessageId, entry }: MemoryVersion) =>
      lineIds.has(afterMessageId) ||
      (left.has(afterMessageId) && isPinned(entry) && (entry.messageIds ?? []).every((id) => lineIds.has(id)));
    const known = new Set(left.size > 0 ? memory.filter(isKnown).map(entryKey) : []);
    return {
      messages: line.flatMap(({ message }) => message ?? []),
      holds(version) {
        const { id, afterMessageId, source, characterId } = version;
        if (left.has(afterMessageId) && !(source === "user" && known.has(entryKey(version)))) {
          return false;
        }
        // What was corrected before the story's first message names a place no message and no branch has.
        const isOnPath = places.has(afterMessageId) || !(nodes.has(afterMessageId) || allStarts.has(afterMessageId));
        // What another branch added to the shared part after this one split off stays there. A reflection of a
        // reply is the exception: it says what came of a message both have, whichever of them was open.
        const isReflectedReply = source === "reflect" && nodes.get(afterMessageId)?.message?.author === characterId;
        return isOnPath && (isReflectedReply || starts.every((start) => afterMessageId >= start || id < start));
      },
    };
  }

  function withFollowing(messageId: string): string[] {
    const found = [messageId];
    // Each message has one before it, so nothing is found twice, and this ends.
    for (const id of found) {
      found.push(...(children.get(id) ?? []).map((child) => child.id));
    }
    return found.reverse();
  }

  return {
    path,
    branchesThrough: (messageId) => branchIds.filter((branchId) => walk(branchId).some(({ id }) => id === messageId)),
    withFollowing,
    spareVersions(messageId) {
      const reply = nodes.get(messageId)?.message;
      const shown = new Set(branchIds.flatMap((branchId) => walk(branchId)).map(({ id }) => id));
      return messages
        .filter((other) => reply && other.id !== messageId && replyOf(other) === replyOf(reply) && !shown.has(other.id))
        .flatMap(({ id }) => withFollowing(id));
    },
    before: (messageId) => nodes.get(messageId)?.parentId,
    placesFrom(messageId) {
      const found = new Set(withFollowing(messageId));
      for (const branch of branches) {
        // One that shows another version of the reply it split off at does not run through it for now.
        if (branch.splitId !== undefined && found.has(branch.splitId)) {
          found.add(branch.id);
        }
        if (walk(branch.id).some(({ id }) => id === messageId)) {
          startsOf(branch)
            .filter((start) => start > messageId)
            .forEach((start) => found.add(start));
        }
      }
      return found;
    },
    unused(unreadableBranches = []) {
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
      return messages.filter((message) => !found.has(message.id) && !replies.has(replyOf(message))).map(({ id }) => id);
    },
  };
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
