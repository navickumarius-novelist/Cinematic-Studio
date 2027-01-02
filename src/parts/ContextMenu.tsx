import { useEffect, useLayoutEffect, useRef, useState } from 'react';

import css from './ContextMenu.module.css';

export interface MenuItem {
  name: string;
  /** Takes something away. */
  removes?: boolean;
  /** What it is set to now. */
  hint?: string;
  /** A line above it, where another group begins. */
  apart?: boolean;
  onPick: () => void;
}

interface ContextMenuProps {
  /** Where the mouse was clicked. */
  at: { x: number; y: number };
  /** What was clicked, when that is not plain to see, with something short on its right side. */
  title?: string;
  aside?: string;
  /** More about it, a line each. */
  facts?: readonly string[];
  items: MenuItem[];
  onClose: () => void;
}

const GAP = 8;

/** What the right mouse button opens. */
export function ContextMenu({ at, title, aside, facts = [], items, onClose }: ContextMenuProps) {
  const menu = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState({ left: at.x, top: at.y });
  const close = useRef(onClose);
  useLayoutEffect(() => {
    close.current = onClose;
  });
  useLayoutEffect(() => {
    const element = menu.current!;
    const { width, height } = element.getBoundingClientRect();
    setPlace({
      left: Math.max(GAP, Math.min(at.x, window.innerWidth - width - GAP)),
      top: Math.max(GAP, Math.min(at.y, window.innerHeight - height - GAP)),
    });
    const before = document.activeElement;
    element.querySelector('button')?.focus();
    return () => {
      if (before instanceof HTMLElement && before.isConnected) before.focus({ preventScroll: true });
    };
  }, [at]);
  useEffect(() => {
    const press = ({ target }: Event) => {
      if (!(target instanceof Node) || !menu.current?.contains(target)) close.current();
    };
    const key = (event: KeyboardEvent) => {
      const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
      if (event.key !== 'Escape' && event.key !== 'Tab' && !step) return;
      // Only this, and not the window around it.
      event.preventDefault();
      event.stopPropagation();
      if (!step) return close.current();
      const buttons = [...(menu.current?.querySelectorAll('button') ?? [])];
      const now = buttons.findIndex((button) => button === document.activeElement);
      buttons[(now + step + buttons.length) % buttons.length]?.focus();
    };
    const away = () => close.current();
    window.addEventListener('pointerdown', press, true);
    window.addEventListener('keydown', key, true);
    window.addEventListener('wheel', away, true);
    window.addEventListener('blur', away);
    window.addEventListener('resize', away);
    return () => {
      window.removeEventListener('pointerdown', press, true);
      window.removeEventListener('keydown', key, true);
      window.removeEventListener('wheel', away, true);
      window.removeEventListener('blur', away);
      window.removeEventListener('resize', away);
    };
  }, []);

  return (
    <div ref={menu} className={css.menu} role="menu" style={place} onContextMenu={(event) => event.preventDefault()}>
      {title !== undefined && (
        <div className={css.about}>
          <p className={css.title}>
            <b>{title}</b>
            <span>{aside}</span>
          </p>
          {facts.map((fact) => (
            <p key={fact}>{fact}</p>
          ))}
        </div>
      )}
      {items.map(({ name, removes, hint, apart, onPick }) => (
        <button
          key={name}
          type="button"
          role="menuitem"
          className={`${removes ? css.removes : ''} ${apart ? css.apart : ''}`}
          onClick={() => {
            onClose();
            onPick();
          }}
        >
          {name}
          {hint && <span className={css.hint}>{hint}</span>}
        </button>
      ))}
    </div>
  );
}
