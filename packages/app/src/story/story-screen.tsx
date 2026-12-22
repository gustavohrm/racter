import { useCallback, useEffect, useRef, useState } from "react";

import { toAppError } from "../errors";
import { useT } from "../i18n";
import { useModels } from "../models";
import { useServices } from "../services";
import { SimulationError } from "../simulation";
import type { ThinkingStep } from "../simulation";
import type { Character, Message, Persona, Story } from "../stories/schema";
import { Ambient } from "../ui/ambient";
import { Avatar } from "../ui/avatar";
import { confirmChange, confirmDeletion } from "../ui/dialogs";
import { ErrorAlert } from "../ui/error-alert";
import { IconButton } from "../ui/icon-button";
import { Link } from "../ui/link";
import { useMediaQuery } from "../ui/use-media-query";
import { Composer, type ComposerHandle } from "./composer";
import { DetailsPanel } from "./details-panel";
import type { DetailsTab } from "./details-panel";
import { MessageItem } from "./message-item";
import { MessageMarkdown } from "./message-markdown";
import { StoryNotices } from "./story-notices";
import { StoryOpening } from "./story-opening";
import { useFollowBottom } from "./use-follow-bottom";
import { useStorySession } from "./use-story-session";

/** The failures whose message tells the user to pick another model, so the card offers the picker. */
const MODEL_FAILURES: ReadonlySet<string | undefined> = new Set([
  "provider.invalid-request",
  "provider.unavailable",
  "provider.invalid-output",
]);

const THINKING_LABELS = {
  "catch-up": "story.thinking.catchUp",
  recall: "story.thinking.recall",
  appraise: "story.thinking.appraise",
  check: "story.thinking.check",
  revise: "story.thinking.revise",
} as const satisfies Record<ThinkingStep, string>;

export interface StoryScreenProps {
  story: Story;
  /** `undefined` when the character was deleted after the story began. */
  character: Character | undefined;
  /** `undefined` when the persona was deleted after the story began. */
  persona: Persona | undefined;
  initialMessages: Message[];
  /** Whether to show the storage notice, which the page decides from how many stories exist and what was dismissed. */
  showStorageNotice: boolean;
}

/**
 * A story being played: its messages, the reply on its way, the box to write the next one, and the details of
 * what the character remembers.
 *
 * @remarks
 * The memory of the story catches up in the background when the screen opens and stops when it closes, so a
 * story left behind by a failed reflection mends itself without the user asking. Everything that changes
 * messages goes through the engine, which rebuilds the memory the change affects.
 */
