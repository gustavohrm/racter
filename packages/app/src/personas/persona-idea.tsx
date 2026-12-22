import { createPersonaTask, DraftFromIdea } from "../drafting";
import { useT } from "../i18n";

/** What a persona is made of, beside a picture. */
interface PersonaWords {
  name: string;
  description: string;
}

/**
 * Writes a persona from an idea of one, for whoever has not filled one in yet.
 *
 * @param props - `onUse` gets the name and the description, where what the player had written already stays.
 */
export function PersonaIdea({
  fieldId,
  written,
  modelId,
  onUse,
}: {
  /** The field with the name, which the focus goes to. */
  fieldId: string;
  written: PersonaWords;
  modelId?: string;
  onUse: (persona: PersonaWords) => void;
}) {
  const t = useT();
  if (written.name.trim() && written.description.trim()) {
    return null;
  }

  return (
    <DraftFromIdea
      fieldId={fieldId}
      title={t("personas.newTitle")}
      use={t("personas.idea.use")}
      idea={{
        label: t("personas.idea.label"),
        placeholder: t("personas.idea.placeholder"),
        hint: written.name.trim() || written.description.trim() ? t("drafting.keeps") : undefined,
        start: t("personas.idea.start"),
      }}
      getTask={() =>
        createPersonaTask({
          written,
          labels: { name: t("personas.nameLabel"), description: t("personas.descriptionLabel") },
        })
      }
      modelId={modelId}
      onUse={(sketch) => {
        onUse({
          name: written.name.trim() ? written.name : (sketch.name ?? ""),
          description: written.description.trim() ? written.description : (sketch.description ?? ""),
        });
      }}
    >
      {t("personas.idea.button")}
    </DraftFromIdea>
  );
}
