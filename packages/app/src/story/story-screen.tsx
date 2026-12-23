import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import type { Answered } from "../drafting";
import { toAppError } from "../errors";
import { useT } from "../i18n";
import { countUses, labelOf, markRefusal, ModelButton, useModels, useModelUses } from "../models";
import { useServices } from "../services";
import type { ThinkingStep } from "../simulation";
import { USER } from "../stories/schema";
import type { Character, Message, Persona, Story } from "../stories/schema";
import { Ambient } from "../ui/ambient";
import { Avatar } from "../ui/avatar";
import { confirmChange, confirmDeletion } from "../ui/dialogs";
import { ErrorAlert } from "../ui/error-alert";
import { IconButton } from "../ui/icon-button";
import { Link } from "../ui/link";
import { useMediaQuery } from "../ui/use-media-query";
import { UnreadableNotice } from "../unreadable/unreadable-notice";
import { Composer, type ComposerHandle } from "./composer";
import { DetailsPanel } from "./details-panel";
import type { DetailsTab } from "./details-panel";
import { buildMessageBrief } from "./message-brief";
import { MessageItem } from "./message-item";
import type { MessageRefusal } from "./message-item";
import { MessageMarkdown } from "./message-markdown";
import { StoryOpening } from "./story-opening";
import { useFollowBottom } from "./use-follow-bottom";
import { useModelSwitch } from "./use-model-switch";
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
export function StoryScreen({ story: opened, character, persona, initialMessages }: StoryScreenProps) {
  const t = useT();
  const { engine, storage } = useServices();
  const [modelId, setModelId] = useState(opened.modelId);
  const story = modelId === opened.modelId ? opened : { ...opened, modelId };
  const session = useStorySession(story.id, initialMessages);
  const { messages, reply, failure, failureCode, status } = session;
  const [isDetailsOpen, setIsDetailsOpen] = useState(false);
  const [detailsTab, setDetailsTab] = useState<DetailsTab>("now");
  const [isModelOpen, setIsModelOpen] = useState(false);
  const [problem, setProblem] = useState<string | undefined>(undefined);
  const [detailsNotice, setDetailsNotice] = useState("");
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
  const [uses, reloadUses] = useModelUses();
  const record = useMemo(() => {
    const all = uses.status === "ready" ? uses.value : [];
    return { byId: new Map(all.map((use) => [use.id, use])), counts: countUses(all) };
  }, [uses]);
  const isNarrow = useMediaQuery("(max-width: 79.99rem)");
  const { follow, isAway, jump } = useFollowBottom([messages, reply], scroll);

  const characterName = character?.name ?? t("home.unknownCharacter");
  const personaName = persona?.name ?? t("story.unknownPersona");
  const heading = story.title || characterName;
  const isReplying = reply !== undefined;
  const last = messages.at(-1);
  const lastReply = messages.findLast((message) => message.author !== USER);
  const canReply = character !== undefined;
  /** What a message of the player's that comes after these is drafted from, and what it answers. */
  const draftAfter = (before: readonly Message[]) => {
    const heard = before.findLast((message) => message.author !== USER);
    const answered: Answered | undefined = heard && {
      name: characterName,
      picture: character?.picture,
      hue: character?.hue,
      text: heard.text,
    };
    return {
      modelId,
      answered,
      getBrief: () => buildMessageBrief({ story, character, persona, personaName, characterName, messages: before }),
    };
  };
  const modelSwitch = useModelSwitch({ storyId: story.id, modelId, onSwitched: setModelId, onProblem: setProblem });
  const nameModel = (id: string) => {
    const listed = models.status === "ready" ? models.value.find((model) => model.id === id) : undefined;
    return labelOf(listed ?? { id, name: id }).name;
  };
  const switched = modelSwitch.doneId ? t("story.model.done", { name: nameModel(modelSwitch.doneId) }) : "";
  const announcement = isReplying ? t("story.writing", { name: characterName }) : detailsNotice || switched;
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
    if (isDetailsOpen && !wasOpen.current) {
      detailsHeading.current?.focus();
    }
    if (!isDetailsOpen && wasOpen.current) {
      detailsToggle.current?.focus();
    }
    wasOpen.current = isDetailsOpen;
  }, [isDetailsOpen]);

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
      await engine.catchUp(story.id, background.current?.signal);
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
  const needsRetry = !isReplying && canReply && last?.author === USER;
  const panelIsSheet = isDetailsOpen && isNarrow;

  return (
    <div className="story-layout" data-details={isDetailsOpen ? "" : undefined}>
      <title>{`${heading} · ${t("brand.name")}`}</title>
      <Ambient picture={character?.picture} hue={character?.hue} name={characterName} isWorking={isReplying} />
      <div className="story-main" ref={scroll} inert={panelIsSheet}>
        <header className="story-header">
          <Link to="/" className="icon-btn story-back" aria-label={t("story.back")}>
            <i className="ic-phosphor-caret-left" aria-hidden="true" />
          </Link>
          <Avatar
            picture={character?.picture}
            hue={character?.hue}
            name={characterName}
            size="sm"
            characterId={character?.id}
          />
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
          {persona === undefined ? <p className="hint">{t("story.composer.noPersona")}</p> : null}

          <UnreadableNotice kind="story" storyId={story.id} />

          <ol className="story-log" role="log" aria-label={t("story.log")}>
            {messages.map((message, index) => (
              <MessageItem
                key={message.id}
                message={message}
                authorName={message.author === USER ? personaName : characterName}
                authorPicture={message.author === USER ? persona?.picture : character?.picture}
                authorHue={message.author === USER ? persona?.hue : character?.hue}
                canRegenerate={canReply && message.id === lastReply?.id && message.id === last?.id}
                isBusy={isReplying}
                isPicked={message.id === pickedId}
                onPick={() => {
                  setPickedId((current) => (current === message.id ? undefined : message.id));
                }}
                getDrafting={
                  canReply && message.author === USER ? () => draftAfter(messages.slice(0, index)) : undefined
                }
                isNew={message.author === USER && !openedWith.has(message.id)}
                onEdit={(text) => edit(message, text)}
                onDelete={() => remove(message)}
                onRegenerate={() => regenerate(message)}
                refusal={refusalOf(message)}
              />
            ))}
            {reply ? (
              <li className="message message-character" data-new="" aria-hidden="true">
                <div className="message-author">
                  <Avatar picture={character?.picture} hue={character?.hue} name={characterName} size="sm" />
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
            aside={<ModelButton look="chip" {...model} isOpen={isModelOpen} onOpenChange={setIsModelOpen} />}
            isReplying={isReplying}
            disabledNote={disabledNote}
            onSend={(text, restore) => void send(text, restore)}
            onStop={session.stop}
            {...draftAfter(messages)}
            about={last && `${last.id} ${last.text}`}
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
