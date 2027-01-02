import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router";

import { BLOCKED_CODE, NO_KEY_CODE } from "../ai/types";
import type { Answered } from "../drafting";
import { toAppError } from "../errors";
import { useT } from "../i18n";
import { countUses, labelOf, markRefusal, ModelButton, useModels, useModelUses } from "../models";
import { useServices } from "../services";
import type { BranchPoint, MemoryProposal, PinnedMemory, Remembering, StoryChange } from "../simulation";
import { listActive } from "../stories/cast";
import { createPeople } from "../stories/people";
import { FIRST_BRANCH_ID, replyOf, USER } from "../stories/schema";
import type { Branch, BranchRef, Character, Message, Persona, Story } from "../stories/schema";
import { nameCast } from "../stories/story-labels";
import { Ambient } from "../ui/ambient";
import { Avatar } from "../ui/avatar";
import { AvatarGroup } from "../ui/avatar-group";
import { confirmChange, confirmDeletion } from "../ui/dialogs";
import { ErrorAlert } from "../ui/error-alert";
import { changeScreen } from "../ui/go";
import { IconButton } from "../ui/icon-button";
import { Link } from "../ui/link";
import { useMediaQuery } from "../ui/use-media-query";
import { UnreadableNotice } from "../unreadable/unreadable-notice";
import { AffectedPinsDialog } from "./affected-pins-dialog";
import type { AffectedPinsDialogProps, PinChoice } from "./affected-pins-dialog";
import { clearArrival, leaveArrival, readArrival } from "./arrival";
import type { Arrival } from "./arrival";
import { nameBranch, pathOf } from "./branch-tree";
import { BranchesPanel } from "./branches-panel";
import { CastPicker } from "./cast-picker";
import { CompareBranches } from "./compare-branches";
import { Composer, type ComposerHandle } from "./composer";
import { DetailsPanel } from "./details-panel";
import type { DetailsTab } from "./details-panel";
import { NEW_DIRECTION_ID } from "./directions";
import { buildMessageBrief } from "./message-brief";
import { MessageItem } from "./message-item";
import type { MessageRefusal } from "./message-item";
import { MessageMarkdown } from "./message-markdown";
import { EMPTY_SEARCH, PastPanel } from "./past-panel";
import type { PastSearch } from "./past-panel";
import { PresentDialog } from "./present-dialog";
import { readPlace, returnToPlace } from "./reading-place";
import type { WayBack } from "./reading-place";
import { RememberDialog } from "./remember-dialog";
import { VersionsDialog, VersionSteps } from "./reply-versions";
import { StoryOpening } from "./story-opening";
import { useFollowBottom } from "./use-follow-bottom";
import { useModelSwitch } from "./use-model-switch";
import { useStorySession } from "./use-story-session";
import type { ReplyStep, StoryMessages } from "./use-story-session";

/** The failures whose message tells the user to pick another model, so the card offers the picker. */
const MODEL_FAILURES: ReadonlySet<string | undefined> = new Set([
  "provider.invalid-request",
  "provider.unavailable",
  "provider.invalid-output",
  BLOCKED_CODE,
]);

/** The failures whose message sends the user to Settings, which a phone shows no way to from a story. */
const KEY_FAILURES: ReadonlySet<string | undefined> = new Set(["provider.auth", NO_KEY_CODE]);

/** What is pinned keeps a reply from fitting the model, which changing either mends. */
const PINS_FAILURE = "simulation.pins-too-long";

const THINKING_LABELS = {
  start: "story.thinking.starting",
  turn: "story.thinking.turn",
  "catch-up": "story.thinking.catchUp",
  recall: "story.thinking.recall",
  appraise: "story.thinking.appraise",
  check: "story.thinking.check",
  revise: "story.thinking.revise",
} as const satisfies Record<ReplyStep, string>;

export interface StoryScreenProps {
  /** The branch being played, the same object for as long as it is. */
  branch: BranchRef;
  /** Every branch the story has: none or one for a story nobody branched. */
  branches: readonly Branch[];
  /** The story as that branch has it. */
  story: Story;
  /** Every character there is: the cast is among them, but for one deleted after the story began. */
  characters: readonly Character[];
  /** `undefined` when the persona was deleted after the story began. */
  persona: Persona | undefined;
  initial: StoryMessages;
}

/**
 * A story being played: its messages, the replies on their way, the box to write the next one, and the details of
 * what each character remembers.
 *
 * @remarks
 * The memory of the story catches up in the background when the screen opens and stops when it closes, so a
 * story left behind by a failed reflection mends itself without the user asking. Everything that changes
 * messages goes through the engine, which rebuilds the memory the change affects.
 */
