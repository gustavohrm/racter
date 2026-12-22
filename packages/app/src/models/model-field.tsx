import { useT } from "../i18n";
import { ErrorAlert } from "../ui/error-alert";
import { ModelPicker } from "./model-picker";
import { useModels } from "./use-models";

/**
 * The model picker with the provider's list behind it: a line while the list loads, and the failure with a way
 * to try again when it cannot.
 *
 * @param props - The chosen model id and what choosing does.
 */
export function ModelField({ value, onChange }: { value: string | undefined; onChange: (modelId: string) => void }) {
  const t = useT();
  const [models, reload] = useModels();

  if (models.status === "failed") {
    return <ErrorAlert message={models.message} onRetry={reload} />;
  }
  if (models.status === "loading") {
    return <output>{t("models.loading")}</output>;
  }
  return <ModelPicker models={models.value} value={value} onChange={onChange} />;
}
