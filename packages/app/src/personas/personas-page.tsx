import { useCallback, useState } from "react";

import { toAppError } from "../errors";
import { i18n, useT } from "../i18n";
import { useServices } from "../services";
import { useResource } from "../services/use-resource";
import type { Persona } from "../stories/schema";
import { Avatar } from "../ui/avatar";
import { confirmDeletion, inform } from "../ui/dialogs";
import { ErrorAlert } from "../ui/error-alert";
import { changeScreen } from "../ui/go";
import { IconButton } from "../ui/icon-button";
import { Loading } from "../ui/loading";
import { PersonaForm } from "./persona-form";
import { describeStories } from "./story-labels";

/** The personas: who you play. Each opens in place to be edited, and one is the default for new stories. */
export function PersonasPage() {
  const t = useT();
  const { storage } = useServices();
  const load = useCallback(() => storage.personas.list(), [storage]);
  const [personas, reload] = useResource(load);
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

  const isEmpty = personas.status === "ready" && personas.value.length === 0;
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

  return (
    <div className="page narrow-page">
      <title>{`${t("pages.personas.title")} · ${t("brand.name")}`}</title>
      <div className="page-head">
        <h1 className="page-title">{t("pages.personas.title")}</h1>
        {personas.status === "ready" && editing !== "new" ? (
          <button
            type="button"
            className="btn primary"
            onClick={() => {
              open("new");
            }}
          >
            {t("personas.new")}
          </button>
        ) : null}
      </div>

      {problem ? <ErrorAlert message={problem} /> : null}
      {personas.status === "failed" ? <ErrorAlert message={personas.message} onRetry={reload} /> : null}
      {personas.status === "loading" ? <Loading /> : null}
      {editing === "new" && personas.status === "ready" ? form(undefined) : null}
      {isEmpty && editing === undefined ? <p className="first-lead">{t("personas.empty")}</p> : null}
      {personas.status === "ready" && personas.value.length > 0 ? (
        <ul className="people" aria-label={t("personas.list")}>
          {personas.value.map((persona) => (
            <li key={persona.id}>
              {editing !== "new" && editing?.id === persona.id ? (
                form(persona)
              ) : (
                <div className="person">
                  <Avatar picture={persona.picture} name={persona.name} size="lg" />
                  <div className="person-text">
                    <h2 className="person-name">
                      <span className="wrap-anywhere">{persona.name}</span>
                      {persona.isDefault ? <span className="badge">{t("personas.defaultBadge")}</span> : null}
                    </h2>
                    {persona.description ? <p className="person-about">{persona.description}</p> : null}
                  </div>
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
