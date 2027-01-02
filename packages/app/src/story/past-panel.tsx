import { useDeferredValue, useEffect, useMemo, useState } from "react";
import type { RefObject } from "react";

import { toAppError } from "../errors";
import { useT } from "../i18n";
import { useServices } from "../services";
import { parseAppraisal } from "../simulation";
import type { Person } from "../stories/people";
import { hasHeard, USER, type Branch, type BranchRef, type Message } from "../stories/schema";
import { Avatar } from "../ui/avatar";
import { ErrorAlert } from "../ui/error-alert";
import { nameBranch } from "./branch-tree";
import { CastPicker } from "./cast-picker";
import { DetailsSection } from "./details-section";
import { foldWords, hasWords, quoteAround, splitWords } from "./find-words";

/** As much of a message as tells it from the others in a narrow panel. */
const QUOTE_MAX = 180;
/** How many messages show at a time: a long story has thousands, and nobody reads past the first few screens. */
const PAGE = 50;

/** What somebody looks for in the past of a story. */
export interface PastSearch {
  query: string;
  /** The character who has to have heard it or said it, or `USER`, who read everything. */
  seenBy: string;
  /** Lists the story from its start, for reading it through rather than finding what was said lately. */
  isOldestFirst: boolean;
}

export const EMPTY_SEARCH: PastSearch = { query: "", seenBy: USER, isOldestFirst: false };

export interface PastPanelProps {
  /** The branch being played. */
  branch: BranchRef;
  /** Every branch the story has: none or one for a story nobody branched. */
  branches: readonly Branch[];
  /** The messages of the branch being played, oldest first. */
  messages: readonly Message[];
  /** Every message of the story, whichever branches hold it. */
  all: readonly Message[];
  cast: readonly Person[];
  personOf: (id: string) => Person;
  search: PastSearch;
  onSearch: (search: PastSearch) => void;
  /** The box the words are typed in, which takes the focus as the panel opens. */
  box: RefObject<HTMLInputElement | null>;
  /** Takes the reader to a message, in the branch it was found in. */
  onShow: (messageId: string, branchId: string) => void;
}

/** What one branch says that those before it in the list do not. */
interface Course {
  branchId: string;
  label: string;
  messages: readonly Message[];
}

