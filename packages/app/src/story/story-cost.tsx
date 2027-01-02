import { useCallback, useEffect, useId } from "react";

import { useT } from "../i18n";
import { formatCost } from "../models";
import { useServices } from "../services";
import { useResource } from "../services/use-resource";
import type { StoryStatus } from "../simulation";
import type { Message } from "../stories/schema";
import { ErrorAlert } from "../ui/error-alert";
import { SheetRow } from "../ui/sheet";
import { addUpCost } from "./add-up-cost";

export interface StoryCostProps {
  storyId: string;
  /** The messages as shown and what the engine is doing, whose changes are when something more was charged. */
  messages: readonly Message[];
  activity: StoryStatus["activity"] | undefined;
}

/** What the provider says a story has cost, in all its branches. */
export function StoryCost({ storyId, messages, activity }: StoryCostProps) {
  const t = useT();
  const { storage } = useServices();
  const id = useId();
  const load = useCallback(async () => {
    const [uses, all] = await Promise.all([storage.uses.list(), storage.messages.listAll(storyId)]);
    return addUpCost({ storyId, uses, messages: all });
  }, [storage, storyId]);
  const [cost, reload] = useResource(load);
  useEffect(reload, [messages, activity, reload]);

  return (
    <section className="details-section" aria-labelledby={id}>
      <h3 id={id} className="details-title">
        {t("story.details.cost.title")}
      </h3>
      {cost.status === "failed" ? <ErrorAlert message={cost.message} /> : null}
      {cost.status === "ready" ? (
        <>
          <div className="sheet">
            <SheetRow
              name={
                cost.value.total !== undefined
                  ? t("story.details.cost.total", { cost: formatCost(cost.value.total) })
                  : t(cost.value.incomplete > 0 ? "story.details.cost.unknown" : "story.details.cost.none")
              }
              note={
                cost.value.lately === undefined
                  ? undefined
                  : t("story.details.cost.lately", { cost: formatCost(cost.value.lately) })
              }
            />
          </div>
          {cost.value.incomplete > 0 ? (
            <p className="hint">{t("story.details.cost.incomplete", { count: cost.value.incomplete })}</p>
          ) : null}
          <p className="hint">{t("story.details.cost.about")}</p>
        </>
      ) : null}
    </section>
  );
}
