import { useDeferredValue, useMemo, useState } from "react";
import { useLocation, useNavigationType, useSearchParams } from "react-router";

import type { ModelInfo } from "../ai/types";
import { useT } from "../i18n";
import { ErrorAlert } from "../ui/error-alert";
import { Link } from "../ui/link";
import { Loading } from "../ui/loading";
import { UnreadableNotice } from "../unreadable/unreadable-notice";
import { countUses } from "./count-uses";
import type { UseCount } from "./count-uses";
import { FavoriteStar } from "./favorite-star";
import { FilterChip } from "./filter-chip";
import { formatDay } from "./format";
import { MakerMark } from "./maker-mark";
import { labelOf } from "./makers";
import { PriceLevel } from "./price-level";
import { RememberedBar } from "./remembered-bar";
import { indexModels, searchModels } from "./search-models";
import { LAST_TESTED, QUESTIONS, rememberedBy, resultOf, TEST_RESULTS } from "./test-results";
import { useFavorites } from "./use-favorites";
import { useModelUses } from "./use-model-uses";
import { useModels } from "./use-models";

const FILTERS = ["favorites", "roleplay", "open"] as const;
type Filter = (typeof FILTERS)[number];
const FILTER_LOOKS = {
  favorites: { icon: "ic-phosphor-star", label: "models.favorites" },
  roleplay: { icon: "ic-phosphor-mask-happy", label: "models.roleplay" },
  open: { icon: "ic-phosphor-funnel", label: "models.page.notFiltered" },
} as const satisfies Record<Filter, { icon: string; label: string }>;

/**
 * Every model: the ones to start with, the others we tested, and the rest, with what is known about each.
 *
 * @remarks The search and the filters are in the address, so going back from a model's page finds the list as it
 * was. The search gets there when the box is left, because a browser limits how often an address may change.
 */
