import { useEffect, useRef } from "react";

import { Lockup } from "../brand/lockup";
import { useT } from "../i18n";
import { LetterBoard } from "./letter-board";

/** What a user who declined sees: the app stays closed, and one button goes back to the question. */
export function DeclinedScreen({ onBack }: { onBack: () => void }) {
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
          {t("consent.declined.title")}
        </h1>
        <p className="gate-lead">{t("consent.declined.body")}</p>
        <div>
          <button type="button" className="btn primary" onClick={onBack}>
            {t("consent.declined.back")}
          </button>
        </div>
      </div>
    </main>
  );
}
