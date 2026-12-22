import { useEffect, useRef } from "react";

import { Lockup } from "../brand/lockup";
import { useT } from "../i18n";
import { Glyph, HUES } from "../ui/glyph";
import { LetterBoard } from "./letter-board";

/** Each point of the disclaimer, with the picture that says what it is about before it is read. */
const DISCLAIMER = [
  { id: "replies", icon: "ic-phosphor-duotone-cpu", hue: HUES.story },
  { id: "noFilter", icon: "ic-phosphor-duotone-funnel-x", hue: HUES.warning },
  { id: "responsibility", icon: "ic-phosphor-duotone-scales", hue: HUES.money },
  { id: "privacy", icon: "ic-phosphor-duotone-key", hue: HUES.key },
  { id: "simulation", icon: "ic-phosphor-duotone-ghost", hue: HUES.self },
] as const;

interface ConsentScreenProps {
  /** The safe message of why the acceptance could not be stored, when it could not. */
  failure: string | undefined;
  isSaving: boolean;
  onAccept: () => void;
  onDecline: () => void;
}

/** The age gate and the disclaimer, on one screen, accepted in one action. The wording is literal on purpose. */
export function ConsentScreen({ failure, isSaving, onAccept, onDecline }: ConsentScreenProps) {
  const t = useT();
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => heading.current?.focus(), []);

  return (
    <main className="gate">
      <div className="gate-art">
        <Lockup className="gate-logo" />
        <LetterBoard />
      </div>
      <div className="gate-body">
        <h1 ref={heading} tabIndex={-1} className="gate-title">
          {t("consent.title")}
        </h1>
        <section className="gate-age" aria-labelledby="consent-age">
          <span className="gate-number" aria-hidden="true">
            18+
          </span>
          <div>
            <h2 id="consent-age" className="gate-name">
              {t("consent.age.heading")}
            </h2>
            <p className="gate-note">{t("consent.age.body")}</p>
          </div>
        </section>
        <section aria-labelledby="consent-disclaimer">
          <h2 id="consent-disclaimer" className="visually-hidden">
            {t("consent.disclaimer.heading")}
          </h2>
          <ul className="gate-points">
            {DISCLAIMER.map(({ id, icon, hue }) => (
              <li key={id} className="gate-point">
                <Glyph icon={icon} hue={hue} size="lg" />
                <div>
                  <h3 className="gate-name">{t(`consent.disclaimer.${id}.name`)}</h3>
                  <p className="gate-note">{t(`consent.disclaimer.${id}.body`)}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>
        {failure ? (
          <p role="alert" className="alert destructive">
            {failure}
          </p>
        ) : null}
        <div className="gate-actions">
          <button type="button" className="btn primary" disabled={isSaving} onClick={onAccept}>
            {t("consent.accept")}
          </button>
          <button type="button" className="btn ghost" disabled={isSaving} onClick={onDecline}>
            {t("consent.decline")}
          </button>
        </div>
      </div>
    </main>
  );
}
