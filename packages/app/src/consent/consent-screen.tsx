import { useEffect, useRef } from "react";

import { useT } from "../i18n";

const DISCLAIMER = ["replies", "noFilter", "responsibility", "privacy", "simulation"] as const;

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
    <main className="section-content narrow min-h-dvh px-4 py-8">
      <div className="card stack loose">
        <h1 ref={heading} tabIndex={-1} className="text-title">
          {t("consent.title")}
        </h1>
        <section className="stack tight" aria-labelledby="consent-age">
          <h2 id="consent-age" className="text-title-sm">
            {t("consent.age.heading")}
          </h2>
          <p>{t("consent.age.body")}</p>
        </section>
        <section className="stack tight" aria-labelledby="consent-disclaimer">
          <h2 id="consent-disclaimer" className="text-title-sm">
            {t("consent.disclaimer.heading")}
          </h2>
          <ul className="stack tight list-disc ps-5">
            {DISCLAIMER.map((point) => (
              <li key={point}>{t(`consent.disclaimer.${point}`)}</li>
            ))}
          </ul>
        </section>
        {failure ? (
          <p role="alert" className="alert destructive">
            {failure}
          </p>
        ) : null}
        <div className="cluster">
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
