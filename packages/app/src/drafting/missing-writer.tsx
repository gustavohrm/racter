import { useT } from "../i18n";
import { ModelButton } from "../models";
import { useServices } from "../services";
import { Link } from "../ui/link";
import type { MissingWriter } from "./use-writer";

/**
 * Says what a draft is waiting for, with the way to give it: a link to connect the provider, or the models.
 *
 * @param props - What is missing, and what to do once a model is chosen, which is also the model the next new story
 * starts with.
 */
export function MissingWriterNote({
  missing,
  onModel,
}: {
  missing: MissingWriter;
  onModel: (modelId: string) => void;
}) {
  const t = useT();
  const { preferences } = useServices();

  if (missing === "key") {
    return (
      <div role="alert" className="alert stack tight">
        <p>{t("drafting.noKey")}</p>
        <div>
          <Link className="btn sm" to="/settings" target="_blank" rel="noopener">
            {t("drafting.settings")}
          </Link>
        </div>
      </div>
    );
  }

  async function choose(modelId: string) {
    try {
      await preferences.setNextModelId(modelId);
    } catch {
      // The draft still runs on the choice; only the next visit does not remember it.
    }
    onModel(modelId);
  }

  return (
    <div className="stack tight">
      <p role="alert" className="hint">
        {missing === "gone" ? t("drafting.modelGone") : t("drafting.chooseModel")}
      </p>
      <ModelButton look="field" value={undefined} onChange={(modelId) => void choose(modelId)} />
    </div>
  );
}
