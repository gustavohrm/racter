import { useEffect, useState } from "react";

import { i18n, useT } from "../i18n";
import { useServices } from "../services";
import type { Person } from "../stories/people";
import type { BranchRef, Message, Relationship } from "../stories/schema";
import { formatSince } from "../ui/format-since";
import { IconButton } from "../ui/icon-button";
import { Modal } from "../ui/modal";
import { Step } from "../ui/step";
import { MessageMarkdown } from "./message-markdown";

export interface VersionStepsProps {
  branch: BranchRef;
  /** The version on show. */
  message: Message;
  /** Every version of the reply, oldest first. */
  versions: readonly Message[];
  /** Who wrote the one on show. */
  name: string;
  /** Changes when memory does, so what the reply changed is read again. */
  memoryKey: string;
  isBusy: boolean;
  onShow: (messageId: string) => void;
  onOpenAll: () => void;
}

const LEVELS = ["trust", "affection", "tension"] as const;

/** The arrows between the versions of a reply, and what the one on show changed in how its speaker feels. */
export function VersionSteps({
  branch,
  message,
  versions,
  name,
  memoryKey,
  isBusy,
  onShow,
  onOpenAll,
}: VersionStepsProps) {
  const t = useT();
  const { engine } = useServices();
  const [felt, setFelt] = useState<{ id: string; change: Relationship | undefined } | undefined>(undefined);
  const at = versions.findIndex(({ id }) => id === message.id);
  const count = versions.length;

  useEffect(() => {
    const own = new AbortController();
    void (async () => {
      let change: Relationship | undefined;
      try {
        change = await engine.readFeelingsChange(branch, message.id, own.signal);
      } catch {
        // The line is left out: what the reply changed is in the details too.
      }
      if (!own.signal.aborted) {
        setFelt({ id: message.id, change });
      }
    })();
    return () => {
      own.abort();
    };
  }, [engine, branch, message.id, memoryKey]);

  const change = felt?.id === message.id ? felt.change : undefined;
  const changes = LEVELS.flatMap((level) =>
    change?.[level] ? [t(`story.versions.${level}${change[level] > 0 ? "Up" : "Down"}`)] : [],
  );

  return (
    <div className="version-steps">
      <div className="draft-steps">
        <Step
          icon="ic-phosphor-caret-left"
          label={t("story.versions.previous")}
          isOff={isBusy || at <= 0}
          onClick={() => {
            onShow(versions[at - 1]!.id);
          }}
        />
        <button type="button" aria-label={t("story.versions.all", { count })} onClick={onOpenAll}>
          {t("story.versions.position", { at: at + 1, count })}
        </button>
        <Step
          icon="ic-phosphor-caret-right"
          label={t("story.versions.next")}
          isOff={isBusy || at === count - 1}
          onClick={() => {
            onShow(versions[at + 1]!.id);
          }}
        />
      </div>
      {changes.length > 0 ? <p>{t("story.versions.feelings", { name, changes: i18n.formatList(changes) })}</p> : null}
    </div>
  );
}

export interface VersionsDialogProps {
  versions: readonly Message[];
  /** The one on show. */
  shownId: string;
  personOf: (id: string) => Person;
  isBusy: boolean;
  /** Puts one on show, left out once the player wrote on. */
  onShow?: (messageId: string) => void;
  /** Goes on from one in a branch of its own, left out while it can be put on show. */
  onContinue?: (messageId: string) => void;
  onDelete: (version: Message, at: number) => void;
  onClose: () => void;
}

/** Every version of a reply in full, to compare, put on show, or delete. */
export function VersionsDialog({
  versions,
  shownId,
  personOf,
  isBusy,
  onShow,
  onContinue,
  onDelete,
  onClose,
}: VersionsDialogProps) {
  const t = useT();
  const { now } = useServices();
  return (
    <Modal title={t("story.versions.title")} closeLabel={t("story.versions.close")} onClose={onClose}>
      <ol className="version-list">
        {versions.map((version, index) => {
          const at = index + 1;
          const isShown = version.id === shownId;
          return (
            <li key={version.id}>
              <div className="version-head">
                <h3>{t("story.versions.heading", { at })}</h3>
                <p>
                  {personOf(version.author).name} · {formatSince(version.createdAt, now())}
                </p>
                {isShown ? <span className="version-shown">{t("story.versions.onShow")}</span> : null}
              </div>
              <div className="version-text">
                {version.text ? <MessageMarkdown text={version.text} /> : t("story.message.empty")}
              </div>
              {isShown ? null : (
                <div className="version-actions">
                  {onShow ? (
                    <button
                      type="button"
                      className="btn sm"
                      aria-label={t("story.versions.showLabel", { at })}
                      disabled={isBusy}
                      onClick={() => {
                        onShow(version.id);
                      }}
                    >
                      {t("story.versions.show")}
                    </button>
                  ) : null}
                  {onContinue ? (
                    <button
                      type="button"
                      className="btn sm"
                      aria-label={t("story.versions.continueLabel", { at })}
                      disabled={isBusy}
                      onClick={() => {
                        onContinue(version.id);
                      }}
                    >
                      <i className="ic-phosphor-git-branch" aria-hidden="true" />
                      {t("story.versions.continue")}
                    </button>
                  ) : null}
                  <IconButton
                    icon="ic-phosphor-trash"
                    label={t("story.versions.delete", { at })}
                    tip=""
                    disabled={isBusy}
                    onClick={() => {
                      onDelete(version, at);
                    }}
                  />
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </Modal>
  );
}
