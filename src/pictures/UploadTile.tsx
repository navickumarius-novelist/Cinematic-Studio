import { Button } from '../parts/Button';
import type { ListView } from '../parts/list/List';
import css from './UploadTile.module.css';
import type { Uploads } from './useUploads';

interface UploadTilesProps {
  uploads: Uploads;
  view: ListView;
  /** As the rows of a phone. */
  compact?: boolean;
}

/** The pictures on their way, before those that are there. */
export function UploadTiles({ uploads: { uploads, retry, discard }, view, compact = false }: UploadTilesProps) {
  const row = compact ? css.slim : css.row;
  return uploads.map((upload) => {
    const percent = Math.round(upload.progress * 100);
    const again = (
      <Button key="again" onClick={() => retry(upload)}>
        Try again
      </Button>
    );
    return (
      <div key={upload.id} className={view === 'table' ? row : css.tile}>
        <div className={css.picture}>
          <img src={upload.preview} alt="" draggable={false} />
          {upload.failed && view === 'grid' && again}
          {!upload.failed && (
            <span className={css.bar}>
              <i style={{ width: `${percent}%` }} />
            </span>
          )}
        </div>
        <span className={css.name}>{upload.name}</span>
        <span className={css.note}>
          {upload.failed ? <span className={css.failed}>Did not upload</span> : `Uploading, ${percent}%`}
          {upload.failed && (
            <button type="button" onClick={() => discard(upload)}>
              Dismiss
            </button>
          )}
        </span>
        {upload.failed && view === 'table' && again}
      </div>
    );
  });
}
