import type { ReactNode } from 'react';

import { Icon } from '../parts/Icon';
import css from './Panel.module.css';

interface PanelProps {
  title: string;
  /** Called when somebody begins to work in it: what it shows must not change under their hands. */
  onBusy: () => void;
  onClose: () => void;
  children: ReactNode;
}

/** The panel beside the picture, with what is chosen on the timeline. */
export function Panel({ title, onBusy, onClose, children }: PanelProps) {
  return (
    <section className={css.panel} aria-label={title} onFocusCapture={onBusy} onPointerDownCapture={onBusy}>
      <div className={css.top}>
        <h2>{title}</h2>
        <button type="button" className={css.close} aria-label="Close" onClick={onClose}>
          <Icon name="close" />
        </button>
      </div>
      <div className={css.content}>{children}</div>
    </section>
  );
}
