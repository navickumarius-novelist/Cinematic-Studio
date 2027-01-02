import { useState } from 'react';

import type { KeyedShot } from '../data/belonging';
import { type Cinematic, type Picture, lastStarted } from '../data/cinematic';
import { Button } from '../parts/Button';
import { Icon } from '../parts/Icon';
import { LargeWindow } from '../parts/LargeWindow';
import { Photo } from '../parts/Photo';
import { RoundButton } from '../parts/RoundButton';
import { ViewSwitch } from '../parts/ViewSwitch';
import details from './Details.module.css';
import css from './PhonePicture.module.css';
import { PictureList } from './PictureList';
import { Prompt } from './Prompt';
import { Refused } from './Refused';
import { chooseFiles } from './chooseFiles';
import { takeInto } from './columns';
import { pictureOf, putInShot, setPrompt, shotsWith } from './pictures';
import { useAllPictures } from './useAllPictures';
import { usePictureView } from './usePictureView';
import type { Uploads } from './useUploads';
import { aboutShot, factsOf } from './words';

interface PhonePictureProps {
  /** The `id` of the cinematic. */
  id: string;
  cinematic: Cinematic;
  shot: KeyedShot;
  uploads: Uploads;
  onChange: (next: Cinematic, written?: string) => void;
  onWritten: () => void;
  /** Missing while there is nothing to undo. */
  onUndo?: () => void;
  onClose: () => void;
}

/** The picture of one shot on a phone: choosing it, or what is known about it. */
export function PhonePicture(props: PhonePictureProps) {
  const { cinematic, shot, uploads, onChange, onWritten, onUndo, onClose } = props;
  const all = useAllPictures(props.id, cinematic);
  const [view, show] = usePictureView();
  const picture = pictureOf(cinematic.pictures, shot);
  /** The picture that another one is being chosen for. */
  const [instead, setInstead] = useState<string>();
  // The shot has another one, so this is over, also when Undo brings the first one back.
  if (instead !== undefined && picture?.id !== instead) setInstead(undefined);
  const choosing = !picture || picture.id === instead;

  const upload = () =>
    chooseFiles((files) => {
      // The list shows how far it is.
      setInstead(picture?.id);
      void uploads.upload(files, { shot: shot.key });
    });
  const choose = ([id]: string[]) => {
    const row = all.rows.find((one) => one.id === id);
    if (!row) return;
    setInstead(undefined);
    onChange(takeInto(cinematic, shot, row));
  };

  return (
    <LargeWindow name={`Picture ${shot.id}`} whole onClose={onClose}>
      <header className={css.top}>
        <button
          type="button"
          aria-label="Back"
          onClick={() => (picture && choosing ? setInstead(undefined) : onClose())}
        >
          <Icon name="back" size={16} />
        </button>
        <h1>Picture {shot.id}</h1>
        <button type="button" aria-label="Undo" disabled={!onUndo} onClick={onUndo}>
          <Icon name="undo" size={17} />
        </button>
        {choosing && (
          <ViewSwitch
            plain
            name="View"
            views={[
              { view: 'grid', icon: 'covers', label: 'Grid' },
              { view: 'table', icon: 'list', label: 'List' },
            ]}
            chosen={view}
            onChoose={show}
          />
        )}
      </header>
      <Refused uploads={uploads} />
      {choosing ? (
        <div className={css.choosing}>
          <PictureList
            cinematic={cinematic}
            all={all}
            everywhere
            uploads={uploads}
            view={view}
            compact
            chosen={picture ? [picture.id] : []}
            onChoose={choose}
            empty="No pictures yet."
          />
          <RoundButton icon="upload" label="Upload from this phone" onClick={upload} />
        </div>
      ) : (
        <Shown
          cinematic={cinematic}
          picture={picture}
          onOther={() => setInstead(picture.id)}
          onUpload={upload}
          onOut={() => onChange(putInShot(cinematic, shot.key, undefined))}
          onPrompt={(prompt) => onChange(setPrompt(cinematic, picture.id, prompt), `prompt ${picture.id}`)}
          onWritten={onWritten}
        />
      )}
    </LargeWindow>
  );
}

interface ShownProps {
  cinematic: Cinematic;
  picture: Picture;
  onOther: () => void;
  onUpload: () => void;
  onOut: () => void;
  onPrompt: (prompt: string) => void;
  onWritten: () => void;
}

function Shown({ cinematic, picture, onOther, onUpload, onOut, onPrompt, onWritten }: ShownProps) {
  const [now] = useState(() => Date.now());
  return (
    <div className={css.shown}>
      <Photo picture={picture} all large className={css.large} />
      <div className={css.details}>
        <h2 className={details.name}>{picture.name}</h2>
        <p className={details.facts}>{factsOf(picture, now)}</p>
        <div className={css.two}>
          <Button onClick={onOther}>
            <Icon name="covers" />
            Choose other
          </Button>
          <Button onClick={onUpload}>
            <Icon name="upload" />
            Upload new
          </Button>
          <Button className={css.whole} onClick={onOut}>
            <Icon name="close" size={12} />
            Take out of this shot
          </Button>
        </div>
        <Prompt picture={picture} onPrompt={onPrompt} onWritten={onWritten} />
        <span className={details.label}>Used in</span>
        {shotsWith(cinematic.shots, picture.id).map((one) => (
          <p key={one.key} className={css.shot}>
            {one.id} · {aboutShot(one, lastStarted(cinematic.chapters, one.start))}
          </p>
        ))}
      </div>
    </div>
  );
}
