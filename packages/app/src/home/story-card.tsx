import { useT } from "../i18n";
import { useServices } from "../services";
import type { Character, Message, Story } from "../stories/schema";
import { Ambient } from "../ui/ambient";
import { excerpt } from "../ui/excerpt";
import { formatSince } from "../ui/format-since";
import { Link } from "../ui/link";
import { Menu } from "../ui/menu";
import { Portrait } from "../ui/portrait";

const QUOTE_MAX = 220;

/**
 * One story in the list: whose it is, what it is called, and when it was last played. The latest one is large,
 * and quotes the message it stopped at.
 */
export function StoryCard({
  story,
  character,
  name,
  isLatest,
  lastMessage,
  onDelete,
}: {
  story: Story;
  /** Whose picture the story shows. */
  character: Character | undefined;
  /** The names of its cast. */
  name: string;
  isLatest: boolean;
  lastMessage: Message | undefined;
  onDelete: (label: string) => void;
}) {
  const t = useT();
  const { now } = useServices();
  const label = story.title || name;
  const played = t("home.played", { when: formatSince(story.updatedAt, now()) });

  return (
    <li className={isLatest ? "story-card is-latest" : "story-card"}>
      <Link className="story-link" to={`/stories/${story.id}`} aria-label={isLatest ? undefined : label}>
        {isLatest ? <Ambient picture={character?.picture} hue={character?.hue} name={name} /> : null}
        <span className="story-frame">
          <Portrait picture={character?.picture} hue={character?.hue} name={name} characterId={character?.id} />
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
