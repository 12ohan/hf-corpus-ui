import { useEffect, type RefObject } from "react";
import { currentRoute } from "./router";

/**
 * Modal focus management shared by the ⌘K palette, the Detail Inspector and the mobile navigation rail.
 *
 * While active:
 * - Tab / Shift+Tab cycle through the modal's focusable elements (only the top-most active trap acts);
 * - everything outside the modal is `inert` (each sibling on the path from the modal up to <body>, except
 *   nodes marked `data-trap-ignore`, such as a backdrop that must stay clickable). Only nodes this trap made
 *   inert are released, so stacked modals (palette over inspector) unwind correctly.
 *
 * On release, focus returns to the element that had it when the trap opened, if that element is still in the
 * document and the route has not changed. A modal opened by another one that is closing in the same commit
 * (⌘K → pick an entity → Inspector) inherits that one's opener, so focus never falls back to <body>; when
 * there is nothing to return to, focus goes to `#main`.
 */

type Focusable = HTMLElement | SVGElement;

const FOCUSABLE = [
  "a[href]",
  "button:not([disabled])",
  "input:not([disabled]):not([type=hidden])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  "summary",
  "[contenteditable=true]",
  "[tabindex]:not([tabindex='-1'])",
].join(",");

interface Trap {
  id: symbol;
  root: HTMLElement;
}
const traps: Trap[] = [];
/** Opener handed from a trap that just closed to one that opens in the same commit. */
let handoff: Focusable | null = null;

function isFocusable(el: Element | null): el is Focusable {
  return (el instanceof HTMLElement || el instanceof SVGElement) && el !== document.body && el !== document.documentElement;
}

function visible(el: Element): boolean {
  return el.getClientRects().length > 0 && getComputedStyle(el).visibility !== "hidden";
}

export function focusablesIn(root: Element): Focusable[] {
  return [...root.querySelectorAll(FOCUSABLE)].filter((el): el is Focusable => isFocusable(el) && !el.closest("[inert]") && visible(el));
}

function makeOutsideInert(root: Element): Element[] {
  const changed: Element[] = [];
  for (let node: Element | null = root; node && node !== document.body; node = node.parentElement) {
    const parent: Element | null = node.parentElement;
    if (!parent) break;
    for (const sib of parent.children) {
      if (sib === node || !(sib instanceof HTMLElement)) continue;
      if (sib.hasAttribute("data-trap-ignore") || ["SCRIPT", "STYLE", "LINK", "TEMPLATE"].includes(sib.tagName)) continue;
      if (!sib.inert) {
        sib.inert = true;
        changed.push(sib);
      }
    }
  }
  return changed;
}

let restoring = false;
/** True while a closing modal hands focus back: chart marks do not treat that as keyboard focus (no tooltip). */
export const isRestoringFocus = () => restoring;

function focusQuietly(el: Focusable) {
  restoring = true;
  try {
    el.focus({ preventScroll: true });
  } finally {
    restoring = false;
  }
}

/** Return focus to `opener`; else into the modal still open underneath; else to `#main` (never <body>). */
function restore(opener: Focusable | null, sameRoute: boolean) {
  if (opener && opener.isConnected && sameRoute) {
    focusQuietly(opener);
    if (document.activeElement === opener) return;
  }
  const under = traps[traps.length - 1];
  if (under) {
    focusQuietly(focusablesIn(under.root)[0] ?? under.root);
    return;
  }
  const main = document.getElementById("main");
  if (main) focusQuietly(main);
}

export function useFocusTrap(ref: RefObject<HTMLElement | null>, active: boolean) {
  useEffect(() => {
    const root = ref.current;
    if (!active || !root) return;
    const trap: Trap = { id: Symbol("trap"), root };
    traps.push(trap);
    const ae = document.activeElement;
    const opener = isFocusable(ae) && !root.contains(ae) ? ae : handoff?.isConnected ? handoff : null;
    const route = currentRoute();
    const inerted = makeOutsideInert(root);

    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Tab" || traps[traps.length - 1] !== trap) return;
      const els = focusablesIn(root);
      if (!els.length) {
        e.preventDefault();
        return;
      }
      const cur = document.activeElement;
      const i = els.indexOf(cur as Focusable);
      const inside = !!cur && root.contains(cur);
      // Shift+Tab from the first element (or from the modal itself) wraps to the last; Tab from the last, or
      // from anywhere outside the modal, wraps to the first. Everything in between is the browser's order.
      if (e.shiftKey ? i <= 0 : i === els.length - 1 || !inside) {
        e.preventDefault();
        (e.shiftKey ? els[els.length - 1] : els[0]).focus();
      }
    };
    document.addEventListener("keydown", onKey, true);

    // Move focus inside if the modal did not do it itself.
    const raf = requestAnimationFrame(() => {
      if (traps[traps.length - 1] === trap && !root.contains(document.activeElement)) (focusablesIn(root)[0] ?? root).focus({ preventScroll: true });
    });

    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener("keydown", onKey, true);
      traps.splice(traps.indexOf(trap), 1);
      for (const el of inerted) (el as HTMLElement).inert = false;
      handoff = opener;
      setTimeout(() => {
        if (handoff === opener) handoff = null;
      }, 0);
      restore(opener, currentRoute() === route);
    };
  }, [ref, active]);
}
