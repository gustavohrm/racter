import { dialog } from "@codenhub/toaster/dialog";

import { t } from "../i18n";

/**
 * Asks the user to confirm something that deletes data, in a dialog that traps focus and returns it on close.
 *
 * @param options - The title, the message, and the label of the button that does it.
 * @returns `true` when the user confirmed, and `false` when they cancelled or dismissed it.
 */
export async function confirmDeletion(options: {
  title: string;
  message: string;
  confirmLabel: string;
}): Promise<boolean> {
  return dialog.confirm(options.message, {
    title: options.title,
    type: "error",
    confirmLabel: options.confirmLabel,
    cancelLabel: t("common.cancel"),
  });
}

/**
 * Asks the user to confirm a change that costs something but deletes nothing, such as rebuilding what a character
 * remembers, which the provider bills.
 *
 * @returns `true` when the user confirmed, and `false` when they cancelled or dismissed it.
 */
export async function confirmChange(options: {
  title: string;
  message: string;
  confirmLabel: string;
}): Promise<boolean> {
  return dialog.confirm(options.message, {
    title: options.title,
    type: "primary",
    confirmLabel: options.confirmLabel,
    cancelLabel: t("common.cancel"),
  });
}

/** Tells the user something they must read before going on, in a dialog with one button. */
export async function inform(options: { title: string; message: string }): Promise<void> {
  await dialog.alert(options.message, { title: options.title, okLabel: t("common.ok") });
}