/** Finds what was said in a story: by its words, by who heard it, or both. */
export function PastPanel({
  branch,
  branches,
  messages,
  all,
  cast,
  personOf,
  search,
  onSearch,
  box,
  onShow,
}: PastPanelProps) {
  const t = useT();
  const { query, seenBy, isOldestFirst } = search;
  const { others, problem } = useOtherCourses({
    branch,
    branches,
    messages,
    all,
  });
  const courses = useMemo<Course[]>(
    () => [
      {
        branchId: branch.branchId,
        label: nameBranch(
          branches.find(({ id }) => id === branch.branchId) ?? {
            id: branch.branchId,
            name: "",
          },
          all,
        ),
        messages,
      },
      ...(others ?? []),
    ],
    [branch, branches, messages, all, others],
  );
  const index = useMemo(
    () =>
      courses.map((course) => ({
        ...course,
        said: course.messages.map((message) => ({ message, folded: foldWords(message.text) })),
      })),
    [courses],
  );
  // Typing stays ahead of the list, which a long story takes a moment to go through.
  const wanted = useDeferredValue(query);
  const words = useMemo(() => splitWords(wanted), [wanted]);
  const isFiltered = seenBy !== USER;
  const isIdle = words.length === 0 && !isFiltered;
  const { groups, total } = useMemo(() => {
    // Without a word, the other branches would only repeat themselves at length.
    const searched = isIdle ? [] : words.length > 0 ? index : index.slice(0, 1);
    const matches = searched.map(({ said, ...course }) => ({
      ...course,
      messages: said.filter(({ folded }) => hasWords(folded, words)).map(({ message }) => message),
    }));
    return {
      total: matches.reduce((sum, course) => sum + course.messages.length, 0),
      groups: matches
        .map((course) => ({
          ...course,
          messages: isFiltered ? course.messages.filter((message) => hasHeard(message, seenBy)) : course.messages,
        }))
        .filter((course) => course.messages.length > 0),
    };
  }, [index, words, isIdle, isFiltered, seenBy]);
  const count = groups.reduce((sum, course) => sum + course.messages.length, 0);

  const [limit, setLimit] = useState(PAGE);
  /** The message last gone to, so the reader sees where in the list they are. */
  const [openedId, setOpenedId] = useState<string | undefined>(undefined);
  const change = (next: Partial<PastSearch>) => {
    setLimit(PAGE);
    onSearch({ ...search, ...next });
  };

  const shown = takePage(groups, limit, isOldestFirst);
  const name = personOf(seenBy).name;
  const share = total === 0 ? "empty" : count === 0 ? "none" : count === total ? "all" : "some";
  const order = t(isOldestFirst ? "story.past.oldestFirst" : "story.past.newestFirst");
  const summary = isIdle
    ? ""
    : isFiltered
      ? t(words.length > 0 ? "story.past.heardWords" : "story.past.heard", { name, count, total, share })
      : t("story.past.found", { count });

  return (
    <div className="details-body">
      <div className="past-find">
        <div className="search-box">
          <i className="ic-phosphor-magnifying-glass" aria-hidden="true" />
          <input
            ref={box}
            type="search"
            className="ipt"
            aria-label={t("story.past.search")}
            placeholder={t("story.past.search")}
            autoComplete="off"
            value={query}
            onChange={(event) => {
              change({ query: event.target.value });
            }}
          />
        </div>
      </div>
      <div className="details-panel past">
        {problem ? <ErrorAlert message={problem} /> : null}
        <CastPicker
          label={t("story.past.seenBy")}
          people={[{ ...personOf(USER), name: t("story.past.you") }, ...cast]}
          value={seenBy}
          onChange={(id) => {
            change({ seenBy: id });
          }}
        />
        {isIdle ? <p className="quiet">{t("story.past.hint")}</p> : null}
        <div className="past-results">
          <div className="past-summary">
            <output className="quiet">{summary}</output>
            {count > 1 ? (
              <button
                type="button"
                className="past-order"
                aria-label={t("story.past.order", { order })}
                onClick={() => {
                  change({ isOldestFirst: !isOldestFirst });
                }}
              >
                <i
                  className={isOldestFirst ? "ic-phosphor-sort-ascending" : "ic-phosphor-sort-descending"}
                  aria-hidden="true"
                />
                {order}
              </button>
            ) : null}
          </div>
          {shown.map(({ branchId, label, messages: found, page }) =>
            page.length === 0 ? null : (
              <DetailsSection
                key={branchId}
                title={label}
                count={found.length}
                // One branch is the whole story, which needs no name.
                isTitleHidden={branches.length < 2 || words.length === 0}
              >
                <ul className="memories is-list">
                  {page.map((message) => (
                    <Found
                      key={message.id}
                      message={message}
                      author={personOf(message.author)}
                      words={words}
                      hasThought={message.author === seenBy && isFiltered}
                      isOpened={message.id === openedId}
                      onShow={() => {
                        setOpenedId(message.id);
                        onShow(message.id, branchId);
                      }}
                    />
                  ))}
                </ul>
              </DetailsSection>
            ),
          )}
          {count > limit ? (
            <button
              type="button"
              className="btn sm"
              onClick={() => {
                setLimit(limit + PAGE);
              }}
            >
              {t("story.past.more")}
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}

/** The first `limit` messages of a list of branches, in the order asked for. */
function takePage(groups: readonly Course[], limit: number, isOldestFirst: boolean) {
  let room = limit;
  return groups.map((course) => {
    const { messages } = course;
    const page = isOldestFirst
      ? messages.slice(0, room)
      : messages.slice(Math.max(0, messages.length - room)).reverse();
    room -= page.length;
    return { ...course, page };
  });
}

/** One message that was found, which leads to it, and what its speaker kept to themselves. */
function Found({
  message,
  author,
  words,
  hasThought,
  isOpened,
  onShow,
}: {
  message: Message;
  author: Person;
  words: readonly string[];
  hasThought: boolean;
  isOpened: boolean;
  onShow: () => void;
}) {
  const t = useT();
  const thought = hasThought ? parseAppraisal(message.thoughts) : undefined;
  const pieces = useMemo(() => quoteAround(message.text, words, QUOTE_MAX), [message, words]);
  return (
    <li className="found" data-open={isOpened ? "" : undefined}>
      <button type="button" className="found-link" aria-current={isOpened ? "true" : undefined} onClick={onShow}>
        <span className="found-who">
          <Avatar picture={author.picture} hue={author.hue} name={author.name} size="xs" />
          {author.name}
        </span>{" "}
        {pieces.length > 0 ? (
          <span className="found-text">
            {pieces.map(({ text, isFound }, at) =>
              // oxlint-disable-next-line react/no-array-index-key -- the pieces of a quote have no other name.
              isFound ? <mark key={at}>{text}</mark> : text,
            )}
          </span>
        ) : (
          <span className="quiet">{t("story.message.empty")}</span>
        )}
      </button>
      {thought?.feeling || thought?.wants ? (
        <dl className="found-thought">
          {thought.feeling ? (
            <div>
              <dt>{t("story.details.appraisal.feeling")}</dt>
              <dd>{thought.feeling}</dd>
            </div>
          ) : null}
          {thought.wants ? (
            <div>
              <dt>{t("story.details.appraisal.wants")}</dt>
              <dd>{thought.wants}</dd>
            </div>
          ) : null}
        </dl>
      ) : null}
    </li>
  );
}

/** Reads what the other branches say that neither the one being played nor one before them in the list does. */
function useOtherCourses({
  branch,
  branches,
  messages,
  all,
}: Pick<PastPanelProps, "branch" | "branches" | "messages" | "all">) {
  const { storage } = useServices();
  const [read, setRead] = useState<{ others?: Course[]; problem?: string }>({});
  useEffect(() => {
    let isCurrent = true;
    async function load() {
      const elsewhere = branches.filter(({ id }) => id !== branch.branchId);
      try {
        const lines = await Promise.all(
          elsewhere.map(({ id: branchId }) => storage.messages.list({ storyId: branch.storyId, branchId })),
        );
        const known = new Set(messages.map(({ id }) => id));
        const others = elsewhere.map((other, at) => {
          const own = lines[at]!.filter(({ id }) => !known.has(id));
          own.forEach(({ id }) => known.add(id));
          return {
            branchId: other.id,
            label: nameBranch(other, all),
            messages: own,
          };
        });
        if (isCurrent) {
          setRead({ others });
        }
      } catch (error) {
        if (isCurrent) {
          setRead({ problem: toAppError(error).message });
        }
      }
    }
    void load();
    return () => {
      isCurrent = false;
    };
  }, [storage, branch, branches, messages, all]);
  return read;
}
