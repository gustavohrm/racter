import { useT } from "../i18n";
import { FormSection } from "../ui/form-section";
import { HUES } from "../ui/glyph";
import { Link } from "../ui/link";
import { useMediaQuery } from "../ui/use-media-query";

const MOVES = ["export", "add", "import"] as const;

/**
 * Says on an iPhone or iPad that the browser deletes what an unused site saved and that the Home Screen does not, as
 * docs/specs/backups.md#keeping-stories-safe describes.
 */
export function InstallNotice({ hasSomething }: { hasSomething: boolean }) {
  const t = useT();
  const isOnItsOwn = useMediaQuery("(display-mode: standalone)");

  if (isOnItsOwn || !isAppleBrowser()) {
    return null;
  }
  return hasSomething ? (
    <FormSection
      icon="ic-phosphor-duotone-warning"
      hue={HUES.warning}
      title={t("home.install.move.title")}
      hint={t("home.install.move.hint")}
      isFoldable
      isOpen={false}
    >
      <div className="install">
        <p>{t("home.install.move.why")}</p>
        <ol aria-label={t("home.install.move.list")}>
          {MOVES.map((move) => (
            <li key={move}>{t(`home.install.move.${move}`)}</li>
          ))}
        </ol>
        <Link className="btn" to="/settings">
          {t("home.install.move.settings")}
        </Link>
      </div>
    </FormSection>
  ) : (
    <FormSection
      icon="ic-phosphor-duotone-device-mobile"
      hue={HUES.safe}
      title={t("home.install.first.title")}
      hint={t("home.install.first.why")}
    >
      <p className="install">{t("home.install.first.how")}</p>
    </FormSection>
  );
}

/** Whether this is a browser on an iPhone or iPad, and not Racter opened from its Home Screen. */
function isAppleBrowser(): boolean {
  const { userAgent, maxTouchPoints } = navigator;
  // An iPad says it is a Mac, and so does an iPhone asked for the desktop site. No Mac has a touch screen.
  const isPhoneOrTablet = /iPhone|iPad|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1);
  return isPhoneOrTablet && !("standalone" in navigator && navigator.standalone === true);
}
