import { Button } from '../parts/Button';
import { Icon } from '../parts/Icon';
import css from './OverPicture.module.css';
import type { Upload } from './useUploads';

/** What stands over the big picture when there is something to do or to wait for. */

interface EmptyShotProps {
  /** Its number: "02C". */
  shot: string;
  onUpload: () => void;
  onChoose: () => void;
}

export function EmptyShot({ shot, onUpload, onChoose }: EmptyShotProps) {
  return (
    <div className={css.over}>
      <Icon name="pictures" size={40} />
      <h2>Shot {shot} has no picture</h2>
      <div className={css.buttons}>
        <Button main className={css.main} onClick={onUpload}>
          <Icon name="upload" />
          Upload
        </Button>
        <Button className={css.outlined} onClick={onChoose}>
          <Icon name="covers" />
          Choose from pictures
        </Button>
      </div>
      <p className={css.hint}>or drop one here</p>
    </div>
  );
}

interface DropHereProps {
  /** The number of the shot where they would land. */
  shot: string | undefined;
  several: boolean;
  /** The picture stays visible under it. */
  through: boolean;
}

/** While files from the computer are held over the editor. */
export function DropHere({ shot, several, through }: DropHereProps) {
  const only = several || shot === undefined;
  return (
    <div className={`${css.over} ${through ? css.through : ''}`}>
      <Icon name="upload" size={40} />
      <h2>{only ? 'Add to Pictures' : `Use in shot ${shot}`}</h2>
      {!only && <p>Or drop it on any shot in the timeline</p>}
    </div>
  );
}

interface UploadingProps {
  upload: Upload;
  onRetry: () => void;
  onDiscard: () => void;
}

/** A picture on its way into the shot that is shown. */
export function Uploading({ upload: { preview, progress, failed }, onRetry, onDiscard }: UploadingProps) {
  const percent = Math.round(progress * 100);
  return (
    <div className={css.over}>
      <img src={preview} alt="" className={css.preview} />
      <h2 role="status">{failed ? 'Did not upload' : `Uploading, ${percent}%`}</h2>
      {failed ? (
        <div className={css.buttons}>
          <Button main className={css.main} onClick={onRetry}>
            Try again
          </Button>
          <Button className={css.outlined} onClick={onDiscard}>
            Dismiss
          </Button>
        </div>
      ) : (
        <div className={css.bar}>
          <i style={{ width: `${percent}%` }} />
        </div>
      )}
    </div>
  );
}
