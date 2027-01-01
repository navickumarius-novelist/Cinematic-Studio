import { Icon } from '../parts/Icon';
import css from './Refused.module.css';
import type { Uploads } from './useUploads';

/** Names the files that were not taken, and why. It stays until somebody has read it. */
export function Refused({ uploads: { refused, dismiss } }: { uploads: Uploads }) {
  if (refused.length === 0) return null;
  return (
    <div className={css.refused} role="alert">
      <div className={css.files}>
        {refused.map(({ name, why }, index) => (
          <p key={index}>
            <b>{name}</b> {why}
          </p>
        ))}
      </div>
      <button type="button" className={css.dismiss} aria-label="Dismiss" onClick={dismiss}>
        <Icon name="close" size={12} />
      </button>
    </div>
  );
}
