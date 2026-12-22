import { useCallback, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router";

import type { ModelInfo } from "../ai/types";
import { useT } from "../i18n";
import { useServices } from "../services";
import { useResource } from "../services/use-resource";
import type { ModelUse } from "../stories/schema";
import { ErrorAlert } from "../ui/error-alert";
import { changeScreen } from "../ui/go";
import { Link } from "../ui/link";
import { Loading } from "../ui/loading";
import { countUses } from "./count-uses";
import type { UseCount } from "./count-uses";
import { FavoriteStar } from "./favorite-star";
import { formatDay, formatMoment, formatPrice, formatSpent, formatTokens } from "./format";
import { MakerMark } from "./maker-mark";
import { labelOf } from "./makers";
import { RememberedBar } from "./remembered-bar";
import { QUESTIONS, rememberedBy, resultOf, TEST_RESULTS } from "./test-results";
import type { TestResult } from "./test-results";
import { useFavorites } from "./use-favorites";
import { useModels } from "./use-models";

/** How many refusals show before the rest are asked for. */
const LOG_MAX = 5;

/** A refusal, and the story it happened in while there still is one. */
interface Refused {
  use: ModelUse;
  /** What the lists call the story, or `undefined` for a deleted one. */
  title: string | undefined;
}

/** What is known about one model: with this player, in our tests, and from the provider, each on its own. */
export function ModelPage() {
  const modelId = useParams()["*"] ?? "";
  return <ModelRecord key={modelId} modelId={modelId} />;
}

function ModelRecord({ modelId }: { modelId: string }) {
  const t = useT();
  const { storage } = useServices();
  const [models, reload] = useModels();
  const [favorites, toggleFavorite] = useFavorites();
  const load = useCallback(async () => {
    const [uses, stories, characters] = await Promise.all([
      storage.uses.list(),
      storage.stories.list(),
      storage.characters.list(),
    ]);
    const own = uses.filter((use) => use.modelId === modelId);
    const names = new Map(characters.map((character) => [character.id, character.name]));
    const titles = new Map(stories.map((story) => [story.id, story.title || names.get(story.characterId)]));
    const refused = own
      .filter((use) => use.refusal !== undefined)
      .sort((a, b) => b.at - a.at)
      .map((use): Refused => ({ use, title: titles.get(use.storyId ?? "") }));
    return { count: countUses(own).get(modelId), refused };
  }, [storage, modelId]);
  const [record, reloadRecord] = useResource(load);

  const model = models.status === "ready" ? models.value.find((candidate) => candidate.id === modelId) : undefined;
  const result = resultOf(modelId);
  const label = labelOf(model ?? { id: modelId, name: result?.name ?? modelId });
  const count = record.status === "ready" ? record.value.count : undefined;
  const isLoading = models.status === "loading" || record.status === "loading";
  const isGone = models.status === "ready" && !model;

  if (isGone && record.status === "ready" && !result && !count) {
    return (
      <div className="page">
        <title>{`${t("models.record.missing.title")} · ${t("brand.name")}`}</title>
        <div className="empty">
          <h1 className="empty-title">{t("models.record.missing.title")}</h1>
          <p className="empty-text">{t("models.record.missing.body")}</p>
          <Link to="/models" className="btn">
            {t("models.record.missing.back")}
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="page record">
      <title>{`${label.name} · ${t("brand.name")}`}</title>
      <BackToModels />
      <header className="record-hero">
        <MakerMark label={label} />
        <div className="record-title">
          <h1 className="page-title">{label.name}</h1>
          <p className="record-lede">
            {isGone
              ? t("models.record.gone")
              : result
                ? t(`models.verdicts.${result.verdict}`)
                : label.name === modelId
                  ? null
                  : label.maker}
          </p>
        </div>
        {model ? (
          <div className="record-acts">
            <Link to={`/stories/new?model=${encodeURIComponent(modelId)}`} className="btn primary">
              <i className="ic-phosphor-note-pencil" aria-hidden="true" />
              {t("models.record.newStory")}
            </Link>
            <FavoriteStar
              name={label.name}
              isOn={favorites?.includes(modelId) === true}
              disabled={favorites === undefined}
              onClick={() => {
                toggleFavorite(modelId);
              }}
            />
          </div>
        ) : null}
      </header>

      {isLoading ? <Loading label={t("models.loading")} /> : null}
      {models.status === "failed" ? <ErrorAlert message={models.message} onRetry={reload} /> : null}
      {record.status === "failed" ? <ErrorAlert message={record.message} onRetry={reloadRecord} /> : null}
      {isLoading ? null : (
        <div className="record-columns">
          <div className="record-column">
            {record.status === "ready" ? <WithYou count={count} refused={record.value.refused} /> : null}
            {result ? <InOurTests result={result} model={model} /> : <NotTested />}
          </div>
          {model ? (
            <aside className="record-column">
              <FromProvider model={model} />
            </aside>
          ) : null}
        </div>
      )}
    </div>
  );
}

/** Goes back to the list as it was left, or to the top of it for somebody who did not come from there. */
function BackToModels() {
  const t = useT();
  const navigate = useNavigate();
  const state: unknown = useLocation().state;
  const isFromList = typeof state === "object" && state !== null && "isFromList" in state;
  return (
    <Link
      to="/models"
      className="record-back"
      onClick={(event) => {
        const isPlain = !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
        if (isFromList && isPlain) {
          event.preventDefault();
          changeScreen(() => void navigate(-1));
        }
      }}
    >
      <i className="ic-phosphor-caret-left" aria-hidden="true" />
      {t("pages.models.title")}
    </Link>
  );
}

function SectionHead({ id, title, note }: { id: string; title: string; note?: string }) {
  return (
    <div className="record-head">
      <h2 id={id} className="section-title">
        {title}
      </h2>
      {note ? <p>{note}</p> : null}
    </div>
  );
}

/** What the model did for this player, from the record in this browser. */
function WithYou({ count, refused }: { count: UseCount | undefined; refused: readonly Refused[] }) {
  const t = useT();
  const { now } = useServices();
  const [isWhole, setIsWhole] = useState(false);
  const shown = isWhole ? refused : refused.slice(0, LOG_MAX);

  return (
    <section aria-labelledby="record-you">
      <SectionHead id="record-you" title={t("models.record.you.title")} note={t("models.record.you.note")} />
      {count ? (
        <div className="sheet">
          <div className="record-figures">
            <p>
              <b>{count.replies}</b>
              <span>{t("models.record.you.replies", { replies: count.replies, stories: count.stories })}</span>
            </p>
            <p>
              {count.cost === undefined ? <b className="quiet">–</b> : <b>{formatSpent(count.cost)}</b>}
              <span>
                {count.cost === undefined
                  ? t("models.record.you.unspent")
                  : t("models.record.you.spent", { date: formatMoment(count.since, now(), "long") })}
              </span>
            </p>
            <p>
              <b>{count.refused}</b>
              <span>
                {t("models.record.you.refused", {
                  rate: count.refused > 0 ? Math.round(count.replies / count.refused) : 0,
                })}
              </span>
            </p>
          </div>
          {shown.length > 0 ? (
            <div className="record-log">
              <h3 className="visually-hidden">{t("models.record.you.log")}</h3>
              <ul>
                {shown.map(({ use, title }) => (
                  <li key={use.id}>
                    <time dateTime={new Date(use.at).toISOString()}>{formatMoment(use.at, now(), "short")}</time>
                    <div>
                      {title === undefined ? (
                        <span className="quiet">{t("models.record.you.deletedStory")}</span>
                      ) : (
                        <Link to={`/stories/${use.storyId}`}>{title}</Link>
                      )}
                      <p>
                        {t(use.refusal === "provider" ? "models.record.you.byProvider" : "models.record.you.byPlayer")}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
              {shown.length < refused.length ? (
                <button
                  type="button"
                  className="btn ghost sm"
                  onClick={() => {
                    setIsWhole(true);
                  }}
                >
                  {t("models.record.you.more", { count: refused.length - shown.length })}
                </button>
              ) : null}
            </div>
          ) : null}
          <p className="sheet-foot">{t("models.record.you.stopped")}</p>
        </div>
      ) : (
        <p className="sheet record-none">{t("models.record.you.none")}</p>
      )}
    </section>
  );
}

function NotTested() {
  const t = useT();
  return (
    <section aria-labelledby="record-tests">
      <SectionHead id="record-tests" title={t("models.record.tests.title")} />
      <p className="sheet record-none">{t("models.record.tests.none")}</p>
    </section>
  );
}

/** What we measured, on the version and the day it was measured. */
function InOurTests({ result, model }: { result: TestResult; model: ModelInfo | undefined }) {
  const t = useT();
  const date = formatDay(result.testedOn);
  const isEarlier = model?.version !== undefined && model.version !== result.version;
  const note =
    model?.version === undefined
      ? date
      : t(isEarlier ? "models.record.tests.earlier" : "models.record.tests.exact", { date });
  const others = [...TEST_RESULTS].sort((a, b) => rememberedBy(b) - rememberedBy(a));

  return (
    <section aria-labelledby="record-tests">
      <SectionHead id="record-tests" title={t("models.record.tests.title")} note={note} />
      <div className="sheet">
        <div className="record-figures">
          <p>
            <b>{result.repliesPerDollar}</b>
            <span>{t("models.record.tests.replies")}</span>
          </p>
          <p>
            <b>{result.replyWords}</b>
            <span>{t("models.record.tests.words")}</span>
          </p>
          <p>
            <b className="quiet">{t("models.record.tests.notYet")}</b>
            <span>{t("models.record.tests.refusals")}</span>
          </p>
        </div>
        <div className="record-tests">
          {isEarlier ? <p className="hint">{t("models.record.tests.newer")}</p> : null}
          <div className="record-score">
            <h3>{t("models.record.tests.remembered", { count: rememberedBy(result), total: QUESTIONS })}</h3>
            <p className="hint">{t("models.record.tests.marks")}</p>
          </div>
          <div className="record-marks" aria-hidden="true">
            {[...result.marks].map((mark, index) => (
              <i
                // oxlint-disable-next-line react/no-array-index-key -- a mark is its place in a list that never changes.
                key={index}
                className={mark === "x" ? undefined : "is-missed"}
                style={{ animationDelay: `${index * 12}ms` }}
              />
            ))}
          </div>
          <div className="record-forgot">
            <h3 className="hint">{t("models.record.tests.forgot")}</h3>
            {result.forgot.map((question) => (
              <p key={question}>
                <q>{question}</q>
              </p>
            ))}
          </div>
          <div className="record-others">
            <h3 className="visually-hidden">{t("models.record.tests.others")}</h3>
            <ul>
              {others.map((other) => (
                <li key={other.modelId} data-this={other === result ? "" : undefined}>
                  {other === result ? (
                    <span>{t("models.record.tests.this")}</span>
                  ) : (
                    <Link to={`/models/${other.modelId}`}>{other.name}</Link>
                  )}
                  <RememberedBar count={rememberedBy(other)} />
                  <b>{rememberedBy(other)}</b>
                </li>
              ))}
            </ul>
            <p className="hint">{t("models.record.tests.close")}</p>
          </div>
        </div>
      </div>
    </section>
  );
}

/** What the provider's list says today. */
function FromProvider({ model }: { model: ModelInfo }) {
  const t = useT();
  const filter =
    model.isModerated === undefined
      ? "models.record.provider.filterUnknown"
      : model.isModerated
        ? "models.record.provider.filterOn"
        : "models.record.provider.filterOff";
  const { input, output } = model.pricing;
  const facts = [
    ...(model.isForRoleplay ? [{ term: t("models.record.provider.listedFor"), value: t("models.roleplay") }] : []),
    { term: t("models.record.provider.filter"), value: t(filter) },
    {
      term: t("models.record.provider.price"),
      value:
        input === null && output === null
          ? t("models.priceVaries")
          : t("models.record.provider.priceIs", { input: formatPrice(input), output: formatPrice(output) }),
    },
    { term: t("models.record.provider.context"), value: formatTokens(model.contextLength) },
    { term: t("models.record.provider.version"), value: model.version ?? model.id },
  ];

  return (
    <section aria-labelledby="record-provider">
      <SectionHead
        id="record-provider"
        title={t("models.record.provider.title")}
        note={t("models.record.provider.note")}
      />
      <dl className="sheet record-facts">
        {facts.map(({ term, value }) => (
          <div key={term}>
            <dt>{term}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
