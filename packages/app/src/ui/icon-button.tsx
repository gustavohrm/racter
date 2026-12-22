import { forwardRef } from "react";
import type { ButtonHTMLAttributes } from "react";

interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "aria-label"> {
  /** What the button does: its accessible name, and the tip that shows on hover and on keyboard focus. */
  label: string;
  /** The tip, when a shorter one than the name says enough beside what the button acts on. */
  tip?: string;
  /** The icon's class, such as `ic-phosphor-trash`. */
  icon: string;
}

/** A button that is an icon, with its name in a tip. */
export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  { label, tip, icon, className = "", ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type="button"
      className={`icon-btn ${className}`}
      aria-label={label}
      data-tip={tip ?? label}
      {...rest}
    >
      <i className={icon} aria-hidden="true" />
    </button>
  );
});
