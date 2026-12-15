import type {Menu} from "obsidian";

// Outside-click handling can dismiss a popup between pointerdown and click.
// Remember the initiating press, not a timeout that might swallow a later click.
const dismissals = new WeakSet<PointerEvent>();
const openMenus = new WeakMap<HTMLButtonElement, Menu>();

export function bindMenuButton(button: HTMLButtonElement, open: () => void,
  popover?: () => HTMLElement | null): void {
  let closing = false;
  button.addEventListener("pointerdown", event => {
    closing = event.button === 0 && (dismissals.has(event) || openMenus.has(button) || !!popover?.());
  });
  button.addEventListener("pointercancel", () => { closing = false; });
  button.addEventListener("click", event => {
    const dismissed = closing && event.detail !== 0;
    closing = false;
    const menu = openMenus.get(button);
    const picker = popover?.();
    if (menu) menu.hide();
    else if (picker) picker.hidePopover();
    else if (!dismissed) open();
  });
}

export function showButtonMenu(button: HTMLButtonElement, menu: Menu, onClose?: () => void): void {
  const doc = button.ownerDocument;
  const win = doc.defaultView;
  const remember = (event: PointerEvent) => {
    if (event.composedPath().includes(button)) dismissals.add(event);
  };
  win?.addEventListener("pointerdown", remember, true);
  openMenus.set(button, menu);
  button.setAttribute("aria-expanded", "true");
  menu.onHide(() => {
    win?.removeEventListener("pointerdown", remember, true);
    if (openMenus.get(button) === menu) {
      openMenus.delete(button);
      button.setAttribute("aria-expanded", "false");
    }
    onClose?.();
  });
  const rect = button.getBoundingClientRect();
  menu.showAtPosition({x: rect.left, y: rect.bottom}, doc);
}
