import { useT } from "../i18n";

/**
 * Says that something is on its way, but only once it has taken long enough to notice: most reads come from the
 * browser in a few milliseconds, and a word that flashes for one frame looks like a fault.
 *
 * @remarks `data-loading` is what `ui/go.ts` waits for before it shows the next screen.
 */
export function Loading({ label }: { label?: string }) {
  const t = useT();
  return (
    <output className="loading" data-loading="">
      {label ?? t("common.loading")}
    </output>
  );
}
