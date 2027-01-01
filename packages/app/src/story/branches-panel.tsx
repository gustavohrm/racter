import { useEffect, useRef, useState } from "react";
import type { KeyboardEvent, ReactNode } from "react";

import { useT } from "../i18n";
import { useServices } from "../services";
import { TITLE_MAX, type Branch, type BranchRef, type Message } from "../stories/schema";
import { excerpt } from "../ui/excerpt";
import { formatSince } from "../ui/format-since";
import { Link } from "../ui/link";
import { Menu } from "../ui/menu";
import { buildBranchTree, nameBranch, pathOf, type BranchNode } from "./branch-tree";

const SPLIT_MAX = 80;
const JUST_NOW_MS = 60_000;

export interface BranchesPanelProps {
  /** The branch being played. */
  branch: BranchRef;
  branches: readonly Branch[];
  /** Every message of the story, whichever branches hold it. */
  messages: readonly Message[];
  isBusy: boolean;
  /** Called as another is opened, before the screen changes. */
  onOpen: (branch: Branch) => void;
  /** Called when the one being played is pressed, which is open already. */
  onStay: () => void;
  onRename: (branch: Branch, name: string) => Promise<boolean>;
  onCompare: (branch: Branch) => void;
  onDelete: (branch: Branch, label: string, hasOthersUnder: boolean) => void;
}

/** The courses the story has taken, each under the one it split off from. */
export function BranchesPanel({
  branch: open,
  branches,
  messages,
  isBusy,
  onOpen,
  onStay,
  onRename,
  onCompare,
  onDelete,
}: BranchesPanelProps) {
  const t = useT();
  const { now } = useServices();
  const [renamingId, setRenamingId] = useState<string | undefined>(undefined);

  function row({ branch, children }: BranchNode): ReactNode {
    const label = nameBranch(branch, messages);
    const isOpen = branch.id === open.branchId;
    const splitAt = messages.find(({ id }) => id === branch.splitId);
    return (
      <li key={branch.id}>
        {branch.id === renamingId ? (
          <RenameForm
            label={label}
            name={branch.name}
            onSave={(name) => onRename(branch, name)}
            onClose={() => {
              setRenamingId(undefined);
            }}
          />
        ) : (
          <div className="branch" data-open={isOpen ? "" : undefined}>
            <Link
              to={pathOf({ storyId: branch.storyId, branchId: branch.id })}
              className="branch-link"
              aria-current={isOpen ? "page" : undefined}
              onClick={(event) => {
                if (isOpen) {
                  event.preventDefault();
                  onStay();
                } else {
                  onOpen(branch);
                }
              }}
            >
              <span className="branch-name">{label}</span>
              {splitAt?.text ? (
                <span className="branch-split">
                  {t("story.branches.splitAfter", { text: excerpt(splitAt.text, SPLIT_MAX) })}
                </span>
              ) : null}
              <span className="branch-played">
                {isOpen
                  ? t("story.branches.open")
                  : now() - branch.playedAt < JUST_NOW_MS
                    ? t("story.branches.playedNow")
                    : t("story.branches.played", { since: formatSince(branch.playedAt, now()) })}
              </span>
            </Link>
            <Menu
              label={t("story.branches.more", { name: label })}
              items={[
                {
                  label: t("story.branches.rename"),
                  icon: <i className="ic-phosphor-pencil-simple" aria-hidden="true" />,
                  onSelect: () => {
                    setRenamingId(branch.id);
                  },
                },
                ...(isOpen
                  ? []
                  : [
                      {
                        label: t("story.branches.compare"),
                        icon: <i className="ic-phosphor-columns" aria-hidden="true" />,
                        onSelect: () => {
                          onCompare(branch);
                        },
                      },
                    ]),
                // A reply on its way holds the story, and deleting would wait for it without a word.
                ...(isBusy
                  ? []
                  : [
                      {
                        label: t("common.delete"),
                        icon: <i className="ic-phosphor-trash" aria-hidden="true" />,
                        isDestructive: true,
                        onSelect: () => {
                          onDelete(branch, label, children.length > 0);
                        },
                      },
                    ]),
              ]}
            />
          </div>
        )}
        {children.length > 0 ? <ul>{children.map(row)}</ul> : null}
      </li>
    );
  }

  return (
    <div className="details-panel">
      <ul className="branches">{buildBranchTree(branches).map(row)}</ul>
      <p className="hint">{t("story.branches.hint")}</p>
    </div>
  );
}

function RenameForm({
  label,
  name,
  onSave,
  onClose,
}: {
  /** What it is called now, which is a name nobody chose while `name` is empty. */
  label: string;
  name: string;
  onSave: (name: string) => Promise<boolean>;
  onClose: () => void;
}) {
  const t = useT();
  const [draft, setDraft] = useState(name || label);
  const [isSaving, setIsSaving] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    input.current?.focus();
    input.current?.select();
  }, []);

  async function save() {
    setIsSaving(true);
    try {
      // A name nobody chose goes on following the story until somebody does.
      const isUnchanged = draft.trim() === (name || label);
      if (isUnchanged || (await onSave(draft.trim()))) {
        onClose();
      }
    } finally {
      setIsSaving(false);
    }
  }

  function cancelOnEscape(event: KeyboardEvent) {
    if (event.key === "Escape") {
      event.stopPropagation();
      onClose();
    }
  }

  return (
    <form
      className="branch-rename"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <input
        ref={input}
        className="ipt"
        aria-label={t("story.branches.name")}
        autoComplete="off"
        maxLength={TITLE_MAX}
        value={draft}
        disabled={isSaving}
        onKeyDown={cancelOnEscape}
        onChange={(event) => {
          setDraft(event.target.value);
        }}
      />
      <div className="cluster tight">
        <button type="submit" className="btn primary sm" disabled={isSaving}>
          {t("story.branches.save")}
        </button>
        <button type="button" className="btn ghost sm" disabled={isSaving} onClick={onClose}>
          {t("common.cancel")}
        </button>
      </div>
    </form>
  );
}
