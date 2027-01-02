import { useEffect, useLayoutEffect, useRef } from 'react';

import { Icon } from '../parts/Icon';
import css from './UploadMessage.module.css';
import { progressOf } from './progress';
import type { Uploads } from './useUploads';

/** How long it stays once everything is done, in milliseconds. */
const STAYS = 6000;

/** How far the files from this device are, and that they are saved. It goes by itself. */
export function UploadMessage({ uploads }: { uploads: Uploads }) {
  const { arriving, seen } = uploads;
  const progress = progressOf(arriving);
  const box = useRef<HTMLDivElement>(null);
  const text = progress?.text;
  const over = progress !== undefined && progress.state !== 'busy';

  // Windows are drawn over everything else, and only what is opened after them stands above.
  useLayoutEffect(() => {
    const element = box.current;
    element?.hidePopover();
    if (text !== undefined) element?.showPopover();
  }, [text]);

  const end = useRef(seen);
  useEffect(() => {
    end.current = seen;
  });
  useEffect(() => {
    if (!over) return;
    const timer = setTimeout(() => end.current(), STAYS);
    return () => clearTimeout(timer);
  }, [over, text]);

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
