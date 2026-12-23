/*
 * A combobox over a list of its own: focus stays in the box, whose keys drive the options, so an option takes no
 * focus and no keys, and the native select and datalist, which can hold no pictures or groups, do not fit.
 */
/* oxlint-disable jsx-a11y/prefer-tag-over-role, jsx-a11y/interactive-supports-focus, jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions */
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { KeyboardEvent } from "react";

import { useT } from "../i18n";
import { nameCast } from "../stories/story-labels";
import { Avatar } from "../ui/avatar";
import { useGo } from "../ui/go";
import { chooseTheme } from "./theme";
import type { Library } from "./use-library";

interface Command {
  id: string;
  group: "stories" | "characters" | "actions";
  label: string;
  /** What else it answers to, and what tells it apart from another with the same label. */
  detail?: string;
  icon?: string;
  picture?: { name: string; src: string | undefined; hue: number | undefined };
  run: () => void;
}

/** How many matches of one group show, so a long library does not push the others out of sight. */
const GROUP_MAX = 6;
const GROUPS = ["stories", "characters", "actions"] as const;

function matches(command: Command, words: readonly string[]): boolean {
  const text = `${command.label} ${command.detail ?? ""}`.toLowerCase();
  return words.every((word) => text.includes(word));
}

/**
 * Type a few letters to open a story, a character, or a screen, or to change the theme.
 *
 * @remarks Focus stays in the box, and the arrow keys move a mark through the list, which the box names with
 * `aria-activedescendant`. It opens without an entrance, because it is opened many times a day.
 */
export function CommandPalette({ library, onClose }: { library: Library | undefined; onClose: () => void }) {
  const t = useT();
  const go = useGo();
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState("");
  const [at, setAt] = useState(0);

  useLayoutEffect(() => {
    const element = dialog.current;
    const opener = document.activeElement;
    if (typeof element?.showModal === "function") {
      element.showModal();
    } else {
      element?.setAttribute("open", "");
    }
    return () => {
      if (opener instanceof HTMLElement) {
        opener.focus();
      }
    };
  }, []);

  const commands = useMemo<Command[]>(() => {
    const byId = new Map(library?.characters.map((character) => [character.id, character]));
    const open = (path: string) => () => {
      go(path);
    };
    return [
      ...(library?.stories ?? []).map((story): Command => {
        const character = byId.get(story.cast[0]!.characterId);
        const name = nameCast(story, library?.characters ?? []);
        return {
          id: `story-${story.id}`,
          group: "stories",
          label: story.title || name,
          detail: story.title ? name : undefined,
          picture: { name, src: character?.picture, hue: character?.hue },
          run: open(`/stories/${story.id}`),
        };
      }),
      ...(library?.characters ?? []).map((character): Command => ({
        id: `character-${character.id}`,
        group: "characters",
        label: character.name,
        picture: { name: character.name, src: character.picture, hue: character.hue },
        run: open(`/characters/${character.id}`),
      })),
      { id: "new-story", icon: "ic-phosphor-plus", label: t("home.new"), run: open("/stories/new") },
      { id: "new-character", icon: "ic-phosphor-user-plus", label: t("characters.new"), run: open("/characters/new") },
      { id: "home", icon: "ic-phosphor-books", label: t("frame.nav.home"), run: open("/") },
      { id: "characters", icon: "ic-phosphor-users", label: t("frame.nav.characters"), run: open("/characters") },
      { id: "personas", icon: "ic-phosphor-user-circle", label: t("frame.nav.personas"), run: open("/personas") },
      { id: "models", icon: "ic-phosphor-cpu", label: t("frame.nav.models"), run: open("/models") },
      { id: "settings", icon: "ic-phosphor-gear", label: t("frame.nav.settings"), run: open("/settings") },
      { id: "light", icon: "ic-phosphor-sun", label: t("frame.palette.light"), run: () => chooseTheme("light") },
      { id: "dark", icon: "ic-phosphor-moon", label: t("frame.palette.dark"), run: () => chooseTheme("dark") },
    ].map((command) => ({ group: "actions" as const, ...command }));
  }, [go, library, t]);

  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const groups = GROUPS.map((group) => ({
    group,
    items: commands
      .filter((command) => command.group === group && matches(command, words))
      .slice(0, GROUP_MAX + (group === "actions" ? 3 : 0)),
  })).filter(({ items }) => items.length > 0);
  const shown = groups.flatMap(({ items }) => items);
  const marked = shown[Math.min(at, shown.length - 1)];

  useEffect(() => {
    const row = list.current?.querySelector('[aria-selected="true"]');
    if (typeof row?.scrollIntoView === "function") {
      row.scrollIntoView({ block: "nearest" });
    }
  }, [marked]);

  function pick(command: Command | undefined) {
    if (command) {
      onClose();
      command.run();
    }
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      setAt((current) => (Math.min(current, shown.length - 1) + step + shown.length) % Math.max(shown.length, 1));
    } else if (event.key === "Enter" && !event.nativeEvent.isComposing) {
      event.preventDefault();
      pick(marked);
    } else if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      onClose();
    }
  }

  return (
    <dialog
      ref={dialog}
      className="palette"
      aria-label={t("frame.palette.title")}
      onKeyDown={onKeyDown}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        // A click on the dialog itself, and not on what is in it, is a click on the page behind.
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="palette-box">
        <div className="palette-search">
          <i className="ic-phosphor-magnifying-glass" aria-hidden="true" />
          <input
            role="combobox"
            aria-expanded="true"
            aria-controls={`${id}-list`}
            aria-activedescendant={marked ? `${id}-${marked.id}` : undefined}
            aria-label={t("frame.palette.label")}
            placeholder={t("frame.palette.placeholder")}
            // oxlint-disable-next-line jsx-a11y/no-autofocus -- the box is what the user asked for.
            autoFocus
            autoComplete="off"
            spellCheck={false}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setAt(0);
            }}
          />
        </div>
        <div id={`${id}-list`} ref={list} role="listbox" aria-label={t("frame.palette.title")} className="palette-list">
          {groups.map(({ group, items }) => (
            <div key={group} role="group" aria-label={t(`frame.palette.groups.${group}`)}>
              <p className="side-caption" aria-hidden="true">
                {t(`frame.palette.groups.${group}`)}
              </p>
              {items.map((command) => (
                <div
                  key={command.id}
                  id={`${id}-${command.id}`}
                  role="option"
                  aria-selected={command === marked}
                  className="palette-row"
                  onPointerMove={() => {
                    setAt(shown.indexOf(command));
                  }}
                  onClick={() => {
                    pick(command);
                  }}
                >
                  {command.picture ? (
                    <Avatar
                      picture={command.picture.src}
                      hue={command.picture.hue}
                      name={command.picture.name}
                      size="xs"
                    />
                  ) : (
                    <i className={command.icon} aria-hidden="true" />
                  )}
                  <span className="side-label">{command.label}</span>
                  {command.detail ? <span className="palette-detail">{command.detail}</span> : null}
                </div>
              ))}
            </div>
          ))}
          {shown.length === 0 ? <p className="palette-none">{t("frame.palette.none")}</p> : null}
        </div>
      </div>
    </dialog>
  );
}