export function StoryScreen({
  branch,
  branches: found,
  story: opened,
  characters,
  persona,
  initial,
}: StoryScreenProps) {
  const t = useT();
  const { engine, storage } = useServices();
  const [story, setStory] = useState(opened);
  const { modelId } = story;
  const session = useStorySession(branch, initial);
  const { messages, all, versions, reply, failure, failureCode, failedCharacterId, status } = session;
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [branches, setBranches] = useState(found);
  const [arrival] = useState(() => readArrival(storage, branch));
  /** What is beside the story, one thing at a time. */
  const [panel, setPanel] = useState<"details" | "past" | "branches" | undefined>(
    arrival.isListOpen ? "branches" : arrival.isPastOpen ? "past" : undefined,
  );
  const isPanelOpen = panel !== undefined;
  /** The branch held against the one being played. */
  const [comparedId, setComparedId] = useState<string | undefined>(undefined);
  /** The characters nothing says were there where a branch is about to start, and what waits for the answer. */
  const [unsure, setUnsure] = useState<{ ids: string[]; answer: (present?: string[]) => void } | undefined>(undefined);
  /** What is about to be pinned from a message, for the player to settle. */
  const [remembering, setRemembering] = useState<
    { messageId: string; proposals: MemoryProposal[]; opener: HTMLButtonElement } | undefined
  >(undefined);
  /** The message last pinned from, and for whom, until that may have changed. */
  const [remembered, setRemembered] = useState<{ messageId: string; characterIds: string[] } | undefined>(undefined);
  /** The pins a change to a message waits for an answer about. */
  const [affected, setAffected] = useState<
    | (Pick<AffectedPinsDialogProps, "pins" | "title" | "message" | "confirmLabel" | "isDeletion"> & {
        answer: (choices?: PinChoice[]) => void;
      })
    | undefined
  >(undefined);
  const isStarting = useRef(false);
  const [detailsTab, setDetailsTab] = useState<DetailsTab>("now");
  /** Whether a new direction is being written in the details. */
  const [isDirecting, setIsDirecting] = useState(false);
  /** Whose memory the details show, from when they open. */
  const [insideId, setInsideId] = useState(story.cast[0]!.characterId);
  const [isModelOpen, setIsModelOpen] = useState(false);
  const [problem, setProblem] = useState<string | undefined>(undefined);
  const [detailsNotice, setDetailsNotice] = useState("");
  const [isCatchingUp, setIsCatchingUp] = useState(false);
  const composer = useRef<ComposerHandle>(null);
  const panelHeading = useRef<HTMLHeadingElement>(null);
  const searchBox = useRef<HTMLInputElement>(null);
  const log = useRef<HTMLOListElement>(null);
  const aside = useRef<HTMLElement>(null);
  /** The button that opened the panel, which focus goes back to. */
  const panelOpener = useRef<HTMLButtonElement | undefined>(undefined);
  const background = useRef<AbortController | undefined>(undefined);
  const scroll = useRef<HTMLDivElement>(null);
  /** The message a finger tapped, whose actions show; a pointer gets them by hovering. */
  const [pickedId, setPickedId] = useState<string | undefined>(undefined);
  /** The reply whose versions are listed, as `replyOf` names it. */
  const [versionsOf, setVersionsOf] = useState<string | undefined>(undefined);
  /** The message a panel brought the reader to, until they move on. */
  const [shownId, setShownId] = useState<string | undefined>(arrival.messageId);
  /** Where that took them from, until they go back or play on. */
  const [wayBack, setWayBack] = useState<WayBack | undefined>(arrival.wayBack);
  /** What is looked for in the past, which is kept while its panel is closed. */
  const [search, setSearch] = useState<PastSearch>(arrival.past ?? EMPTY_SEARCH);
  // The messages the story opened with stay still; the ones written since arrive.
  const [openedWith] = useState(() => new Set(initial.messages.map((message) => message.id)));
  const [models] = useModels();
  const [uses, reloadUses] = useModelUses();
  const record = useMemo(() => {
    const all = uses.status === "ready" ? uses.value : [];
    return { byId: new Map(all.map((use) => [use.id, use])), counts: countUses(all) };
  }, [uses]);
  const isNarrow = useMediaQuery("(max-width: 79.99rem)");
  const isArrivingElsewhere = arrival.messageId !== undefined || arrival.place !== undefined;
  const { follow, stay, isAway, jump } = useFollowBottom([messages, reply], scroll, isArrivingElsewhere);

  // The engine drops a direction for one reply with the reply that used it, so what is shown drops it too.
  const usedIds = messages.flatMap(({ usedDirections = [] }) => usedDirections.map(({ id }) => id));
  if (story.directions?.some(({ id }) => usedIds.includes(id))) {
    setStory({ ...story, directions: story.directions.filter(({ id }) => !usedIds.includes(id)) });
  }

  const library = useMemo(() => new Map(characters.map((character) => [character.id, character])), [characters]);
  const personOf = useMemo(() => createPeople(persona, library), [persona, library]);
  const castIds = story.cast.map(({ characterId }) => characterId);
  // A character of another branch may not be in this one.
  const past = castIds.includes(search.seenBy) ? search : { ...search, seenBy: USER };
  const cast = castIds.map(personOf);
  const activeIds = listActive(story.cast);
  const active = activeIds.map(personOf);
  /** Set when only one character is there to speak, whom every reply then comes from. */
  const lone = active.length === 1 ? active[0] : undefined;
  const isShared = cast.length > 1;
  const castNames = nameCast(story, characters);
  const personaName = personOf(USER).name;
  const heading = story.title || castNames;
  const isReplying = reply !== undefined;
  const speaker = reply?.characterId === undefined ? lone : personOf(reply.characterId);
  const last = messages.at(-1);
  const lastReply = messages.findLast((message) => message.author !== USER);
  const canReply = castIds.every((id) => library.has(id));
  const answeredAt = messages.findLastIndex((message) => message.author === USER);
  // An opening the player wrote has nothing before it to be written again from.
  const isReplaceable = (message: Message, index: number) =>
    index > answeredAt && (message.useId !== undefined || index > 0);
  const openVersions = versionsOf === undefined ? [] : (versions.get(versionsOf) ?? []);
  const shownVersion = messages.findIndex((message) => replyOf(message) === versionsOf);
  const countVersions = (message: Message) => versions.get(replyOf(message))?.length ?? 1;
  /** What a message of the player's that comes after these is drafted from, and what it answers. */
  const draftAfter = (before: readonly Message[]) => {
    const heard = before.findLast((message) => message.author !== USER);
    const answered: Answered | undefined = heard && { ...personOf(heard.author), text: heard.text };
    return {
      modelId,
      answered,
      getBrief: () =>
        buildMessageBrief({
          story,
          cast: activeIds.flatMap((id) => library.get(id) ?? []),
          persona,
          personOf,
          messages: before,
        }),
    };
  };
  const modelSwitch = useModelSwitch({
    branch,
    modelId,
    onSwitched: (id) => {
      setStory((current) => ({ ...current, modelId: id }));
    },
    onProblem: setProblem,
  });
  const nameModel = (id: string) => {
    const listed = models.status === "ready" ? models.value.find((model) => model.id === id) : undefined;
    return labelOf(listed ?? { id, name: id }).name;
  };
  const switched = modelSwitch.doneId ? t("story.model.done", { name: nameModel(modelSwitch.doneId) }) : "";
  const announcement = !isReplying
    ? detailsNotice || switched
    : speaker
      ? t("story.writing", { name: speaker.name })
      : reply.step === "turn"
        ? t("story.thinking.turn")
        : "";
  const model = {
    value: modelSwitch.pendingId ?? modelId,
    isBusy: modelSwitch.pendingId !== undefined,
    note: isReplying ? t("story.model.waiting", { name: nameModel(modelId) }) : undefined,
    onChange: (id: string) => {
      setDetailsNotice("");
      void modelSwitch.switchTo(id);
    },
  };

  // Each reply leaves a record of the model that wrote it, which its refusal is marked in.
  useEffect(reloadUses, [messages, reloadUses]);

  // A story reopened with its memory behind, or its search index stale, mends itself in the background.
  useEffect(() => {
    const own = new AbortController();
    background.current = own;
    void (async () => {
      try {
        await engine.reembed(branch, own.signal);
      } catch {
        // The status shows an embedder that fails; the catch-up below does not need it.
      }
      try {
        await engine.catchUp(branch, own.signal);
      } catch {
        // A failure shows as memory that is still behind, with a button to try again.
      }
    })();
    return () => {
      own.abort();
    };
  }, [engine, branch]);

  // The story opens on the branch last looked at, so looking at one is enough.
  const isBranched = branches.length > 1;
  useEffect(() => {
    if (!isBranched) {
      return;
    }
    const own = new AbortController();
    void (async () => {
      try {
        await engine.openBranch(branch, own.signal);
      } catch {
        // The story then opens on the one before, which costs a press.
      }
    })();
    return () => {
      own.abort();
    };
  }, [engine, branch, isBranched]);

  // A moment later, so that a screen React only tries out does not use up what was asked of the one that stays.
  const retry = useRef(session.retry);
  useEffect(() => {
    const timer = setTimeout(() => {
      clearArrival(storage, branch);
      if (arrival.isAnswerDue) {
        void retry.current();
      }
    });
    return () => {
      clearTimeout(timer);
    };
  }, [storage, branch, arrival]);

  // Focus moves into the panel when it opens or shows something else, and back to the button that opened it when it
  // closes.
  const shownPanel = useRef(panel);
  useEffect(() => {
    // A form that opened with it has focus already.
    if (panel && panel !== shownPanel.current && !aside.current?.contains(document.activeElement)) {
      (searchBox.current ?? panelHeading.current)?.focus();
    }
    if (!panel && shownPanel.current) {
      panelOpener.current?.focus();
    }
    shownPanel.current = panel;
  }, [panel]);

  useEffect(() => {
    if (arrival.place) {
      returnToPlace(scroll.current, arrival.place);
      log.current?.focus({ preventScroll: true });
    }
  }, [arrival]);

  const closePanel = useCallback(() => {
    setPanel(undefined);
    setIsDirecting(false);
  }, []);

  useEffect(() => {
    if (!isPanelOpen) {
      return;
    }
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        closePanel();
      }
    }
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [isPanelOpen, closePanel]);

  /** Opens the details, or keeps them as they are when they show already. */
  function openDetails(opener: HTMLButtonElement) {
    panelOpener.current = opener;
    if (panel !== "details") {
      // They open on who spoke last, and then stay on them however the story goes on.
      setInsideId(lastReply?.author ?? castIds[0]!);
      setPanel("details");
    }
  }

  /** Opens what a character remembers, or turns the details that show already to it. */
  function openMemory(characterId: string, opener: HTMLButtonElement) {
    setInsideId(characterId);
    setDetailsTab("memory");
    if (panel === "details") {
      panelHeading.current?.focus();
      return;
    }
    panelOpener.current = opener;
    setIsDirecting(false);
    setPanel("details");
  }

  const withComposerFocus = useCallback(async (work: () => Promise<void>) => {
    const hadFocus = composer.current?.hasFocus() ?? false;
    await work();
    if (hadFocus) {
      composer.current?.focus();
    }
  }, []);

  /** Brings the reader to what is about to be written, which is where they are from then on. */
  function playOn() {
    setWayBack(undefined);
    follow();
  }

  /** Takes the reader to a message of this branch, and remembers where they were. */
  function showMessage(messageId: string) {
    // On a narrow screen the panel covers the story, so it makes way for it.
    if (isNarrow) {
      panelOpener.current = undefined;
      closePanel();
    }
    // From one link to the next, the way back leads to where they were reading before the first.
    if (!wayBack && isAway) {
      setWayBack({ place: readPlace(scroll.current) });
    }
    stay();
    setShownId(messageId);
  }

  /** Takes the reader to a message another branch holds. */
  function showElsewhere(messageId: string, branchId: string) {
    const from: WayBack = wayBack?.branchId
      ? wayBack
      : {
          branchId: branch.branchId,
          place: wayBack?.place ?? (isAway ? readPlace(scroll.current) : undefined),
        };
    const isReturning = from.branchId === branchId;
    openBranch(
      { storyId: story.id, branchId },
      {
        messageId,
        wayBack: isReturning ? from.place && { place: from.place } : from,
        past,
        isPastOpen: !isNarrow,
      },
    );
  }

  /** Takes the reader back to where the first link took them from. */
  function goBack({ branchId, place }: WayBack) {
    setWayBack(undefined);
    if (branchId !== undefined) {
      openBranch({ storyId: story.id, branchId }, { place, past, isPastOpen: panel === "past" });
      return;
    }
    stay();
    if (!place || !returnToPlace(scroll.current, place)) {
      jump();
    }
    log.current?.focus({ preventScroll: true });
  }

  async function send(said: { text: string; answerFrom?: string }, restore: () => void) {
    playOn();
    setProblem(undefined);
    await withComposerFocus(() => session.send(said, restore));
  }

  async function carryOn(answerFrom?: string) {
    playOn();
    setProblem(undefined);
    await withComposerFocus(() => session.carryOn(answerFrom));
  }

  /** Changes the cast or how the story is played, from the next reply on, and says whether that was kept. */
  async function change(update: (current: Story) => StoryChange): Promise<boolean> {
    setProblem(undefined);
    try {
      const changed = await engine.updateStory(branch, update);
      setStory(changed);
      setDetailsNotice(t("story.details.saved"));
      return true;
    } catch (error) {
      setProblem(toAppError(error).message);
      return false;
    }
  }

  async function runChange(work: () => Promise<void>) {
    setProblem(undefined);
    setRemembered(undefined);
    try {
      await work();
      await session.reload();
    } catch (error) {
      setProblem(toAppError(error).message);
    }
  }

  async function askWhatToRemember({ id: messageId }: Message, opener: HTMLButtonElement) {
    setProblem(undefined);
    try {
      setRemembering({ messageId, proposals: await engine.proposeMemories(branch, messageId), opener });
    } catch (error) {
      setProblem(toAppError(error).message);
    }
  }

  async function remember(messageId: string, memories: Remembering["memories"]) {
    await engine.remember(branch, { messageId, memories });
    setRemembering(undefined);
    await runChange(async () => {});
    setRemembered({ messageId, characterIds: memories.map(({ characterId }) => characterId) });
    setDetailsNotice(t("story.details.pinned"));
  }

  /**
   * Asks before a message changes or goes: with what was pinned from it, when something was, or else only when the
   * change costs or reaches something.
   *
   * @returns What becomes of each pin, or `undefined` when the player backed out.
   */
  async function confirmFor(
    pins: readonly PinnedMemory[],
    asked: Pick<AffectedPinsDialogProps, "title" | "message" | "confirmLabel"> & {
      isDeletion?: boolean;
      isNeeded: boolean;
    },
  ): Promise<PinChoice[] | undefined> {
    const { title, message, confirmLabel, isDeletion = false, isNeeded } = asked;
    if (pins.length > 0) {
      const choices = await new Promise<PinChoice[] | undefined>((answer) => {
        setAffected({ pins, title, message, confirmLabel, isDeletion, answer });
      });
      setAffected(undefined);
      return choices;
    }
    const confirm = isDeletion ? confirmDeletion : confirmChange;
    return !isNeeded || (await confirm({ title, message, confirmLabel })) ? [] : undefined;
  }

  /** Changes the pins as the player chose, which comes before the message does: what is left stands on its own. */
  async function settlePins(choices: readonly PinChoice[]) {
    for (const { pin, text } of choices) {
      const { characterId, entryId, entry } = pin;
      if (text === entry.text) {
        continue;
      }
      // oxlint-disable-next-line no-await-in-loop -- one that fails keeps the rest, and the message, as they are.
      await engine.correctMemory(branch, {
        characterId,
        entryId,
        ...(text === undefined ? { isDeleted: true } : { entry: { ...entry, text } }),
      });
    }
  }

  /** How many branches a message is part of, which a change to it reaches. */
  async function countHolders({ id }: Message): Promise<number> {
    return isBranched ? (await storage.branches.listThrough(story.id, id)).length : 1;
  }

  /** What a change to a message does: where it shows, then what it costs in the branch being played. */
  const sayCost = (holders: number, cost: string | undefined) =>
    [
      ...(holders > 1 ? [t("story.confirm.editShared", { count: holders }), t("story.confirm.othersLater")] : []),
      ...(cost ? [cost] : []),
    ].join(" ");

  /** Opens another branch, which Back returns from. */
  function openBranch(to: BranchRef, asked: Arrival) {
    leaveArrival(storage, to, asked);
    changeScreen(() => {
      // The address of the story alone leads to the branch open last, which is about to be the other one.
      if (pathname !== pathOf(branch)) {
        void navigate(pathOf(branch), { replace: true });
      }
      void navigate(pathOf(to));
    });
  }

  /** Starts a branch and opens it, and says whether it did. */
  async function startBranch(point: BranchPoint): Promise<boolean> {
    if (isStarting.current) {
      return false;
    }
    isStarting.current = true;
    setProblem(undefined);
    try {
      const ids = await engine.listUnsure(branch, point);
      const present =
        ids.length === 0
          ? []
          : await new Promise<string[] | undefined>((answer) => {
              setUnsure({ ids, answer });
            });
      setUnsure(undefined);
      if (!present) {
        return false;
      }
      const started = await engine.startBranch(branch, point, { present });
      const said = all.find(({ id }) => id === point.messageId);
      openBranch(started, { isAnswerDue: canReply && point.text !== undefined && said?.author === USER });
      return true;
    } catch (error) {
      setProblem(toAppError(error).message);
      return false;
    } finally {
      isStarting.current = false;
    }
  }

  async function reloadBranches() {
    try {
      setBranches(await storage.branches.list(story.id));
    } catch (error) {
      setProblem(toAppError(error).message);
    }
  }

  function togglePanel(asked: "branches" | "past", opener: HTMLButtonElement) {
    panelOpener.current = opener;
    if (panel === asked) {
      closePanel();
      return;
    }
    setIsDirecting(false);
    setPanel(asked);
    // When each was played, and the ones another tab made.
    void reloadBranches();
  }

  async function renameBranch({ id }: Branch, name: string): Promise<boolean> {
    setProblem(undefined);
    try {
      await storage.branches.rename({ storyId: story.id, branchId: id }, name);
      await reloadBranches();
      return true;
    } catch (error) {
      setProblem(toAppError(error).message);
      return false;
    }
  }

  async function removeBranch({ id }: Branch, name: string, hasOthersUnder: boolean) {
    const ref: BranchRef = { storyId: story.id, branchId: id };
    setProblem(undefined);
    try {
      const own = await storage.branches.listOwn(ref);
      const isSure = await confirmDeletion({
        title: t("story.branches.deleteTitle", { name }),
        message: [
          ...(hasOthersUnder ? [t("story.branches.deleteKeeps")] : []),
          t("story.branches.deleteBody", { count: own.length }),
        ].join(" "),
        confirmLabel: t("story.branches.deleteConfirm"),
      });
      if (!isSure) {
        return;
      }
      const isDeleted = await engine.deleteBranch(ref);
      if (isDeleted && id === branch.branchId) {
        changeScreen(() => void navigate(`/stories/${story.id}`, { replace: true }));
        return;
      }
      if (!isDeleted) {
        setProblem(t("story.branches.onlyOne"));
      }
      const left = await storage.branches.list(story.id);
      setBranches(left);
      await session.reload();
      setDetailsNotice(isDeleted ? t("story.branches.deleted") : "");
      if (left.length > 1) {
        panelHeading.current?.focus();
      } else {
        panelOpener.current = undefined;
        closePanel();
        composer.current?.focus();
      }
    } catch (error) {
      setProblem(toAppError(error).message);
    }
  }

  async function edit(message: Message, text: string): Promise<boolean> {
    const [count, holders, pins] = await Promise.all([
      engine.countReflectionsAfter(branch, { kind: "edit", messageId: message.id }),
      countHolders(message),
      engine.listPinsFrom(branch, message.id),
    ]);
    const choices = await confirmFor(pins, {
      title: t("story.confirm.editTitle"),
      message: sayCost(holders, count > 0 ? t("story.confirm.editBody", { count }) : undefined),
      confirmLabel: t("story.confirm.editConfirm"),
      isNeeded: count > 0 || holders > 1,
    });
    if (!choices) {
      return false;
    }
    let isKept = false;
    await runChange(async () => {
      await settlePins(choices);
      await engine.editMessage(branch, message.id, text);
      isKept = true;
    });
    return isKept;
  }

  async function remove(message: Message) {
    setProblem(undefined);
    let choices: PinChoice[] | undefined;
    try {
      const [count, holders, pins] = await Promise.all([
        engine.countReflectionsAfter(branch, { kind: "delete", messageId: message.id }),
        countHolders(message),
        engine.listPinsFrom(branch, message.id),
      ]);
      choices = await confirmFor(pins, {
        title: t("story.confirm.deleteTitle"),
        message: [
          ...(holders > 1 ? [t("story.confirm.deleteShared", { count: holders }), t("story.confirm.othersLater")] : []),
          ...(countVersions(message) > 1 ? [t("story.confirm.deleteVersions")] : []),
          count > 0 ? t("story.confirm.deleteBody", { count }) : t("story.confirm.deleteAloneBody"),
        ].join(" "),
        confirmLabel: t("story.confirm.deleteConfirm"),
        isDeletion: true,
        isNeeded: true,
      });
    } catch (error) {
      setProblem(toAppError(error).message);
      return;
    }
    if (!choices) {
      return;
    }
    const settled = choices;
    await withComposerFocus(() =>
      runChange(async () => {
        await settlePins(settled);
        await engine.deleteMessage(branch, message.id);
      }),
    );
  }

  async function correctHeard(message: Message, heardBy: string[]): Promise<boolean> {
    let isKept = false;
    await runChange(async () => {
      const [count, holders, pins] = await Promise.all([
        engine.countReflectionsAfter(branch, { kind: "heard", messageId: message.id }),
        countHolders(message),
        engine.listPinsFrom(branch, message.id),
      ]);
      // Whoever heard it still, or said it, has it pinned for the same reason as before.
      const isLost = ({ characterId }: PinnedMemory) =>
        characterId !== message.author && !heardBy.includes(characterId);
      const choices = await confirmFor(pins.filter(isLost), {
        title: t("story.confirm.heardTitle"),
        message: sayCost(holders, count > 0 ? t("story.confirm.heardBody", { count }) : undefined),
        confirmLabel: t("story.confirm.heardConfirm"),
        isNeeded: count > 0 || holders > 1,
      });
      if (!choices) {
        return;
      }
      await settlePins(choices);
      await engine.correctHeard(branch, message.id, heardBy);
      isKept = true;
    });
    return isKept;
  }

  async function regenerate(message: Message, answerFrom?: string) {
    setProblem(undefined);
    playOn();
    await withComposerFocus(() => session.regenerate(message, answerFrom));
  }

  async function showVersion(messageId: string) {
    setVersionsOf(undefined);
    await runChange(() => engine.showVersion(branch, messageId));
  }

  async function continueFrom(messageId: string) {
    setVersionsOf(undefined);
    await startBranch({ messageId });
  }

  async function removeVersion(version: Message, at: number) {
    const isSure = await confirmDeletion({
      title: t("story.versions.deleteTitle", { at }),
      message: t("story.versions.deleteBody"),
      confirmLabel: t("story.versions.deleteConfirm"),
    });
    if (!isSure) {
      return;
    }
    if ((versions.get(replyOf(version))?.length ?? 0) <= 2) {
      // Only the one on show is left, which is no list.
      setVersionsOf(undefined);
    }
    await runChange(async () => {
      if (!(await engine.deleteVersion(branch, version.id))) {
        setVersionsOf(undefined);
        setProblem(t("story.versions.elsewhere"));
      }
    });
  }

  async function mark(useId: string, isRefusal: boolean) {
    setProblem(undefined);
    try {
      await markRefusal(storage, { useId, isRefusal });
    } catch (error) {
      setProblem(toAppError(error).message);
    }
    reloadUses();
  }

  /** What the player can say about the model that wrote a reply, unless the provider's filter has said it already. */
  function refusalOf(message: Message): MessageRefusal | undefined {
    const use = message.useId === undefined ? undefined : record.byId.get(message.useId);
    const count = use && record.counts.get(use.modelId);
    if (!use || !count || use.refusal === "provider") {
      return undefined;
    }
    return {
      isMarked: use.refusal === "player",
      refused: count.refused,
      replies: count.replies,
      onMark: (isRefusal) => void mark(use.id, isRefusal),
      onTryAnother: () => {
        setIsModelOpen(true);
      },
    };
  }

  async function catchUp() {
    setProblem(undefined);
    setIsCatchingUp(true);
    try {
      await engine.catchUp(branch, background.current?.signal);
    } catch (error) {
      if (background.current?.signal.aborted !== true) {
        setProblem(toAppError(error).message);
      }
    } finally {
      setIsCatchingUp(false);
    }
  }

  const isMemoryBehind = status?.isMemoryBehind === true && !isReplying;
  const isWorking = isCatchingUp || status?.activity === "reflecting";
  const disabledNote = canReply ? undefined : t("story.composer.noCharacter");
  const isAnswerDue = last?.author === USER;
  const branchName = nameBranch(
    branches.find(({ id }) => id === branch.branchId) ?? { id: branch.branchId, name: "" },
    all,
  );
  const compared = branches.find(({ id }) => id === comparedId);
  const playing = branches.find(({ id }) => id === branch.branchId);
  /** Whether nothing was said in this branch yet, when it looks the same as the one it was made from. */
  const isFresh =
    isBranched &&
    branch.branchId !== FIRST_BRANCH_ID &&
    !isReplying &&
    !all.some(({ branchId }) => branchId === branch.branchId);
  const needsRetry = !isReplying && canReply && (isAnswerDue || session.isCutShort);
  /** Whether what waits for an answer is where the branch starts, and nobody failed to answer it. */
  const isStartDue = isFresh && isAnswerDue && !session.isCutShort;
  const panelIsSheet = isPanelOpen && isNarrow;
  const pickModel = {
    label: t("story.model.pick"),
    onClick: () => {
      setIsModelOpen(true);
    },
  };
  const openSettings = { label: t("failure.settings"), to: "/settings" };
  const openPins = {
    label: t("story.remember.openMemory", { name: failedCharacterId ? personOf(failedCharacterId).name : "" }),
    onClick: (opener: HTMLButtonElement) => {
      if (failedCharacterId) {
        openMemory(failedCharacterId, opener);
      }
    },
  };
  const failureActions = MODEL_FAILURES.has(failureCode)
    ? [pickModel]
    : KEY_FAILURES.has(failureCode)
      ? [openSettings]
      : failureCode === PINS_FAILURE
        ? failedCharacterId
          ? [openPins, pickModel]
          : [pickModel]
        : [];
  const showBranches =
    panel === "branches" ? null : (
      <button
        type="button"
        className={isStartDue ? "btn ghost sm" : "btn sm"}
        onClick={(event) => {
          togglePanel("branches", event.currentTarget);
        }}
      >
        {t("story.branches.show")}
      </button>
    );

  return (
    <div className="story-layout" data-panel={isPanelOpen ? "" : undefined}>
      <title>{`${heading} · ${t("brand.name")}`}</title>
      <Ambient picture={cast[0]!.picture} hue={cast[0]!.hue} name={cast[0]!.name} isWorking={isReplying} />
      <div className="story-main" ref={scroll} inert={panelIsSheet}>
        <header className="story-header">
          <Link to="/" className="icon-btn story-back" aria-label={t("story.back")}>
            <i className="ic-phosphor-caret-left" aria-hidden="true" />
          </Link>
          <AvatarGroup people={cast} />
          <div className="story-heading" data-branched={isBranched ? "" : undefined}>
            <h1>{heading}</h1>
            {!story.title ? null : isShared ? (
              <span className="story-with">{castNames}</span>
            ) : library.has(castIds[0]!) ? (
              <Link to={`/characters/${castIds[0]!}`} className="story-with">
                {castNames}
              </Link>
            ) : null}
            {isBranched ? (
              <span className="story-on" aria-hidden="true">
                {branchName}
              </span>
            ) : null}
          </div>
          {isBranched ? (
            <button
              type="button"
              className="story-branch"
              aria-label={t("story.branches.header", { name: branchName })}
              aria-expanded={panel === "branches"}
              aria-controls="story-branches"
              onClick={(event) => {
                togglePanel("branches", event.currentTarget);
              }}
            >
              <i className="ic-phosphor-git-branch" aria-hidden="true" />
              <span>{branchName}</span>
            </button>
          ) : null}
          <IconButton
            icon="ic-phosphor-magnifying-glass"
            label={t("story.past.open")}
            aria-expanded={panel === "past"}
            aria-controls="story-past"
            onClick={(event) => {
              togglePanel("past", event.currentTarget);
            }}
          />
          <IconButton
            icon="ic-phosphor-sidebar-simple"
            className="story-toggle"
            label={t("story.details.toggle")}
            aria-expanded={panel === "details"}
            aria-controls="story-details"
            onClick={(event) => {
              if (panel === "details") {
                panelOpener.current = event.currentTarget;
                closePanel();
              } else {
                openDetails(event.currentTarget);
              }
            }}
          />
        </header>

        <div className="story-column">
          <StoryOpening story={story} cast={cast} heading={heading} />
          {persona === undefined ? <p className="hint">{t("story.composer.noPersona")}</p> : null}

          <UnreadableNotice kind="story" storyId={story.id} />

          <ol ref={log} className="story-log" role="log" aria-label={t("story.log")} tabIndex={-1}>
            {messages.map((message, index) => (
              <MessageItem
                // One row for a reply, whichever version it shows, so moving between them keeps the focus.
                key={replyOf(message)}
                message={message}
                author={personOf(message.author)}
                audience={
                  isShared
                    ? {
                        others: cast.filter(({ id }) => id !== message.author),
                        activeIds,
                        onChange: (heardBy) => correctHeard(message, heardBy),
                      }
                    : undefined
                }
                isLatest={index === messages.length - 1}
                canRegenerate={canReply && isReplaceable(message, index)}
                steps={
                  index > answeredAt && countVersions(message) > 1 ? (
                    <VersionSteps
                      branch={branch}
                      message={message}
                      versions={versions.get(replyOf(message))!}
                      name={personOf(message.author).name}
                      memoryKey={`${status?.activity} ${status?.unreflectedReplies}`}
                      isBusy={isReplying}
                      onShow={(id) => void showVersion(id)}
                      onOpenAll={() => {
                        setVersionsOf(replyOf(message));
                      }}
                    />
                  ) : undefined
                }
                pastVersions={
                  index < answeredAt && countVersions(message) > 1
                    ? {
                        count: countVersions(message),
                        onOpen: () => {
                          setVersionsOf(replyOf(message));
                        },
                      }
                    : undefined
                }
                isBusy={isReplying}
                isPicked={message.id === pickedId}
                isShown={message.id === shownId}
                onLeave={() => {
                  setShownId(undefined);
                }}
                onPick={() => {
                  setPickedId((current) => (current === message.id ? undefined : message.id));
                }}
                getDrafting={
                  canReply && message.author === USER ? () => draftAfter(messages.slice(0, index)) : undefined
                }
                isNew={message.author === USER && !openedWith.has(message.id)}
                onEdit={(text) => edit(message, text)}
                onDelete={() => remove(message)}
                onBranch={() => void startBranch({ messageId: message.id })}
                onTryBranch={(text) => startBranch({ messageId: message.id, text })}
                onRegenerate={(answerFrom) => regenerate(message, answerFrom)}
                answerers={active.filter(({ id }) => id !== message.author)}
                onRemember={
                  castIds.some((id) => message.author === id || message.heardBy.includes(id))
                    ? (opener) => void askWhatToRemember(message, opener)
                    : undefined
                }
                remembered={
                  remembered?.messageId === message.id
                    ? {
                        names: remembered.characterIds.map((id) => personOf(id).name),
                        onShow: (opener) => {
                          openMemory(remembered.characterIds[0]!, opener);
                        },
                      }
                    : undefined
                }
                refusal={refusalOf(message)}
              />
            ))}
            {reply && (reply.step || reply.text) ? (
              <li
                // Each reply of a round arrives on its own, as a message does.
                key={`${speaker?.id ?? "nobody"}-${last?.id ?? "first"}`}
                className="message message-character"
                data-new=""
                aria-hidden="true"
              >
                {speaker ? (
                  <div className="message-author">
                    <Avatar picture={speaker.picture} hue={speaker.hue} name={speaker.name} size="sm" />
                    <strong>{speaker.name}</strong>
                  </div>
                ) : null}
                <div className="message-body">
                  {reply.text ? (
                    <div className="message-stream">
                      <MessageMarkdown text={reply.text} />
                    </div>
                  ) : (
                    <p className="thinking">
                      <span key={reply.step} className="thinking-step">
                        {t(THINKING_LABELS[reply.step ?? "start"])}
                      </span>
                      <span className="stream-cursor" />
                    </p>
                  )}
                </div>
              </li>
            ) : null}
          </ol>
          {messages.length === 0 && !reply ? (
            <div className="story-empty">
              <p>{t(lone ? "story.empty.alone" : "story.empty.cast")}</p>
              {lone && canReply ? (
                <button type="button" className="btn sm" onClick={() => void carryOn(lone.id)}>
                  {t("story.empty.open", { name: lone.name })}
                </button>
              ) : null}
            </div>
          ) : null}
          <output className="visually-hidden">{announcement}</output>

          {failure ? (
            <ErrorAlert
              message={failure}
              onRetry={needsRetry ? () => void session.retry() : undefined}
              actions={failureActions}
            />
          ) : null}
          {!failure && needsRetry ? (
            <div className="story-note">
              <p>
                {t(
                  isStartDue ? "story.branches.unanswered" : isAnswerDue ? "story.retry.note" : "story.retry.cutShort",
                )}
              </p>
              <button type="button" className="btn sm" onClick={() => void session.retry()}>
                {t(isStartDue ? "story.branches.answer" : "story.retry.button")}
              </button>
              {isStartDue ? showBranches : null}
            </div>
          ) : null}
          {isFresh && !needsRetry ? (
            <div className="story-note">
              <p>{t("story.branches.started")}</p>
              {showBranches}
            </div>
          ) : null}
          {problem ? <ErrorAlert message={problem} /> : null}

          {isMemoryBehind && !isWorking ? (
            <div className="story-note">
              <p>
                {t("story.behind.note", { count: status?.unreflectedReplies ?? 0 })}{" "}
                <span className="quiet">{t("story.behind.cost")}</span>
              </p>
              <button type="button" className="btn sm" onClick={() => void catchUp()}>
                {t("story.behind.button")}
              </button>
            </div>
          ) : null}
          {status?.isEmbedderFailing ? <p className="hint">{t("story.embedder.failing")}</p> : null}
          {status?.isSummaryFailing ? <p className="hint">{t("story.summary.failing")}</p> : null}
        </div>

        <div className="story-foot">
          <div className="jumps">
            {wayBack ? (
              <button
                type="button"
                className="jump"
                data-shown=""
                data-back=""
                onClick={() => {
                  goBack(wayBack);
                }}
              >
                <i className="ic-phosphor-arrow-u-up-left" aria-hidden="true" />
                <span>
                  {wayBack.branchId === undefined
                    ? t("story.past.back")
                    : t("story.past.backTo", {
                        name: nameBranch(
                          branches.find(({ id }) => id === wayBack.branchId) ?? { id: wayBack.branchId, name: "" },
                          all,
                        ),
                      })}
                </span>
              </button>
            ) : null}
            <button
              type="button"
              className="jump"
              data-shown={isAway ? "" : undefined}
              tabIndex={isAway ? 0 : -1}
              aria-hidden={!isAway}
              onClick={() => {
                setWayBack(undefined);
                jump();
              }}
            >
              <i className="ic-phosphor-arrow-down" aria-hidden="true" />
              {t("story.jump")}
            </button>
          </div>
          <Composer
            ref={composer}
            storyId={story.id}
            isReading={isArrivingElsewhere}
            personaName={personaName}
            background={isWorking && !isReplying ? t("story.behind.working") : undefined}
            aside={
              <>
                <button
                  type="button"
                  className="composer-direct"
                  aria-controls="story-details"
                  onClick={(event) => {
                    openDetails(event.currentTarget);
                    setDetailsTab("story");
                    setIsDirecting(true);
                    document.querySelector<HTMLElement>(`#${NEW_DIRECTION_ID}`)?.focus();
                  }}
                >
                  <i className="ic-phosphor-signpost" aria-hidden="true" />
                  {t("directions.direct")}
                </button>
                <ModelButton look="chip" {...model} isOpen={isModelOpen} onOpenChange={setIsModelOpen} />
              </>
            }
            isReplying={isReplying}
            disabledNote={disabledNote}
            cast={
              lone
                ? undefined
                : {
                    people: active,
                    speakingId: reply?.characterId,
                    onContinue: (answerFrom) => void carryOn(answerFrom),
                  }
            }
            onSend={(said, restore) => void send(said, restore)}
            onStop={session.stop}
            {...draftAfter(messages)}
            about={last && `${last.id} ${last.text}`}
          />
        </div>
      </div>

      {openVersions.length > 1 && shownVersion >= 0 ? (
        <VersionsDialog
          versions={openVersions}
          shownId={messages[shownVersion]!.id}
          personOf={personOf}
          isBusy={isReplying}
          onShow={shownVersion > answeredAt ? (id) => void showVersion(id) : undefined}
          onContinue={shownVersion < answeredAt ? (id) => void continueFrom(id) : undefined}
          onDelete={(version, at) => void removeVersion(version, at)}
          onClose={() => {
            setVersionsOf(undefined);
          }}
        />
      ) : null}
      {unsure ? (
        <PresentDialog
          people={unsure.ids.map(personOf)}
          onChoose={unsure.answer}
          onClose={() => {
            unsure.answer();
          }}
        />
      ) : null}
      {remembering ? (
        <RememberDialog
          proposals={remembering.proposals}
          personOf={personOf}
          onRemember={(memories) => remember(remembering.messageId, memories)}
          onOpenMemory={(id) => {
            setRemembering(undefined);
            openMemory(id, remembering.opener);
          }}
          onClose={() => {
            setRemembering(undefined);
          }}
        />
      ) : null}
      {affected ? (
        <AffectedPinsDialog
          {...affected}
          personOf={personOf}
          onConfirm={affected.answer}
          onClose={() => {
            affected.answer();
          }}
        />
      ) : null}
      {playing && compared ? (
        <CompareBranches
          branches={[
            { branch: playing, label: branchName },
            { branch: compared, label: nameBranch(compared, all) },
          ]}
          characters={characters}
          personOf={personOf}
          onClose={() => {
            setComparedId(undefined);
          }}
        />
      ) : null}
      {panel === "past" ? (
        <>
          <button type="button" className="scrim" tabIndex={-1} aria-hidden="true" onClick={closePanel} />
          <aside ref={aside} id="story-past" className="details" aria-labelledby="story-past-heading">
            <div className="details-head">
              <h2 id="story-past-heading" ref={panelHeading} tabIndex={-1}>
                {t("story.past.title")}
              </h2>
              <IconButton icon="ic-phosphor-x" label={t("story.past.close")} tip="" onClick={closePanel} />
            </div>
            <PastPanel
              branch={branch}
              branches={branches}
              messages={messages}
              all={all}
              cast={cast}
              personOf={personOf}
              search={past}
              onSearch={setSearch}
              box={searchBox}
              onShow={(messageId, branchId) => {
                if (branchId === branch.branchId) {
                  showMessage(messageId);
                } else {
                  showElsewhere(messageId, branchId);
                }
              }}
            />
          </aside>
        </>
      ) : null}
      {panel === "branches" ? (
        <>
          <button type="button" className="scrim" tabIndex={-1} aria-hidden="true" onClick={closePanel} />
          <aside ref={aside} id="story-branches" className="details" aria-labelledby="story-branches-heading">
            <div className="details-head">
              <h2 id="story-branches-heading" ref={panelHeading} tabIndex={-1}>
                {t("story.branches.title")}
              </h2>
              <IconButton icon="ic-phosphor-x" label={t("story.branches.close")} tip="" onClick={closePanel} />
            </div>
            <BranchesPanel
              branch={branch}
              branches={branches}
              messages={all}
              isBusy={isReplying}
              onOpen={({ id }) => {
                // On a narrow screen the list covers the story, so it makes way for it.
                leaveArrival(storage, { storyId: story.id, branchId: id }, { isListOpen: !isNarrow });
              }}
              onStay={() => {
                if (isNarrow) {
                  closePanel();
                }
              }}
              onRename={renameBranch}
              onCompare={({ id }) => {
                setComparedId(id);
              }}
              onDelete={(target, name, hasOthersUnder) => void removeBranch(target, name, hasOthersUnder)}
            />
          </aside>
        </>
      ) : null}
      {panel === "details" ? (
        <>
          <button type="button" className="scrim" tabIndex={-1} aria-hidden="true" onClick={closePanel} />
          <aside ref={aside} id="story-details" className="details" aria-labelledby="story-details-heading">
            <div className="details-head">
              <h2 id="story-details-heading" ref={panelHeading} tabIndex={-1}>
                {t("story.details.heading", { name: personOf(insideId).name })}
              </h2>
              <IconButton icon="ic-phosphor-x" label={t("story.details.close")} tip="" onClick={closePanel} />
            </div>
            {isShared ? (
              <CastPicker
                label={t("story.details.whose")}
                isLabelHidden
                people={cast}
                value={insideId}
                onChange={setInsideId}
              />
            ) : null}
            <DetailsPanel
              branch={branch}
              story={story}
              characterId={insideId}
              characters={characters}
              personOf={personOf}
              persona={persona}
              messages={messages}
              activity={status?.activity}
              tab={detailsTab}
              onTabChange={setDetailsTab}
              onChanged={(done) => {
                setRemembered(undefined);
                setDetailsNotice(t(`story.details.${done}`));
              }}
              onShowMessage={showMessage}
              onStoryChange={change}
              isDirecting={isDirecting}
              onDirectingChange={setIsDirecting}
              model={
                <>
                  <ModelButton look="field" {...model} />
                  {model.isBusy || switched ? (
                    <p className="hint">
                      {model.isBusy ? t("story.model.waiting", { name: nameModel(modelId) }) : switched}
                    </p>
                  ) : null}
                </>
              }
            />
          </aside>
        </>
      ) : null}
    </div>
  );
}
