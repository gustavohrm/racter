import type { ComponentType } from "react";

import { useT } from "../i18n";
import { CastArt, ConnectArt, TalkArt } from "../ui/art";
import { Link } from "../ui/link";

const STEPS: readonly { id: "key" | "character" | "story"; to: string; Art: ComponentType }[] = [
  { id: "key", to: "/settings", Art: ConnectArt },
  { id: "character", to: "/characters/new", Art: CastArt },
  { id: "story", to: "/stories/new", Art: TalkArt },
];

/**
 * What a new player does before the first story, in order and each drawn, with what is done already marked.
 *
 * @remarks A key comes first because drafting a character needs one, so nobody writes a character only to be
 * sent away for a key.
 */
export function FirstSteps({ hasKey, hasCharacter }: { hasKey: boolean; hasCharacter: boolean }) {
  const t = useT();
  const done = { key: hasKey, character: hasCharacter, story: false };
  const next = STEPS.find(({ id }) => !done[id])?.id;

  return (
    <div className="first">
      <p className="first-lead">{t("home.empty")}</p>
      <ol className="first-steps" aria-label={t("home.first.list")}>
        {STEPS.map(({ id, to, Art }, index) => (
          <li
            key={id}
            className="first-step"
            data-done={done[id] ? "" : undefined}
            data-next={id === next ? "" : undefined}
          >
            <div className="first-art">
              <Art />
            </div>
            <div className="first-text">
              <span className="first-mark" aria-hidden="true">
                {done[id] ? <i className="ic-phosphor-bold-check" /> : index + 1}
              </span>
              <h2>
                {t(`home.first.${id}.title`)}
                {done[id] ? <span className="visually-hidden"> {t("home.first.done")}</span> : null}
              </h2>
              <p>{t(`home.first.${id}.body`)}</p>
            </div>
            {done[id] ? null : (
              <Link className={id === next ? "btn primary" : "btn"} to={to}>
                {t(`home.first.${id}.action`)}
              </Link>
            )}
          </li>
        ))}
      </ol>
    </div>
  );
}
