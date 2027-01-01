import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { BLOCKED_CODE } from "../ai/types";
import type { Answered } from "../drafting";
import { toAppError } from "../errors";
import { useT } from "../i18n";
import { countUses, labelOf, markRefusal, ModelButton, useModels, useModelUses } from "../models";
import { useServices } from "../services";
import type { StoryChange } from "../simulation";
import { listActive } from "../stories/cast";
import { createPeople } from "../stories/people";
import { replyOf, USER } from "../stories/schema";
import type { BranchRef, Character, Message, Persona, Story } from "../stories/schema";
import { nameCast } from "../stories/story-labels";
import { Ambient } from "../ui/ambient";
import { Avatar } from "../ui/avatar";
import { AvatarGroup } from "../ui/avatar-group";
import { confirmChange, confirmDeletion } from "../ui/dialogs";
import { ErrorAlert } from "../ui/error-alert";
import { IconButton } from "../ui/icon-button";
import { Link } from "../ui/link";
import { useMediaQuery } from "../ui/use-media-query";
import { UnreadableNotice } from "../unreadable/unreadable-notice";
import { CastPicker } from "./cast-picker";
import { Composer, type ComposerHandle } from "./composer";
import { DetailsPanel } from "./details-panel";
import type { DetailsTab } from "./details-panel";
import { NEW_DIRECTION_ID } from "./directions";
import { buildMessageBrief } from "./message-brief";
import { MessageItem } from "./message-item";
import type { MessageRefusal } from "./message-item";
import { MessageMarkdown } from "./message-markdown";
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
export function StoryScreen({ branch, story: opened, characters, persona, initial }: StoryScreenProps) {
  const t = useT();
  const { engine, storage } = useServices();
  const [story, setStory] = useState(opened);
  const { modelId } = story;
  const session = useStorySession(branch, initial);
  const { messages, versions, reply, failure, failureCode, status } = session;
  const [isDetailsOpen, setIsDetailsOpen] = useState(false);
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
  const detailsHeading = useRef<HTMLHeadingElement>(null);
  const details = useRef<HTMLElement>(null);
  /** The button that opened the details, which focus goes back to. */
  const detailsOpener = useRef<HTMLButtonElement | undefined>(undefined);
  const background = useRef<AbortController | undefined>(undefined);
  const scroll = useRef<HTMLDivElement>(null);
  /** The message a finger tapped, whose actions show; a pointer gets them by hovering. */
  const [pickedId, setPickedId] = useState<string | undefined>(undefined);
  /** The reply whose versions are listed, as `replyOf` names it. */
  const [versionsOf, setVersionsOf] = useState<string | undefined>(undefined);
  /** The message the details brought the reader to, until they move on. */
  const [shownId, setShownId] = useState<string | undefined>(undefined);
  // The messages the story opened with stay still; the ones written since arrive.
  const [openedWith] = useState(() => new Set(initial.messages.map((message) => message.id)));
  const [models] = useModels();
  const [uses, reloadUses] = useModelUses();
  const record = useMemo(() => {
    const all = uses.status === "ready" ? uses.value : [];
    return { byId: new Map(all.map((use) => [use.id, use])), counts: countUses(all) };
  }, [uses]);
  const isNarrow = useMediaQuery("(max-width: 79.99rem)");
  const { follow, isAway, jump } = useFollowBottom([messages, reply], scroll);

  // The engine drops a direction for one reply with the reply that used it, so what is shown drops it too.
  const usedIds = messages.flatMap(({ usedDirections = [] }) => usedDirections.map(({ id }) => id));
  if (story.directions?.some(({ id }) => usedIds.includes(id))) {
    setStory({ ...story, directions: story.directions.filter(({ id }) => !usedIds.includes(id)) });
  }

  const library = useMemo(() => new Map(characters.map((character) => [character.id, character])), [characters]);
  const personOf = useMemo(() => createPeople(persona, library), [persona, library]);
  const castIds = story.cast.map(({ characterId }) => characterId);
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

  // Focus moves into the panel when it opens, and back to the button that opened it when it closes.
  const wasOpen = useRef(false);
  useEffect(() => {
    // A form that opened with it has focus already.
    if (isDetailsOpen && !wasOpen.current && !details.current?.contains(document.activeElement)) {
      detailsHeading.current?.focus();
    }
    if (!isDetailsOpen && wasOpen.current) {
      detailsOpener.current?.focus();
    }
    wasOpen.current = isDetailsOpen;
  }, [isDetailsOpen]);

  const closeDetails = useCallback(() => {
    setIsDetailsOpen(false);
    setIsDirecting(false);
  }, []);

  useEffect(() => {
    if (!isDetailsOpen) {
      return;
    }
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        closeDetails();
      }
    }
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [isDetailsOpen, closeDetails]);

  /** Opens the details, or keeps them as they are when they show already. */
  function openDetails(opener: HTMLButtonElement) {
    detailsOpener.current = opener;
    if (!isDetailsOpen) {
      // They open on who spoke last, and then stay on them however the story goes on.
      setInsideId(lastReply?.author ?? castIds[0]!);
      setIsDetailsOpen(true);
    }
  }

  const withComposerFocus = useCallback(async (work: () => Promise<void>) => {
    const hadFocus = composer.current?.hasFocus() ?? false;
    await work();
    if (hadFocus) {
      composer.current?.focus();
    }
  }, []);

  async function send(said: { text: string; answerFrom?: string }, restore: () => void) {
    follow();
    setProblem(undefined);
    await withComposerFocus(() => session.send(said, restore));
  }

  async function carryOn(answerFrom?: string) {
    follow();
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
    try {
      await work();
      await session.reload();
    } catch (error) {
      setProblem(toAppError(error).message);
    }
  }

  async function edit(message: Message, text: string): Promise<boolean> {
    const count = await engine.countReflectionsAfter(branch, { kind: "edit", messageId: message.id });
    if (
      count > 0 &&
      !(await confirmChange({
        title: t("story.confirm.editTitle"),
        message: t("story.confirm.editBody", { count }),
        confirmLabel: t("story.confirm.editConfirm"),
      }))
    ) {
      return false;
    }
    let isKept = false;
    await runChange(async () => {
      await engine.editMessage(branch, message.id, text);
      isKept = true;
    });
    return isKept;
  }

  async function remove(message: Message) {
    setProblem(undefined);
    try {
      const count = await engine.countReflectionsAfter(branch, { kind: "delete", messageId: message.id });
      if (
        !(await confirmDeletion({
          title: t("story.confirm.deleteTitle"),
          message: [
            count > 0 ? t("story.confirm.deleteBody", { count }) : t("story.confirm.deleteAloneBody"),
            ...(countVersions(message) > 1 ? [t("story.confirm.deleteVersions")] : []),
          ].join(" "),
          confirmLabel: t("story.confirm.deleteConfirm"),
        }))
      ) {
        return;
      }
    } catch (error) {
      setProblem(toAppError(error).message);
      return;
    }
    await withComposerFocus(() =>
      runChange(async () => {
        await engine.deleteMessage(branch, message.id);
      }),
    );
  }

  async function correctHeard(message: Message, heardBy: string[]): Promise<boolean> {
    let isKept = false;
    await runChange(async () => {
      const count = await engine.countReflectionsAfter(branch, { kind: "heard", messageId: message.id });
      if (
        count > 0 &&
        !(await confirmChange({
          title: t("story.confirm.heardTitle"),
          message: t("story.confirm.heardBody", { count }),
          confirmLabel: t("story.confirm.heardConfirm"),
        }))
      ) {
        return;
      }
      await engine.correctHeard(branch, message.id, heardBy);
      isKept = true;
    });
    return isKept;
  }

  async function regenerate(message: Message, answerFrom?: string) {
    setProblem(undefined);
    follow();
    await withComposerFocus(() => session.regenerate(message, answerFrom));
  }

  async function showVersion(messageId: string) {
    setVersionsOf(undefined);
    await runChange(() => engine.showVersion(branch, messageId));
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
  const needsRetry = !isReplying && canReply && (isAnswerDue || session.isCutShort);
  const panelIsSheet = isDetailsOpen && isNarrow;

  return (
    <div className="story-layout" data-details={isDetailsOpen ? "" : undefined}>
      <title>{`${heading} · ${t("brand.name")}`}</title>
      <Ambient picture={cast[0]!.picture} hue={cast[0]!.hue} name={cast[0]!.name} isWorking={isReplying} />
      <div className="story-main" ref={scroll} inert={panelIsSheet}>
        <header className="story-header">
          <Link to="/" className="icon-btn story-back" aria-label={t("story.back")}>
            <i className="ic-phosphor-caret-left" aria-hidden="true" />
          </Link>
          <AvatarGroup people={cast} />
          <div className="story-heading">
            <h1>{heading}</h1>
            {!story.title ? null : isShared ? (
              <span className="story-with">{castNames}</span>
            ) : library.has(castIds[0]!) ? (
              <Link to={`/characters/${castIds[0]!}`} className="story-with">
                {castNames}
              </Link>
            ) : null}
          </div>
          <IconButton
            icon="ic-phosphor-sidebar-simple"
            className="story-toggle"
            label={t("story.details.toggle")}
            aria-expanded={isDetailsOpen}
            aria-controls="story-details"
            onClick={(event) => {
              if (isDetailsOpen) {
                detailsOpener.current = event.currentTarget;
                closeDetails();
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

          <ol className="story-log" role="log" aria-label={t("story.log")}>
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
                onRegenerate={(answerFrom) => regenerate(message, answerFrom)}
                answerers={active.filter(({ id }) => id !== message.author)}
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
              action={
                MODEL_FAILURES.has(failureCode)
                  ? {
                      label: t("story.model.pick"),
                      onClick: () => {
                        setIsModelOpen(true);
                      },
                    }
                  : undefined
              }
            />
          ) : null}
          {!failure && needsRetry ? (
            <div className="story-note">
              <p>{t(isAnswerDue ? "story.retry.note" : "story.retry.cutShort")}</p>
              <button type="button" className="btn sm" onClick={() => void session.retry()}>
                {t("story.retry.button")}
              </button>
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
          <button
            type="button"
            className="jump"
            data-shown={isAway ? "" : undefined}
            tabIndex={isAway ? 0 : -1}
            aria-hidden={!isAway}
            onClick={jump}
          >
            <i className="ic-phosphor-arrow-down" aria-hidden="true" />
            {t("story.jump")}
          </button>
          <Composer
            ref={composer}
            storyId={story.id}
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
          onDelete={(version, at) => void removeVersion(version, at)}
          onClose={() => {
            setVersionsOf(undefined);
          }}
        />
      ) : null}
      {isDetailsOpen ? (
        <>
          <button type="button" className="scrim" tabIndex={-1} aria-hidden="true" onClick={closeDetails} />
          <aside ref={details} id="story-details" className="details" aria-labelledby="story-details-heading">
            <div className="details-head">
              <h2 id="story-details-heading" ref={detailsHeading} tabIndex={-1}>
                {t("story.details.heading", { name: personOf(insideId).name })}
              </h2>
              <IconButton icon="ic-phosphor-x" label={t("story.details.close")} tip="" onClick={closeDetails} />
            </div>
            {isShared ? <CastPicker people={cast} value={insideId} onChange={setInsideId} /> : null}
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
                setDetailsNotice(t(done === "saved" ? "story.details.saved" : "story.details.deleted"));
              }}
              onShowMessage={(messageId) => {
                // On a narrow screen the details cover the story, so they make way for it.
                if (isNarrow) {
                  detailsOpener.current = undefined;
                  closeDetails();
                }
                setShownId(messageId);
              }}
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
