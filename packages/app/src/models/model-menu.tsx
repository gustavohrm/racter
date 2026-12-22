import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties, KeyboardEvent } from "react";

import type { ModelInfo } from "../ai/types";
import { t, useT } from "../i18n";
import { ErrorAlert } from "../ui/error-alert";
import { IconButton } from "../ui/icon-button";
import { Link } from "../ui/link";
import { countUses } from "./count-uses";
import type { UseCount } from "./count-uses";
import { FavoriteStar } from "./favorite-star";
import { FilterChip } from "./filter-chip";
import { formatContext, formatPrice } from "./format";
import { MakerMark } from "./maker-mark";
import { labelOf } from "./makers";
import { PriceLevel } from "./price-level";
import { indexModels, searchModels } from "./search-models";
import { QUESTIONS, rememberedBy, resultOf, TEST_RESULTS } from "./test-results";
import { useFavorites } from "./use-favorites";
import { useModelUses } from "./use-model-uses";
import { useModels } from "./use-models";

/** This many rows are quick to render and to move through; the search reaches the rest. */
const MAX_ROWS = 100;
/** The space between the menu, what opened it, and the edge of the window. */
const GAP = 8;
const WIDTH = 432;

type Filter = "favorites" | "tested" | "roleplay";

/** What a search calls the models its filter would hide. */
const OTHERS_LABELS = {
  favorites: "models.notFavorites",
  tested: "models.notTested",
  roleplay: "models.notRoleplay",
} as const satisfies Record<Filter, string>;

interface ModelMenuProps {
  /** What opened the menu, which it opens beside. */
  anchor: HTMLElement;
  value: string | undefined;
  /** What a choice waits for, said above the price, or `undefined` when it happens at once. */
  note?: string;
  onChoose: (modelId: string) => void;
  onClose: () => void;
}

/** Where the menu goes: beside its anchor, on the side with more room, and never past the window's edge. */
function placeBeside(anchor: HTMLElement): CSSProperties {
  const box = anchor.getBoundingClientRect();
  const width = Math.min(WIDTH, window.innerWidth - GAP * 2);
  const isLeft = box.left + width <= window.innerWidth - GAP;
  const left = isLeft ? box.left : Math.max(GAP, box.right - width);
  const above = box.top - GAP * 2;
  const below = window.innerHeight - box.bottom - GAP * 2;
  const isBelow = below >= above;
  return {
    "--menu-width": `${width}px`,
    "--menu-left": `${left}px`,
    "--menu-top": isBelow ? `${box.bottom + GAP}px` : "auto",
    "--menu-bottom": isBelow ? "auto" : `${window.innerHeight - box.top + GAP}px`,
    "--menu-room": `${Math.max(isBelow ? below : above, 240)}px`,
    "--menu-origin": `${isLeft ? "left" : "right"} ${isBelow ? "top" : "bottom"}`,
  } as CSSProperties;
}

/**
 * The provider's models beside the control that opened them. Pressing one chooses it.
 *
 * @remarks
 * It opens on the favorites, or on the models we tested while there are no favorites, and either filter is one press
 * from off. A search looks through every model, whatever the filter: what the filter would hide is
 * listed after what it keeps. The arrow keys move focus and choose nothing, because a key press must not move a
 * story to a model that bills differently.
 */