export function StoryScreen({
  story: opened,
  character,
  persona,
  initialMessages,
  showStorageNotice,
}: StoryScreenProps) {
  const t = useT();
  const { engine, preferences, storage } = useServices();
  const [modelId, setModelId] = useState(opened.modelId);
  const story = modelId === opened.modelId ? opened : { ...opened, modelId };
  const session = useStorySession(story.id, initialMessages);
  const { messages, reply, failure, failureCode, status } = session;
  const [isDetailsOpen, setIsDetailsOpen] = useState(false);
  const [detailsTab, setDetailsTab] = useState<DetailsTab>("now");
  const [isModelOpen, setIsModelOpen] = useState(false);
  const [problem, setProblem] = useState<string | undefined>(undefined);
  const [detailsNotice, setDetailsNotice] = useState("");
  const [isNoticeShown, setIsNoticeShown] = useState(showStorageNotice);
  const [isCatchingUp, setIsCatchingUp] = useState(false);
  const composer = useRef<ComposerHandle>(null);
  const detailsHeading = useRef<HTMLHeadingElement>(null);
  const detailsToggle = useRef<HTMLButtonElement>(null);
  const background = useRef<AbortController | undefined>(undefined);
  const scroll = useRef<HTMLDivElement>(null);
  /** The message a finger tapped, whose actions show; a pointer gets them by hovering. */
  const [pickedId, setPickedId] = useState<string | undefined>(undefined);
  // The messages the story opened with stay still; the ones written since arrive.
  const [openedWith] = useState(() => new Set(initialMessages.map((message) => message.id)));
  const [models] = useModels();
  const isNarrow = useMediaQuery("(max-width: 79.99rem)");
  const { follow, isAway, jump } = useFollowBottom([messages, reply], scroll);

  const characterName = character?.name ?? t("home.unknownCharacter");
  const personaName = persona?.name ?? t("story.unknownPersona");
  const heading = story.title || characterName;
  const isReplying = reply !== undefined;
  const announcement = isReplying ? t("story.writing", { name: characterName }) : detailsNotice;
  const last = messages.at(-1);
  const lastReply = messages.findLast((message) => message.author === "character");
  const canReply = character !== undefined;
  const modelName =
    (models.status === "ready" ? models.value.find((model) => model.id === modelId)?.name : undefined) ?? modelId;

  // A story reopened with its memory behind, or its search index stale, mends itself in the background.
  useEffect(() => {
    const own = new AbortController();
    background.current = own;
    void (async () => {
      try {
        await engine.reembed(story.id, own.signal);
      } catch {
        // The status shows an embedder that fails; the catch-up below does not need it.
      }
      try {
        await engine.catchUp(story.id, own.signal);
      } catch {
        // A failure shows as memory that is still behind, with a button to try again.
      }
    })();
    return () => {
      own.abort();
    };
  }, [engine, story.id]);

  // Focus moves into the panel when it opens, and back to the button that opened it when it closes.
  const wasOpen = useRef(false);
  useEffect(() => {
    if (isDetailsOpen && !wasOpen.current && !isModelOpen) {
      detailsHeading.current?.focus();
    }
    if (!isDetailsOpen && wasOpen.current) {
      detailsToggle.current?.focus();
    }
    wasOpen.current = isDetailsOpen;
  }, [isDetailsOpen, isModelOpen]);

  useEffect(() => {
    if (!isDetailsOpen) {
      return;
    }
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setIsDetailsOpen(false);
      }
    }
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [isDetailsOpen]);

  const withComposerFocus = useCallback(async (work: () => Promise<void>) => {
    const hadFocus = composer.current?.hasFocus() ?? false;
    await work();
    if (hadFocus) {
      composer.current?.focus();
    }
  }, []);

  async function send(text: string, restore: () => void) {
    follow();
    setProblem(undefined);
    await withComposerFocus(() => session.send(text, restore));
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
    const count = await engine.countReflectionsAfter(story.id, { kind: "edit", messageId: message.id });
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
      await engine.editMessage(story.id, message.id, text);
      isKept = true;
    });
    return isKept;
  }

  async function remove(message: Message) {
    setProblem(undefined);
    try {
      const count = await engine.countReflectionsAfter(story.id, { kind: "delete", messageId: message.id });
      if (
        !(await confirmDeletion({
          title: t("story.confirm.deleteTitle"),
          message: count > 0 ? t("story.confirm.deleteBody", { count }) : t("story.confirm.deleteAloneBody"),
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
        await engine.deleteMessage(story.id, message.id);
      }),
    );
  }

  async function regenerate(message: Message) {
    setProblem(undefined);
    try {
      const count = await engine.countReflectionsAfter(story.id, { kind: "regenerate", messageId: message.id });
      if (
        count > 0 &&
        !(await confirmChange({
          title: t("story.confirm.regenerateTitle"),
          message: t("story.confirm.regenerateBody", { count }),
          confirmLabel: t("story.confirm.regenerateConfirm"),
        }))
      ) {
        return;
      }
    } catch (error) {
      setProblem(toAppError(error).message);
      return;
    }
    follow();
    await withComposerFocus(() => session.regenerate());
  }

  function pickModel() {
    setDetailsTab("story");
    setIsDetailsOpen(true);
    setIsModelOpen(true);
  }

  async function readModel() {
    const stored = await storage.stories.get(story.id);
    if (!stored) {
      throw new SimulationError("simulation.story-missing");
    }
    setModelId(stored.modelId);
  }

  async function catchUp() {
    setProblem(undefined);
    setIsCatchingUp(true);
    try {
      await engine.catchUp(story.id, background.current?.signal);
    } catch (error) {
      if (background.current?.signal.aborted !== true) {
        setProblem(toAppError(error).message);
      }
    } finally {
      setIsCatchingUp(false);
    }
  }

  async function dismissNotice() {
    setIsNoticeShown(false);
    try {
      await preferences.dismissStorageNotice();
    } catch {
      // It shows again next time, which is a nuisance and not a loss.
    }
  }

  const isMemoryBehind = status?.isMemoryBehind === true && !isReplying;
  const isWorking = isCatchingUp || status?.activity === "reflecting";
  const disabledNote = canReply ? undefined : t("story.composer.noCharacter");
  const needsRetry = !isReplying && canReply && last?.author === "user";
  const panelIsSheet = isDetailsOpen && isNarrow;

  return (
    <div className="story-layout" data-details={isDetailsOpen ? "" : undefined}>
      <title>{`${heading} · ${t("brand.name")}`}</title>
      <Ambient picture={character?.picture} name={characterName} isWorking={isReplying} />
      <div className="story-main" ref={scroll} inert={panelIsSheet}>
        <header className="story-header">
          <Link to="/" className="icon-btn story-back" aria-label={t("story.back")}>
            <i className="ic-phosphor-caret-left" aria-hidden="true" />
          </Link>
          <Avatar picture={character?.picture} name={characterName} size="sm" characterId={character?.id} />
          <div className="story-heading">
            <h1>{heading}</h1>
            {story.title && character ? (
              <Link to={`/characters/${character.id}`} className="story-with">
                {characterName}
              </Link>
            ) : null}
          </div>
          <IconButton
            ref={detailsToggle}
            icon="ic-phosphor-sidebar-simple"
            className="story-toggle"
            label={t("story.details.toggle")}
            aria-expanded={isDetailsOpen}
            aria-controls="story-details"
            onClick={() => {
              setIsDetailsOpen((current) => !current);
            }}
          />
        </header>

        <div className="story-column">
          <StoryOpening story={story} character={character} name={characterName} />
          {isNoticeShown ? <StoryNotices onDismiss={() => void dismissNotice()} /> : null}
          {persona === undefined ? <p className="hint">{t("story.composer.noPersona")}</p> : null}

          <ol className="story-log" role="log" aria-label={t("story.log")}>
            {messages.map((message) => (
              <MessageItem
                key={message.id}
                message={message}
                authorName={message.author === "user" ? personaName : characterName}
                authorPicture={message.author === "user" ? persona?.picture : character?.picture}
                canRegenerate={canReply && message.id === lastReply?.id && message.id === last?.id}
                isBusy={isReplying}
                isPicked={message.id === pickedId}
                onPick={() => {
                  setPickedId((current) => (current === message.id ? undefined : message.id));
                }}
                isNew={message.author === "user" && !openedWith.has(message.id)}
                onEdit={(text) => edit(message, text)}
                onDelete={() => remove(message)}
                onRegenerate={() => regenerate(message)}
              />
            ))}
            {reply ? (
              <li className="message message-character" data-new="" aria-hidden="true">
                <div className="message-author">
                  <Avatar picture={character?.picture} name={characterName} size="sm" />
                  <strong>{characterName}</strong>
                </div>
                <div className="message-body">
                  {reply.text ? (
                    <div className="message-stream">
                      <MessageMarkdown text={reply.text} />
                    </div>
                  ) : (
                    <p className="thinking">
                      <span key={reply.step ?? "starting"} className="thinking-step">
                        {reply.step ? t(THINKING_LABELS[reply.step]) : t("story.thinking.starting")}
                      </span>
                      <span className="stream-cursor" />
                    </p>
                  )}
                </div>
              </li>
            ) : null}
          </ol>
          {messages.length === 0 && !reply ? (
            <p className="story-empty">{t("story.empty", { name: characterName })}</p>
          ) : null}
          <output className="visually-hidden">{announcement}</output>

          {failure ? (
            <ErrorAlert
              message={failure}
              onRetry={needsRetry ? () => void session.retry() : undefined}
              action={
                MODEL_FAILURES.has(failureCode) ? { label: t("story.model.pick"), onClick: pickModel } : undefined
              }
            />
          ) : null}
          {!failure && needsRetry ? (
            <div className="story-note">
              <p>{t("story.retry.note")}</p>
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
              <button
                type="button"
                className="model-chip"
                aria-label={t("story.model.chip", { name: modelName })}
                onClick={pickModel}
              >
                <span>{modelName}</span>
                <i className="ic-phosphor-caret-down" aria-hidden="true" />
              </button>
            }
            isReplying={isReplying}
            disabledNote={disabledNote}
            onSend={(text, restore) => void send(text, restore)}
            onStop={session.stop}
          />
        </div>
      </div>

      {isDetailsOpen ? (
        <>
          <button
            type="button"
            className="scrim"
            tabIndex={-1}
            aria-hidden="true"
            onClick={() => {
              setIsDetailsOpen(false);
            }}
          />
          <aside id="story-details" className="details" aria-labelledby="story-details-heading">
            <div className="details-head">
              <h2 id="story-details-heading" ref={detailsHeading} tabIndex={-1}>
                {t("story.details.heading", { name: characterName })}
              </h2>
              <IconButton
                icon="ic-phosphor-x"
                label={t("story.details.close")}
                tip=""
                onClick={() => {
                  setIsDetailsOpen(false);
                }}
              />
            </div>
            <DetailsPanel
              story={story}
              character={character}
              persona={persona}
              messages={messages}
              activity={status?.activity}
              tab={detailsTab}
              onTabChange={setDetailsTab}
              onChanged={(done) => {
                setDetailsNotice(t(done === "saved" ? "story.details.saved" : "story.details.deleted"));
              }}
              isReplying={isReplying}
              isModelOpen={isModelOpen}
              onModelOpenChange={setIsModelOpen}
              onModelSwitched={readModel}
            />
          </aside>
        </>
      ) : null}
    </div>
  );
}
