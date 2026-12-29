import { useEffect, type RefObject } from 'react';
/** Closes a panel that is fixed to the window once its button moves away from it. Scrolling inside the panel is fine. */
export function useAnchored(open: boolean, button: RefObject<HTMLElement | null>, panel: RefObject<HTMLElement | null>) {
  useEffect(() => {
    if (!open) return;
    const start = button.current?.getBoundingClientRect();
    const hide = () => panel.current?.hidePopover();
    const scroll = (e: Event) => {
      if (e.target instanceof Node && panel.current?.contains(e.target)) return;
      // A scroll from before the panel opened can still arrive. The button is already in place then.
      const now = button.current?.getBoundingClientRect();
      if (!start || !now || now.top !== start.top || now.left !== start.left) hide();
    };
    addEventListener('scroll', scroll, true); addEventListener('resize', hide);
    return () => { removeEventListener('scroll', scroll, true); removeEventListener('resize', hide); };
  }, [open, button, panel]);
}