export function ModelsPage() {
  const t = useT();
  const [models, reload] = useModels();
  const [uses, reloadUses] = useModelUses();
  const [favorites, toggleFavorite] = useFavorites();
  const { key } = useLocation();
  const kind = useNavigationType();
  const [params, setParams] = useSearchParams();
  const asked = params.get("q") ?? "";
  const [query, setQuery] = useState(asked);
  const [seen, setSeen] = useState(key);
  const [kept, setKept] = useState<readonly string[] | undefined>(undefined);
  const searched = useDeferredValue(query);
  const on = FILTERS.filter((filter) => params.getAll("only").includes(filter));

  // Pressing Models again asks for the whole list, which only the address knows.
  if (seen !== key) {
    setSeen(key);
    if (kind !== "REPLACE") {
      setQuery(asked);
    }
  }

  const all = models.status === "ready" ? models.value : undefined;
  const indexed = useMemo(() => indexModels(all ?? []), [all]);
  const matches = useMemo(() => searchModels(indexed, searched), [indexed, searched]);
  const counts = useMemo(() => countUses(uses.status === "ready" ? uses.value : []), [uses]);
  const hasPlayed = counts.size > 0;
  const isReady = all !== undefined && favorites !== undefined && uses.status !== "loading";

  function write(next: { query: string; on: readonly Filter[] }) {
    const params = new URLSearchParams(next.on.map((filter) => ["only", filter]));
    if (next.query.trim()) {
      params.set("q", next.query);
    }
    setParams(params, { replace: true });
  }

  const byId = new Map(matches.map((model) => [model.id, model]));
  const tested = TEST_RESULTS.flatMap((result) => {
    const model = byId.get(result.modelId);
    return model ? [{ model, isStart: result.isStart }] : [];
  });
  const start = tested.filter(({ isStart }) => isStart).map(({ model }) => model);
  const also = tested.filter(({ isStart }) => !isStart).map(({ model }) => model);
  const untested = matches.filter((model) => !resultOf(model.id));
  // The favorites when the filter was turned on: taking a mark off must not pull the row from under the pointer.
  const favoriteIds = new Set(on.includes("favorites") ? (kept ?? favorites) : favorites);
  const fits: Record<Filter, (model: ModelInfo) => boolean> = {
    favorites: (model) => favoriteIds.has(model.id),
    roleplay: (model) => model.isForRoleplay === true,
    open: (model) => model.isModerated === false,
  };
  const rest = untested.filter((model) => on.every((filter) => fits[filter](model)));
  const chips = FILTERS.map((filter) => ({ filter, count: untested.filter(fits[filter]).length })).filter(
    ({ filter, count }) => count > 0 || on.includes(filter),
  );

  function turn(filter: Filter) {
    const isOn = on.includes(filter);
    if (filter === "favorites") {
      setKept(isOn ? undefined : favorites);
    }
    write({ query, on: isOn ? on.filter((other) => other !== filter) : [...on, filter] });
  }

  const rows = (list: readonly ModelInfo[]) => (
    <ul className="sheet">
      {list.map((model) => (
        <ModelLine
          key={model.id}
          model={model}
          count={hasPlayed ? (counts.get(model.id) ?? "none") : undefined}
          isFavorite={favorites?.includes(model.id) === true}
          onToggleFavorite={() => {
            setKept((current) => current ?? favorites);
            toggleFavorite(model.id);
          }}
        />
      ))}
    </ul>
  );

  return (
    <div className="page models-page">
      <title>{`${t("pages.models.title")} · ${t("brand.name")}`}</title>
      <div className="page-head">
        <h1 className="page-title">{t("pages.models.title")}</h1>
        {all ? (
          <label className="models-search">
            <i className="ic-phosphor-magnifying-glass" aria-hidden="true" />
            <input
              type="search"
              aria-label={t("models.search")}
              placeholder={t("models.page.search", { count: all.length })}
              autoComplete="off"
              spellCheck={false}
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
              }}
              onBlur={() => {
                if (query !== asked) {
                  write({ query, on });
                }
              }}
            />
          </label>
        ) : null}
      </div>
      <p className="models-intro">{t("models.page.intro", { date: formatDay(LAST_TESTED) })}</p>

      {models.status === "failed" ? <ErrorAlert message={models.message} onRetry={reload} /> : null}
      {uses.status === "failed" ? <ErrorAlert message={uses.message} onRetry={reloadUses} /> : null}
      <UnreadableNotice kind="uses" />
      {models.status !== "failed" && !isReady ? <Loading label={t("models.loading")} /> : null}
      {isReady ? (
        <>
          <output className="visually-hidden">
            {searched.trim() ? t("models.count", { count: start.length + also.length + rest.length }) : ""}
          </output>
          {start.length > 0 ? (
            <section className="models-group" data-played={hasPlayed ? "" : undefined} aria-labelledby="models-start">
              <GroupHead id="models-start" title={t("models.start")} columns={columnsOf(start, hasPlayed)} />
              {rows(start)}
            </section>
          ) : null}
          {also.length > 0 ? (
            <section className="models-group" data-played={hasPlayed ? "" : undefined} aria-labelledby="models-also">
              <GroupHead
                id="models-also"
                title={t("models.alsoTested")}
                columns={start.length > 0 ? undefined : columnsOf(also, hasPlayed)}
              />
              {rows(also)}
            </section>
          ) : null}
          {untested.length > 0 ? (
            <section className="models-group" data-played={hasPlayed ? "" : undefined} aria-labelledby="models-rest">
              <GroupHead
                id="models-rest"
                title={t("models.page.rest")}
                count={rest.length}
                columns={columnsOf(untested, hasPlayed)}
              />
              {chips.length > 0 ? (
                <div className="models-chips">
                  {chips.map(({ filter, count }) => (
                    <FilterChip
                      key={filter}
                      icon={FILTER_LOOKS[filter].icon}
                      label={t(FILTER_LOOKS[filter].label)}
                      count={count}
                      isOn={on.includes(filter)}
                      onClick={() => {
                        turn(filter);
                      }}
                    />
                  ))}
                </div>
              ) : null}
              {rest.length > 0 ? rows(rest) : <p className="models-none">{t("models.page.noneLeft")}</p>}
            </section>
          ) : null}
          {matches.length === 0 ? <p className="models-none">{t("models.noMatch")}</p> : null}
        </>
      ) : null}
    </div>
  );
}

type Column = "remembered" | "replies" | "price" | "filtered" | "you";

/** What the columns over a group say: a price for a group with no tested model in it. */
function columnsOf(list: readonly ModelInfo[], hasPlayed: boolean): Column[] {
  const isTested = list.some((model) => resultOf(model.id));
  return ["remembered", isTested ? "replies" : "price", "filtered", ...(hasPlayed ? (["you"] as const) : [])];
}

