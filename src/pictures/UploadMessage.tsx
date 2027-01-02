import { useEffect, useLayoutEffect, useRef, useState } from 'react';

import { Icon } from '../parts/Icon';
import type { SaveState } from '../saving/studio';
import css from './UploadMessage.module.css';
import { progressOf } from './progress';
import type { Round } from './uploadDesk';
import type { Uploads } from './useUploads';

/** How long it stays once everything is done, in milliseconds. */
const STAYS = 6000;

interface UploadMessageProps {
  uploads: Uploads;
  /** Whether the cinematic itself is saved. */
  state: SaveState;
  /** False when what waits would be lost with the window. */
  safe: boolean;
}

/** How far the files from this device are, and that they are saved. It goes by itself. */
export function UploadMessage({ uploads: { arriving, seen }, state, safe }: UploadMessageProps) {
  const { round } = arriving;
  /** What was saved once is not told about again when something else is saved after it. */
  const [kept, setKept] = useState<Round>();
  const isKept = kept === round;
  if (!isKept && state === 'saved' && safe && progressOf(arriving, state)?.state !== 'busy') setKept(round);
  const progress = progressOf(arriving, isKept ? 'saved' : safe || state !== 'saved' ? state : 'failed');
  const box = useRef<HTMLDivElement>(null);
  const text = progress?.text;
  const over = progress !== undefined && progress.state !== 'busy';

  // Windows are drawn over everything else, and what comes last stands above.
  useLayoutEffect(() => {
    const element = box.current;
    if (!element || text === undefined) return;
    const raise = () => {
      if (element.matches(':popover-open')) element.hidePopover();
      element.showPopover();
    };
    raise();
    const windows = new MutationObserver((changes) => {
      if (changes.some(({ target }) => target instanceof HTMLDialogElement && target.open)) raise();
    });
    windows.observe(document.body, { subtree: true, attributeFilter: ['open'] });
    return () => {
      windows.disconnect();
      if (element.matches(':popover-open')) element.hidePopover();
    };
  }, [text]);

  const latest = useRef({ text, seen });
  useEffect(() => {
    latest.current = { text, seen };
  });
  useEffect(() => {
    if (!over) return;
    // Goes on when the screen is left, so that an old message does not come back with it.
    setTimeout(() => {
      if (latest.current.text === text) latest.current.seen(round);
    }, STAYS);
  }, [over, text, round]);

  return (
    <div ref={box} popover="manual" role="status" className={css.message}>
      {progress && (
        <>
          <span className={css.text}>
            {over && (
              <i className={progress.state === 'failed' ? css.failed : css.done}>
                <Icon name={progress.state === 'failed' ? 'warning' : 'check'} />
              </i>
            )}
            <span>{progress.text}</span>
          </span>
          {!over && (
            <span className={css.bar}>
              <i
                className={progress.part === undefined ? css.unknown : ''}
                style={progress.part === undefined ? undefined : { width: `${Math.round(progress.part * 100)}%` }}
              />
            </span>
          )}
        </>
      )}
    </div>
  );
}
