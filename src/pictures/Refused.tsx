import { Button } from '../parts/Button';
import { Icon } from '../parts/Icon';
import css from './Refused.module.css';
import type { Upload } from './uploadDesk';
import type { Uploads } from './useUploads';

interface RefusedProps {
  uploads: Uploads;
  /** Those that did not upload and are seen nowhere else on this screen. */
  failed?: Upload[];
}

/** Names the files that were not taken, and why. It stays until somebody has read it. */
export function Refused({ uploads: { refused, dismiss, retry, discard }, failed = [] }: RefusedProps) {
  if (refused.length + failed.length === 0) return null;
  return (
    <div className={css.refused} role="alert">
      <div className={css.files}>
        {refused.map(({ name, why }, index) => (
          <p key={index}>
            <b>{name}</b> {why}
          </p>
        ))}
        {failed.map(({ id, name }) => (
          <p key={id}>
            <b>{name}</b> did not upload.
          </p>
        ))}
      </div>
      {failed.length > 0 && <Button onClick={() => failed.forEach(retry)}>Try again</Button>}
      <button
        type="button"
        className={css.dismiss}
        aria-label="Dismiss"
        onClick={() => {
          dismiss();
          failed.forEach(discard);
        }}
      >
        <Icon name="close" size={12} />
      </button>
    </div>
  );
}
