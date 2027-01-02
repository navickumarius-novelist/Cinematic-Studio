import { useEffect, useRef } from 'react';

import { Icon } from '../parts/Icon';
import css from './Message.module.css';

/** How long a message stays, in milliseconds. */
const STAYS = 7000;

interface MessageProps {
  text: string;
  /** Missing where nothing was changed. */
  onUndo?: () => void;
  onClose: () => void;
}

/** Says what was just taken away, with a way back, or what could not be done. It goes by itself. */
export function Message({ text, onUndo, onClose }: MessageProps) {
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });
  useEffect(() => {
    const timer = setTimeout(() => close.current(), STAYS);
    return () => clearTimeout(timer);
  }, []);

  return (
    <div className={css.message} role="status">
      <span className={css.text}>{text}</span>
      {onUndo && (
        <button type="button" className={css.undo} onClick={onUndo}>
          Undo
        </button>
      )}
      <button type="button" className={css.close} aria-label="Dismiss" onClick={onClose}>
        <Icon name="close" size={12} />
      </button>
    </div>
  );
}
