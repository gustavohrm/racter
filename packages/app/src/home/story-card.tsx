import { useT } from "../i18n";
import { useServices } from "../services";
import type { Person } from "../stories/people";
import type { Message, Story } from "../stories/schema";
import { Ambient } from "../ui/ambient";
import { excerpt } from "../ui/excerpt";
import { formatSince } from "../ui/format-since";
import { Link } from "../ui/link";
import { Menu } from "../ui/menu";
import { PortraitGroup } from "../ui/portrait-group";

const QUOTE_MAX = 220;

/**
 * One story in the list: whose it is, what it is called, and when it was last played. The latest one is large,
 * and quotes the message it stopped at.
 */
export function StoryCard({
  story,
  cast,
  name,
  isLatest,
  lastMessage,
  onExport,
  onDelete,
}: {
  story: Story;
  /** Whose pictures the story shows. */
  cast: readonly Person[];
  /** The names of its cast. */
  name: string;
  isLatest: boolean;
  lastMessage: Message | undefined;
  onExport: (label: string) => void;
  onDelete: (label: string) => void;
}) {
  const t = useT();
  const { now } = useServices();
  const label = story.title || name;
  const played = t("home.played", { when: formatSince(story.updatedAt, now()) });

  return (
    <li className={isLatest ? "story-card is-latest" : "story-card"}>
      <Link className="story-link" to={`/stories/${story.id}`} aria-label={isLatest ? undefined : label}>
        {isLatest ? <Ambient picture={cast[0]!.picture} hue={cast[0]!.hue} name={cast[0]!.name} /> : null}
        <span className="story-frame">
          <PortraitGroup people={cast} />
        </span>
        <span className="story-text">
          <span className="story-title">{label}</span>
          <span className="story-meta">
            {story.title ? <span>{name}</span> : null}
            <span className="story-played">{played}</span>
          </span>
          {isLatest && lastMessage?.text ? (
            <span className="story-quote">{excerpt(lastMessage.text, QUOTE_MAX)}</span>
          ) : null}
          {isLatest ? (
            <span className="story-continue">
              {t("home.continue")}
              <i className="ic-phosphor-arrow-right" aria-hidden="true" />
            </span>
          ) : null}
        </span>
      </Link>
      <Menu
        label={t("home.actions", { name: label })}
        items={[
          {
            label: t("backup.story.button"),
            icon: "ic-phosphor-download-simple",
            onSelect: () => {
              onExport(label);
            },
          },
          {
            label: t("home.delete.confirm"),
            icon: "ic-phosphor-trash",
            isDestructive: true,
            onSelect: () => {
              onDelete(label);
            },
          },
        ]}
      />
    </li>
  );
}
