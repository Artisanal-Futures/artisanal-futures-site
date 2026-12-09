/** Open Radix dialogs/sheets, vaul drawers, and Radix popovers/menus/selects. */
export const OPEN_LAYER_SELECTOR =
  '[role="dialog"][data-state="open"], [data-radix-popper-content-wrapper]';

const EDITABLE_TAGS = new Set(["INPUT", "TEXTAREA", "SELECT"]);

export type EscapeKeyEvent = {
  key: string;
  defaultPrevented: boolean;
  target: unknown;
};

export type LayerQueryable = {
  querySelector: (selector: string) => unknown;
};

function isEditable(target: unknown): boolean {
  if (!target || typeof target !== "object") return false;
  const el = target as { tagName?: unknown; isContentEditable?: unknown };
  if (el.isContentEditable === true) return true;
  return (
    typeof el.tagName === "string" &&
    EDITABLE_TAGS.has(el.tagName.toUpperCase())
  );
}

/**
 * Whether a keydown should clear the map selection: a plain Escape that
 * nothing else handled, outside text fields, with no dialog, drawer or
 * popover open (those close on Escape themselves).
 */
export function shouldClearOnEscape(
  e: EscapeKeyEvent,
  doc: LayerQueryable,
): boolean {
  if (e.key !== "Escape" || e.defaultPrevented) return false;
  if (isEditable(e.target)) return false;
  return !doc.querySelector(OPEN_LAYER_SELECTOR);
}
