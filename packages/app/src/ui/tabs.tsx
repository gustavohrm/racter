import type { CSSProperties, KeyboardEvent } from "react";

/**
 * A row of tabs over one panel, moved through with the arrow keys, with a thumb that slides to the chosen one.
 *
 * @param props - What the row is called, the id its tabs and panel are named from, the tabs, and the choice.
 * The panel is the caller's: give it `role="tabpanel"`, the id `<id>-panel`, and `aria-labelledby` `<id>-<tab>`.
 */
export function Tabs<TTab extends string>({
  id,
  label,
  tabs,
  value,
  onChange,
}: {
  id: string;
  label: string;
  tabs: readonly { id: TTab; label: string }[];
  value: TTab;
  onChange: (tab: TTab) => void;
}) {
  const at = tabs.findIndex((tab) => tab.id === value);

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const next = { ArrowRight: at + 1, ArrowLeft: at - 1 + tabs.length, Home: 0, End: tabs.length - 1 }[event.key];
    const tab = next === undefined ? undefined : tabs[next % tabs.length];
    if (tab) {
      event.preventDefault();
      onChange(tab.id);
      event.currentTarget.querySelector<HTMLElement>(`#${CSS.escape(`${id}-${tab.id}`)}`)?.focus();
    }
  }

  return (
    // oxlint-disable-next-line jsx-a11y/interactive-supports-focus -- its tabs take the focus, one at a time.
    <div
      role="tablist"
      aria-label={label}
      className="tabs"
      style={{ "--count": tabs.length, "--at": at } as CSSProperties}
      onKeyDown={onKeyDown}
    >
      {tabs.map((tab) => (
        <button
          key={tab.id}
          id={`${id}-${tab.id}`}
          type="button"
          role="tab"
          aria-selected={tab.id === value}
          aria-controls={`${id}-panel`}
          tabIndex={tab.id === value ? 0 : -1}
          onClick={() => {
            onChange(tab.id);
          }}
        >
          {tab.label}
        </button>
      ))}
    </div>
  );
}
