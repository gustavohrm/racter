import { useEffect, useRef } from "react";

import { useT } from "../i18n";

/** What a user who declined sees: the app stays closed, and one button goes back to the question. */
export function DeclinedScreen({ onBack }: { onBack: () => void }) {
  const t = useT();
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => heading.current?.focus(), []);

  return (
    <main className="section-content narrow min-h-dvh px-4 py-8">
      <div className="card stack loose">
        <h1 ref={heading} tabIndex={-1} className="text-title">
          {t("consent.declined.title")}
        </h1>
        <p>{t("consent.declined.body")}</p>
        <div>
          <button type="button" className="btn" onClick={onBack}>
            {t("consent.declined.back")}
          </button>
        </div>
      </div>
    </main>
  );
}
