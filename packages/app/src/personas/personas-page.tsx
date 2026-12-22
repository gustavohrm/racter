import { useCallback, useState } from "react";

import { toAppError } from "../errors";
import { i18n, useT } from "../i18n";
import { useServices } from "../services";
import { useResource } from "../services/use-resource";
import type { Persona } from "../stories/schema";
import { TalkArt } from "../ui/art";
import { Avatar } from "../ui/avatar";
import { confirmDeletion, inform } from "../ui/dialogs";
import { Empty } from "../ui/empty";
import { ErrorAlert } from "../ui/error-alert";
import { changeScreen } from "../ui/go";
import { IconButton } from "../ui/icon-button";
import { Loading } from "../ui/loading";
import { PageHead } from "../ui/page-head";
import { State } from "../ui/sheet";
import { PersonaForm } from "./persona-form";
import { describeStories } from "./story-labels";

/** The personas: who you play. Each opens in place to be edited, and one is the default for new stories. */
export function PersonasPage() {
  const t = useT();
  const { storage } = useServices();
  const load = useCallback(async () => {
    const [all, stories] = await Promise.all([storage.personas.list(), storage.stories.list()]);
    return { all, plays: (id: string) => stories.filter((story) => story.personaId === id).length };
  }, [storage]);
  const [data, reload] = useResource(load);
  const [editing, setEditing] = useState<Persona | "new" | undefined>(undefined);
  const [problem, setProblem] = useState<string | undefined>(undefined);

  async function explainInUse(persona: Persona, storyIds: readonly string[]) {
    const [stories, characters] = await Promise.all([storage.stories.list(), storage.characters.list()]);
    const using = stories.filter((story) => storyIds.includes(story.id));
    const { shown, more } = describeStories(using, characters);
    const list = more > 0 ? `${shown.join(", ")}, ${t("personas.inUseMore", { count: more })}` : i18n.formatList(shown);
    await inform({
      title: t("personas.inUseTitle", { name: persona.name }),
      message: t("personas.inUseBody", { stories: list }),
    });
  }

  async function remove(persona: Persona) {
    setProblem(undefined);
    try {
      const using = (await storage.stories.list()).filter((story) => story.personaId === persona.id);
      if (using.length > 0) {
        await explainInUse(
          persona,
          using.map((story) => story.id),
        );
        return;
      }
      const confirmed = await confirmDeletion({
        title: t("personas.deleteTitle", { name: persona.name }),
        message: t("personas.deleteBody"),
        confirmLabel: t("personas.deleteConfirm"),
      });
      if (!confirmed) {
        return;
      }
      const outcome = await storage.personas.delete(persona.id);
      if (outcome.status === "in-use") {
        await explainInUse(persona, outcome.storyIds);
      }
      reload();
    } catch (error) {
      setProblem(toAppError(error).message);
    }
  }

  function open(target: Persona | "new" | undefined) {
    changeScreen(() => {
      setEditing(target);
    });
  }

  const personas = data.status === "ready" ? data.value.all : [];
  const isEmpty = data.status === "ready" && personas.length === 0;
  const form = (persona: Persona | undefined) => (
    <PersonaForm
      key={persona?.id ?? "new"}
      persona={persona}
      isFirst={isEmpty}
      onDone={() => {
        open(undefined);
        reload();
      }}
      onCancel={() => {
        open(undefined);
      }}
    />
  );

  const makeOne = (
    <button
      type="button"
      className="btn primary"
      onClick={() => {
        open("new");
      }}
    >
      <i className="ic-phosphor-plus" aria-hidden="true" />
      {t("personas.new")}
    </button>
  );

  return (
    <div className="page">
      <title>{`${t("pages.personas.title")} · ${t("brand.name")}`}</title>
      <PageHead title={t("pages.personas.title")} count={personas.length}>
        {personas.length > 0 && editing !== "new" ? makeOne : null}
      </PageHead>

      {problem ? <ErrorAlert message={problem} /> : null}
      {data.status === "failed" ? <ErrorAlert message={data.message} onRetry={reload} /> : null}
      {data.status === "loading" ? <Loading /> : null}
      {editing === "new" && data.status === "ready" ? form(undefined) : null}
      {isEmpty && editing === undefined ? (
        <Empty art={<TalkArt />} text={t("personas.empty")}>
          {makeOne}
        </Empty>
      ) : null}
      {data.status === "ready" && personas.length > 0 ? (
        <ul className="people" aria-label={t("personas.list")}>
          {personas.map((persona) => (
            <li key={persona.id} className={editing !== "new" && editing?.id === persona.id ? "is-open" : undefined}>
              {editing !== "new" && editing?.id === persona.id ? (
                form(persona)
              ) : (
                <div className="person">
                  <Avatar picture={persona.picture} hue={persona.hue} name={persona.name} size="lg" />
                  <div className="person-text">
                    <h2 className="person-name">
                      <span className="wrap-anywhere">{persona.name}</span>
                      {persona.isDefault ? <State kind="good">{t("personas.defaultBadge")}</State> : null}
                    </h2>
                    <p className="person-plays">{t("personas.plays", { count: data.value.plays(persona.id) })}</p>
                  </div>
                  {persona.description ? <p className="person-about">{persona.description}</p> : null}
                  <div className="person-actions">
                    <IconButton
                      icon="ic-phosphor-pencil-simple"
                      label={`${t("common.edit")} ${persona.name}`}
                      tip={t("common.edit")}
                      onClick={() => {
                        open(persona);
                      }}
                    />
                    <IconButton
                      icon="ic-phosphor-trash"
                      label={`${t("common.delete")} ${persona.name}`}
                      tip={t("common.delete")}
                      onClick={() => void remove(persona)}
                    />
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