function GroupHead({
  id,
  title,
  count,
  columns,
}: {
  id: string;
  title: string;
  count?: number;
  /** Left out for a group right under another one, whose columns are still in sight. */
  columns?: readonly Column[];
}) {
  const t = useT();
  return (
    <div className="models-head">
      <h2 id={id} className="section-title">
        {title}
        {count === undefined ? null : (
          <span className="page-count" aria-hidden="true">
            {count}
          </span>
        )}
      </h2>
      {/* Each row says in words what its columns show. */}
      {columns?.map((column) => (
        <span key={column} className="models-column" data-column={column} aria-hidden="true">
          {t(`models.page.columns.${column}`)}
        </span>
      ))}
    </div>
  );
}

/** One model: a link to its page, the figures under the group's columns, and its star. */
function ModelLine({
  model,
  count,
  isFavorite,
  onToggleFavorite,
}: {
  model: ModelInfo;
  /** What it did for this player: `none` for nothing, and `undefined` while no model has done anything. */
  count: UseCount | "none" | undefined;
  isFavorite: boolean;
  onToggleFavorite: () => void;
}) {
  const t = useT();
  const label = labelOf(model);
  const result = resultOf(model.id);
  const remembered = result && rememberedBy(result);
  const isEarlier = result !== undefined && model.version !== undefined && model.version !== result.version;
  const isPlayed = count !== undefined && count !== "none" && count.replies > 0;
  const filtered =
    model.isModerated === undefined
      ? "models.page.filterUnknown"
      : model.isModerated
        ? "models.page.isFiltered"
        : "models.page.isNotFiltered";

  return (
    <li className="models-row">
      <div className="models-main">
        <MakerMark label={label} />
        <div className="models-text">
          <div className="models-title">
            <Link to={`/models/${model.id}`} state={{ isFromList: true }} className="models-name">
              {label.name}
            </Link>
            {model.isForRoleplay ? (
              <span className="model-tag">
                <i className="ic-phosphor-mask-happy" aria-hidden="true" />
                <span>{t("models.roleplay")}</span>
              </span>
            ) : null}
          </div>
          <p className="models-about">{result ? t(`models.verdicts.${result.verdict}`) : label.maker}</p>
        </div>
      </div>
      <div className="models-cells" aria-hidden="true">
        {remembered === undefined ? (
          <span className="quiet">{t("models.notTested")}</span>
        ) : (
          <span className="models-remembered">
            <b>{t("models.page.score", { count: remembered, total: QUESTIONS })}</b>
            <RememberedBar count={remembered} />
            {isEarlier ? <small>{t("models.page.earlier")}</small> : null}
          </span>
        )}
        <span className="models-cost">
          {result ? <b>{result.repliesPerDollar}</b> : <PriceLevel pricing={model.pricing} />}
        </span>
        <span className="models-filter">{t(filtered)}</span>
        {count === undefined ? null : isPlayed ? (
          <span className="models-you">
            <b>{t("models.page.replies", { count: count.replies })}</b>
            {count.refused > 0 ? <small>{t("models.page.refused", { count: count.refused })}</small> : null}
          </span>
        ) : (
          <span className="quiet">{t("models.page.notPlayed")}</span>
        )}
      </div>
      {/* The same figures in words: under the name on a phone, and for a screen reader everywhere. */}
      <p className="models-facts">
        <span className={remembered === undefined ? "quiet" : undefined}>
          {remembered === undefined
            ? t("models.notTested")
            : t("models.remembered", { count: remembered, total: QUESTIONS })}
        </span>{" "}
        <span>
          {result ? t("models.replies", { count: result.repliesPerDollar }) : <PriceLevel pricing={model.pricing} />}
        </span>{" "}
        {isEarlier ? <span>{t("models.page.earlier")}</span> : null}{" "}
        {!result && model.isModerated ? <span>{t("models.filtered")}</span> : null}{" "}
        {isPlayed ? (
          <span className="models-facts-you">
            {t("models.you", { replies: count.replies, refused: count.refused })}
          </span>
        ) : null}
      </p>
      <FavoriteStar name={label.name} isOn={isFavorite} onClick={onToggleFavorite} />
    </li>
  );
}