export function ModelMenu({ anchor, value, note, onChoose, onClose }: ModelMenuProps) {
  const t = useT();
  const id = useId();
  const [models, reload] = useModels();
  const [favorites, toggleFavorite] = useFavorites();
  const [uses] = useModelUses();
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<Filter | "none" | undefined>(undefined);
  /** The favorites when the filter was turned on: taking a mark off must not pull the row from under the pointer. */
  const [kept, setKept] = useState<readonly string[] | undefined>(undefined);
  const [at, setAt] = useState<string | undefined>(undefined);
  /** The row under the pointer, whose exact price the foot says. */
  const [over, setOver] = useState<string | undefined>(undefined);
  const [place, setPlace] = useState(() => placeBeside(anchor));
  const dialog = useRef<HTMLDialogElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);

  useLayoutEffect(() => {
    const element = dialog.current;
    if (typeof element?.showModal === "function") {
      element.showModal();
    } else {
      element?.setAttribute("open", "");
    }
    // A touch screen would answer with its keyboard over the list.
    if (typeof matchMedia !== "function" || !matchMedia("(pointer: coarse)").matches) {
      search.current?.focus();
    }
    return () => {
      anchor.focus();
    };
  }, [anchor]);

  useEffect(() => {
    function follow() {
      setPlace(placeBeside(anchor));
    }
    window.addEventListener("resize", follow);
    return () => {
      window.removeEventListener("resize", follow);
    };
  }, [anchor]);

  const all = models.status === "ready" ? models.value : undefined;
  const indexed = useMemo(() => indexModels(all ?? []), [all]);
  const favoriteIds = new Set(kept ?? favorites);
  const counts = {
    favorites: (all ?? []).filter((model) => favorites?.includes(model.id)).length,
    tested: (all ?? []).filter((model) => resultOf(model.id)).length,
    roleplay: (all ?? []).filter((model) => model.isForRoleplay).length,
  };
  const filter = picked ?? (counts.favorites > 0 ? "favorites" : counts.tested > 0 ? "tested" : "none");
  const isKept = (model: ModelInfo) =>
    filter === "favorites"
      ? favoriteIds.has(model.id)
      : filter === "tested"
        ? resultOf(model.id) !== undefined
        : filter === "roleplay"
          ? model.isForRoleplay === true
          : true;

  const isSearching = query.trim() !== "";
  const matches = searchModels(indexed, query);
  const played = useMemo(() => countUses(uses.status === "ready" ? uses.value : []), [uses]);
  // The model in use heads the list when the filter would leave it out, so opening the menu always shows it.
  const inUse = isSearching ? undefined : matches.find((model) => model.id === value && !isKept(model));
  // The tested ones keep the order to try them in, which is not the provider's.
  const first =
    filter === "tested"
      ? TEST_RESULTS.flatMap(({ modelId }) => matches.find((model) => model.id === modelId) ?? [])
      : matches.filter(isKept);
  const others = isSearching && filter !== "none" ? matches.filter((model) => !isKept(model)) : [];
  const shownFirst = first.slice(0, MAX_ROWS);
  const shownOthers = others.slice(0, MAX_ROWS - shownFirst.length);
  const shown = [...(inUse ? [inUse] : []), ...shownFirst, ...shownOthers];
  const hidden = first.length + others.length - shownFirst.length - shownOthers.length;
  const active = shown.find((model) => model.id === at) ?? shown.find((model) => model.id === value) ?? shown[0];
  const told = shown.find((model) => model.id === over) ?? active;

  function turn(next: Filter) {
    setPicked(filter === next ? "none" : next);
    setKept(next === "favorites" && filter !== next ? favorites : undefined);
  }

  function focusRow(step: number | "first" | "last") {
    const rows = [...(list.current?.querySelectorAll<HTMLElement>("[data-pick]") ?? [])];
    const current = rows.findIndex((row) => row === document.activeElement);
    const next = step === "first" ? 0 : step === "last" ? rows.length - 1 : current + step;
    if (next < 0) {
      search.current?.focus();
    } else {
      rows[Math.min(next, rows.length - 1)]?.focus();
    }
  }

  function onKeyDown(event: KeyboardEvent) {
    const isInSearch = event.target === search.current;
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      onClose();
    } else if (event.key === "ArrowDown") {
      event.preventDefault();
      focusRow(isInSearch ? "first" : 1);
    } else if (event.key === "ArrowUp" && !isInSearch) {
      event.preventDefault();
      focusRow(-1);
    } else if ((event.key === "Home" || event.key === "End") && !isInSearch) {
      event.preventDefault();
      focusRow(event.key === "Home" ? "first" : "last");
    } else if (event.key === "Enter" && isInSearch) {
      // Enter goes to the first match rather than choosing it, and never sends the form around the menu.
      event.preventDefault();
      focusRow("first");
    }
  }

  const row = (model: ModelInfo) => (
    <ModelRow
      key={model.id}
      model={model}
      isChosen={model.id === value}
      isActive={model === active}
      isTagged={model.isForRoleplay === true && filter !== "roleplay"}
      isFavorite={favorites?.includes(model.id) === true}
      onFocus={() => {
        setAt(model.id);
      }}
      onPoint={(isOver) => {
        setOver(isOver ? model.id : undefined);
      }}
      onChoose={() => {
        onChoose(model.id);
        onClose();
      }}
      onToggleFavorite={() => {
        // The list as it was stays under the pointer until the filter is turned again.
        setKept((current) => current ?? favorites);
        setPicked(filter);
        toggleFavorite(model.id);
      }}
    />
  );

  return (
    // oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- the keys move through what is in it.
    <dialog
      ref={dialog}
      className="model-menu"
      style={place}
      aria-label={t("models.title")}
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
      <div className="model-menu-box">
        <div className="model-menu-search">
          <i className="ic-phosphor-magnifying-glass" aria-hidden="true" />
          <input
            ref={search}
            type="search"
            aria-label={t("models.search")}
            placeholder={t("models.search")}
            autoComplete="off"
            spellCheck={false}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setAt(undefined);
            }}
          />
          <IconButton
            icon="ic-phosphor-x"
            className="model-menu-close"
            label={t("models.close")}
            tip=""
            onClick={onClose}
          />
        </div>
        {models.status === "loading" || favorites === undefined ? (
          <output className="model-menu-state">{t("models.loading")}</output>
        ) : null}
        {models.status === "failed" ? (
          <div className="model-menu-state">
            <ErrorAlert message={models.message} onRetry={reload} />
          </div>
        ) : null}
        {all && favorites ? (
          <>
            <div className="model-menu-bar">
              <FilterChip
                icon="ic-phosphor-star"
                label={t("models.favorites")}
                count={counts.favorites}
                isOn={filter === "favorites"}
                onClick={() => {
                  turn("favorites");
                }}
              />
              {counts.tested > 0 ? (
                <FilterChip
                  icon="ic-phosphor-check-circle"
                  label={t("models.tested")}
                  count={counts.tested}
                  isOn={filter === "tested"}
                  onClick={() => {
                    turn("tested");
                  }}
                />
              ) : null}
              {counts.roleplay > 0 ? (
                <FilterChip
                  icon="ic-phosphor-mask-happy"
                  label={t("models.roleplay")}
                  count={counts.roleplay}
                  isOn={filter === "roleplay"}
                  onClick={() => {
                    turn("roleplay");
                  }}
                />
              ) : null}
            </div>
            <div className="model-menu-list" ref={list}>
              {inUse ? (
                <section aria-labelledby={`${id}-in-use`}>
                  <h3 id={`${id}-in-use`} className="side-caption">
                    {t("models.inUse")}
                  </h3>
                  <ul>{row(inUse)}</ul>
                </section>
              ) : null}
              {filter === "tested"
                ? [true, false].map((isStart) => {
                    const group = shownFirst.filter((model) => resultOf(model.id)?.isStart === isStart);
                    const heading = `${id}-${isStart ? "start" : "also"}`;
                    return group.length > 0 ? (
                      <section key={heading} aria-labelledby={heading}>
                        <h3 id={heading} className="side-caption">
                          {t(isStart ? "models.start" : "models.alsoTested")}
                        </h3>
                        <ul>{group.map(row)}</ul>
                      </section>
                    ) : null;
                  })
                : null}
              {filter !== "tested" && shownFirst.length > 0 ? (
                <ul aria-label={t("models.list")}>{shownFirst.map(row)}</ul>
              ) : null}
              {shownOthers.length > 0 ? (
                <section aria-labelledby={`${id}-others`}>
                  <h3 id={`${id}-others`} className="side-caption">
                    {filter === "none" ? null : t(OTHERS_LABELS[filter])}
                  </h3>
                  <ul>{shownOthers.map(row)}</ul>
                </section>
              ) : null}
              {shownFirst.length + shownOthers.length === 0 ? (
                <p className="model-menu-state">{isSearching ? t("models.noMatch") : t("models.noFavorites")}</p>
              ) : null}
              {hidden > 0 ? <p className="model-menu-state">{t("models.more", { count: hidden })}</p> : null}
              {!isSearching && filter !== "none" ? (
                <button
                  type="button"
                  className="model-menu-all"
                  onClick={() => {
                    turn(filter);
                    search.current?.focus();
                  }}
                >
                  {t("models.showAll", { count: all.length })}
                </button>
              ) : null}
            </div>
            <output className="visually-hidden">{t("models.count", { count: first.length + others.length })}</output>
            {note || told ? (
              <div className="model-menu-foot">
                {note ? <strong>{note}</strong> : null}
                {/* Each row says this itself to a screen reader. */}
                {told ? (
                  <div className="model-menu-told" aria-hidden="true">
                    <p>
                      <b>{labelOf(told).name}</b>
                      <span>{repliesOf(told) ?? formatContext(told.contextLength)}</span>
                    </p>
                    <p>{exactPrice(told)}</p>
                  </div>
                ) : null}
                <p>
                  <span aria-hidden="true">{told ? playedWith(played.get(told.id)) : null}</span>
                  {/* A new tab, because leaving would stop a reply or lose what a form holds. */}
                  <Link to="/models" target="_blank" rel="noopener" aria-label={t("models.compareTab")}>
                    {t("models.compare")}
                    <i className="ic-phosphor-arrow-square-out" aria-hidden="true" />
                  </Link>
                </p>
              </div>
            ) : null}
          </>
        ) : null}
      </div>
    </dialog>
  );
}

