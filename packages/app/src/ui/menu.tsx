import { useEffect, useId, useRef, useState } from "react";
import type { KeyboardEvent, ReactNode } from "react";

import { IconButton } from "./icon-button";

export interface MenuItem {
  label: string;
  /** The icon's class, or a picture. */
  icon: ReactNode;
  onSelect: () => void;
  isDestructive?: boolean;
}

/**
 * A button, with three dots unless it is given an icon, that opens the actions people need now and then, so the
 * ones they need always have the room.
 *
 * @param props - The button's name, which says what the actions are for, and the actions.
 */
export function Menu({
  label,
  items,
  icon = "ic-phosphor-dots-three",
  tip = "",
  isDisabled = false,
}: {
  label: string;
  items: readonly MenuItem[];
  icon?: string;
  tip?: string;
  isDisabled?: boolean;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!isOpen) {
      return;
    }
    box.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
    function closeOutside(event: PointerEvent) {
      if (event.target instanceof Node && !box.current?.contains(event.target)) {
        setIsOpen(false);
      }
    }
    document.addEventListener("pointerdown", closeOutside);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
    };
  }, [isOpen]);

  function close() {
    setIsOpen(false);
    trigger.current?.focus();
  }

  function onKeyDown(event: KeyboardEvent) {
    if (!isOpen) {
      return;
    }
    if (event.key === "Escape") {
      event.stopPropagation();
      close();
      return;
    }
    if (event.key === "Tab") {
      setIsOpen(false);
      return;
    }
    const entries = [...(box.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])];
    const at = entries.findIndex((entry) => entry === document.activeElement);
    const next = { ArrowDown: at + 1, ArrowUp: at - 1 + entries.length, Home: 0, End: entries.length - 1 }[event.key];
    if (next !== undefined) {
      event.preventDefault();
      entries[next % entries.length]?.focus();
    }
  }

  return (
    // oxlint-disable-next-line jsx-a11y/no-static-element-interactions -- the keys are for the button and items in it.
    <div className="menu" ref={box} onKeyDown={onKeyDown}>
      <IconButton
        ref={trigger}
        icon={icon}
        label={label}
        tip={isOpen ? "" : tip}
        disabled={isDisabled}
        aria-haspopup="menu"
        aria-expanded={isOpen}
        aria-controls={isOpen ? id : undefined}
        onClick={() => {
          setIsOpen((current) => !current);
        }}
      />
      {isOpen ? (
        <div id={id} role="menu" aria-label={label} className="menu-list">
          {items.map((item) => (
            <button
              key={item.label}
              type="button"
              role="menuitem"
              tabIndex={-1}
              className={item.isDestructive ? "menu-item is-destructive" : "menu-item"}
              onClick={() => {
                close();
                item.onSelect();
              }}
            >
              {typeof item.icon === "string" ? <i className={item.icon} aria-hidden="true" /> : item.icon}
              {item.label}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
