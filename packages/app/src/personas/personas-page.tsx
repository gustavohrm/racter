import { useCallback, useState } from "react";
import type { FormEvent } from "react";

import { toAppError } from "../errors";
import { i18n, useT } from "../i18n";
import { PicturePicker } from "../pictures";
import { useServices } from "../services";
import { useResource } from "../services/use-resource";
import { LONG_TEXT_MAX, NAME_MAX } from "../stories/schema";
import type { Persona } from "../stories/schema";
import { Avatar } from "../ui/avatar";
import { confirmDeletion, inform } from "../ui/dialogs";
import { ErrorAlert } from "../ui/error-alert";
import { describeStories } from "./story-labels";

/** The personas: who you play. A list, a form to create or edit one, and the default for new stories. */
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

  return (
    <div className="stack">
      <title>{`${t("pages.personas.title")} · ${t("brand.name")}`}</title>
      <h1 className="text-title">{t("pages.personas.title")}</h1>

      {problem ? <ErrorAlert message={problem} /> : null}

      {personas.status === "failed" ? <ErrorAlert message={personas.message} onRetry={reload} /> : null}
      {personas.status === "loading" ? <output>{t("common.loading")}</output> : null}
      {personas.status === "ready" && personas.value.length === 0 && editing === undefined ? (
        <p>{t("personas.empty")}</p>
      ) : null}
      {personas.status === "ready" && personas.value.length > 0 ? (
        <ul className="stack tight" aria-label={t("personas.list")}>
          {personas.value.map((persona) => (
            <li key={persona.id} className="card p-sm">
              <div className="cluster between">
                <div className="cluster min-w-0 flex-nowrap">
                  <Avatar picture={persona.picture} name={persona.name} />
                  <strong className="min-w-0 wrap-anywhere">{persona.name}</strong>
                  {persona.isDefault ? <span className="badge">{t("personas.defaultBadge")}</span> : null}
                </div>
                <div className="cluster">
                  <button
                    type="button"
                    className="btn sm"
                    aria-label={`${t("common.edit")} ${persona.name}`}
                    onClick={() => {
                      setEditing(persona);
                    }}
                  >
                    {t("common.edit")}
                  </button>
                  <button
                    type="button"
                    className="btn sm soft destructive"
                    aria-label={`${t("common.delete")} ${persona.name}`}
                    onClick={() => void remove(persona)}
                  >
                    {t("common.delete")}
                  </button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      ) : null}

      {editing === undefined && personas.status === "ready" ? (
        <div>
          <button
            type="button"
            className="btn primary"
            onClick={() => {
              setEditing("new");
            }}
          >
            {t("personas.new")}
          </button>
        </div>
      ) : null}

      {editing !== undefined && personas.status === "ready" ? (
        <PersonaForm
          key={editing === "new" ? "new" : editing.id}
          persona={editing === "new" ? undefined : editing}
          isFirst={personas.value.length === 0}
          onDone={() => {
            setEditing(undefined);
            reload();
          }}
          onCancel={() => {
            setEditing(undefined);
          }}
        />
      ) : null}
    </div>
  );
}

function PersonaForm({
  persona,
  isFirst,
  onDone,
  onCancel,
}: {
  persona: Persona | undefined;
  isFirst: boolean;
  onDone: () => void;
  onCancel: () => void;
}) {
  const t = useT();
  const { storage, ids, now } = useServices();
  // The id is made once, so saving twice overwrites the same record instead of making a second persona.
  const [newId] = useState(() => ids());
  const [name, setName] = useState(persona?.name ?? "");
  const [description, setDescription] = useState(persona?.description ?? "");
  const [picture, setPicture] = useState(persona?.picture);
  // The first persona is the default, because a story needs one and nobody has chosen yet.
  const [isDefault, setIsDefault] = useState(persona?.isDefault ?? isFirst);
  const [problem, setProblem] = useState<string | undefined>(undefined);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setProblem(t("personas.nameRequired"));
      return;
    }
    setBusy(true);
    setProblem(undefined);
    try {
      const moment = now();
      await storage.personas.put({
        id: persona?.id ?? newId,
        name: trimmed,
        description,
        picture,
        isDefault,
        createdAt: persona?.createdAt ?? moment,
        updatedAt: moment,
      });
      onDone();
    } catch (error) {
      setProblem(toAppError(error).message);
      setBusy(false);
    }
  }

  return (
    <form
      className="card stack"
      noValidate
      aria-labelledby="persona-form-title"
      onSubmit={(event) => void submit(event)}
    >
      <h2 id="persona-form-title" className="text-title-sm">
        {persona ? t("personas.editTitle", { name: persona.name }) : t("personas.newTitle")}
      </h2>
      <div className="field">
        <label className="label" htmlFor="persona-name">
          {t("personas.nameLabel")}
        </label>
        <input
          id="persona-name"
          className="ipt"
          value={name}
          maxLength={NAME_MAX}
          aria-required="true"
          onChange={(event) => {
            setName(event.target.value);
          }}
        />
      </div>
      <div className="field">
        <label className="label" htmlFor="persona-description">
          {t("personas.descriptionLabel")}
        </label>
        <textarea
          id="persona-description"
          className="textarea"
          rows={5}
          value={description}
          maxLength={LONG_TEXT_MAX}
          aria-describedby="persona-description-hint"
          onChange={(event) => {
            setDescription(event.target.value);
          }}
        />
        <p id="persona-description-hint" className="hint">
          {t("personas.descriptionHint")}
        </p>
      </div>
      <PicturePicker value={picture} name={name} onChange={setPicture} />
      <label className="cluster tight">
        <input
          type="checkbox"
          className="checkbox"
          checked={isDefault}
          onChange={(event) => {
            setIsDefault(event.target.checked);
          }}
        />
        <span>{t("personas.defaultLabel")}</span>
      </label>
      {problem ? (
        <p role="alert" className="hint destructive">
          {problem}
        </p>
      ) : null}
      <div className="cluster">
        <button type="submit" className="btn primary" disabled={busy}>
          {t("personas.save")}
        </button>
        <button type="button" className="btn" onClick={onCancel}>
          {t("common.cancel")}
        </button>
      </div>
    </form>
  );
}