/** The prices as the provider lists them, in a sentence. */
function exactPrice({ pricing }: ModelInfo): string {
  if (pricing.input === null && pricing.output === null) {
    return t("models.priceVaries");
  }
  return t("models.price", { input: formatPrice(pricing.input), output: formatPrice(pricing.output) });
}

/** What a dollar buys of a model we tested. */
function repliesOf(model: ModelInfo): string | undefined {
  const result = resultOf(model.id);
  return result && t("models.replies", { count: result.repliesPerDollar });
}

function playedWith(count: UseCount | undefined): string {
  return count && count.replies > 0
    ? t("models.you", { replies: count.replies, refused: count.refused })
    : t("models.notPlayed");
}

function ModelRow({
  model,
  isChosen,
  isActive,
  isTagged,
  isFavorite,
  onFocus,
  onPoint,
  onChoose,
  onToggleFavorite,
}: {
  model: ModelInfo;
  isChosen: boolean;
  /** Whether Tab stops at this row. The arrow keys reach the others, so a long list is one stop and not two hundred. */
  isActive: boolean;
  /** Whether the row says the model is one for roleplay, which the filter for them says already. */
  isTagged: boolean;
  isFavorite: boolean;
  onFocus: () => void;
  /** Says whether the pointer is over the row. */
  onPoint: (isOver: boolean) => void;
  onChoose: () => void;
  onToggleFavorite: () => void;
}) {
  const t = useT();
  const label = labelOf(model);
  const result = resultOf(model.id);
  const replies = repliesOf(model);
  const tabIndex = isActive ? 0 : -1;

  return (
    // oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- it only hears of focus in its buttons.
    <li
      className="model-row"
      data-chosen={isChosen ? "" : undefined}
      onFocus={onFocus}
      onPointerEnter={() => {
        onPoint(true);
      }}
      onPointerLeave={() => {
        onPoint(false);
      }}
    >
      <button
        type="button"
        className="model-pick"
        data-pick=""
        tabIndex={tabIndex}
        aria-current={isChosen ? "true" : undefined}
        title={model.id}
        onClick={onChoose}
      >
        <MakerMark label={label} />
        <span className="model-text">
          <span className="model-name">{label.name}</span>
          <span className="model-detail">
            {result ? (
              <span>{t("models.remembered", { count: rememberedBy(result), total: QUESTIONS })}</span>
            ) : (
              <span>{label.maker}</span>
            )}
            {model.isModerated ? <span>{t("models.filtered")}</span> : null}
            {isTagged ? (
              <span className="model-tag">
                <i className="ic-phosphor-mask-happy" aria-hidden="true" />
                <span>{t("models.roleplay")}</span>
              </span>
            ) : null}
          </span>
        </span>
        <PriceLevel pricing={model.pricing} />
        <span className="visually-hidden">
          {exactPrice(model)} {replies}
        </span>
      </button>
      <FavoriteStar name={label.name} isOn={isFavorite} tabIndex={tabIndex} onClick={onToggleFavorite} />
    </li>
  );
}
