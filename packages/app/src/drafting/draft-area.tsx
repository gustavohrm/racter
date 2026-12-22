import type { ComponentProps } from "react";

import { TextArea } from "../ui/text-area";
import { DraftWand } from "./draft-wand";
import type { DraftWandProps } from "./draft-wand";

type DraftAreaProps = Omit<ComponentProps<typeof TextArea>, "action"> &
  Pick<DraftWandProps, "getBrief" | "isIcon" | "modelId">;

/** A box to write in that the model can draft for. */
export function DraftArea({ getBrief, isIcon, modelId, ...area }: DraftAreaProps) {
  return (
    <TextArea
      {...area}
      action={
        <DraftWand
          fieldId={area.id}
          field={area.label}
          value={area.value}
          max={area.max}
          onChange={area.onChange}
          getBrief={getBrief}
          isIcon={isIcon}
          modelId={modelId}
        />
      }
    />
  );
}
