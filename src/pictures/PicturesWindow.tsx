import { useState } from 'react';

import type { KeyedShot } from '../data/belonging';
import type { Cinematic, Picture } from '../data/cinematic';
import { Button } from '../parts/Button';
import { CloseButton } from '../parts/CloseButton';
import { Icon } from '../parts/Icon';
import { LargeWindow } from '../parts/LargeWindow';
import { Photo } from '../parts/Photo';
import { ShotPicture } from '../parts/ShotPicture';
import { Window } from '../parts/Window';
import type { ListView } from '../parts/list/List';
import details from './Details.module.css';
import { PictureList } from './PictureList';
import css from './PicturesWindow.module.css';
import { Prompt } from './Prompt';
import { Refused } from './Refused';
import { chooseFiles } from './chooseFiles';
import { isEmpty, pictureOf, putInShot, removePicture, setPrompt, shotsWith } from './pictures';
import type { Uploads } from './useUploads';
import { aboutShot, factsOf, listed } from './words';

const VIEW = 'studio.pictures';

interface PicturesWindowProps {
  cinematic: Cinematic;
  /** The sample is only looked at. */
  editable: boolean;
  /** The current shot, which a picture goes into. */
  shot: KeyedShot | undefined;
  uploads: Uploads;
  /** Files from the computer are held over the window. */
  dropping: boolean;
  onChange: (next: Cinematic, written?: string) => void;
  onWritten: () => void;
  onShot: (shot: KeyedShot) => void;
  /** Goes to the next shot without a picture. */
  onNextEmpty: () => void;
  /** Missing while there is nothing to undo. */
  onUndo?: () => void;
  onClose: () => void;
}

/** All pictures of a cinematic, as agreed in issue #11. */
export function PicturesWindow(props: PicturesWindowProps) {
  const { cinematic, editable, shot, uploads, dropping, onChange, onUndo, onClose } = props;
  const { pictures = [], shots } = cinematic;
  const [view, setView] = useState<ListView>(() => (localStorage.getItem(VIEW) === 'table' ? 'table' : 'grid'));
  const [chosen, setChosen] = useState(shot?.picture);
  const [removing, setRemoving] = useState<string>();
  const picture = pictures.find(({ id }) => id === chosen);
  const asked = pictures.find(({ id }) => id === removing);
  const waiting = shots.filter((one) => isEmpty(pictures, one)).length;

  const show = (next: ListView) => {
    setView(next);
    try {
      localStorage.setItem(VIEW, next);
    } catch {
      // Only the choice of view is forgotten.
    }
  };
  const remove = ({ id }: Picture) => {
    setRemoving(undefined);
    onChange(removePicture(cinematic, id));
  };

  return (
    <>
      <LargeWindow name="Pictures" className={css.window} onClose={onClose}>
        <div className={css.top}>
          <h2>Pictures</h2>
          {editable && (
            <>
              <button
                type="button"
                className={css.undo}
                aria-label="Undo"
                title="Undo (Ctrl+Z)"
                disabled={!onUndo}
                onClick={onUndo}
              >
                <Icon name="undo" />
              </button>
              <Button
                main
                className={css.upload}
                onClick={() => chooseFiles((files) => void uploads.upload(files), true)}
              >
                <Icon name="upload" />
                Upload
              </Button>
            </>
          )}
          <CloseButton onClose={onClose} />
        </div>
        <Refused uploads={uploads} />
        <div className={css.body}>
          <PictureList
            cinematic={cinematic}
            uploads={uploads}
            view={view}
            onView={show}
            chosen={chosen}
            onChoose={setChosen}
            empty={
              editable
                ? 'No pictures yet. Upload some, or drop them here.'
                : 'The pictures of the sample are drawn, so there are none to show.'
            }
          />
          {editable && (
            <aside className={css.details} aria-label="Chosen picture">
              {picture ? (
                <Chosen
                  key={picture.id}
                  {...props}
                  picture={picture}
                  onRemove={() =>
                    shotsWith(shots, picture.id).length > 0 ? setRemoving(picture.id) : remove(picture)
                  }
                />
              ) : (
                <p className={css.quiet}>Choose a picture.</p>
              )}
              {shot && (
                <>
                  <span className={details.label}>Shot {shot.id} now</span>
                  <div className={css.now}>
                    <ShotPicture palette={shot.palette} picture={pictureOf(pictures, shot)} />
                    <span>{pictureOf(pictures, shot)?.name ?? 'No picture'}</span>
                  </div>
                </>
              )}
              {waiting > 0 && (
                <button type="button" className={css.next} onClick={props.onNextEmpty}>
                  Shots without a picture: {waiting}
                </button>
              )}
            </aside>
          )}
          {dropping && (
            <div className={css.dropping}>
              <Icon name="upload" size={40} />
              Add to Pictures
            </div>
          )}
        </div>
      </LargeWindow>
      {asked && (
        <Window title={`Remove ${asked.name}?`} onClose={() => setRemoving(undefined)}>
          <AskRemoving
            shots={shotsWith(shots, asked.id)}
            onCancel={() => setRemoving(undefined)}
            onRemove={() => remove(asked)}
          />
        </Window>
      )}
    </>
  );
}

interface ChosenProps extends PicturesWindowProps {
  picture: Picture;
  onRemove: () => void;
}

/** What can be done with one picture. */
function Chosen({ cinematic, picture, shot, uploads, onChange, onWritten, onShot, onRemove }: ChosenProps) {
  const [now] = useState(() => Date.now());
  const { id } = picture;
  const used = shotsWith(cinematic.shots, id);
  return (
    <>
      <Photo picture={picture} all className={css.large} />
      <h3 className={details.name}>{picture.name}</h3>
      <p className={details.facts}>{factsOf(picture, now)}</p>
      {shot && shot.picture !== id && (
        <Button main className={css.use} onClick={() => onChange(putInShot(cinematic, shot.key, id))}>
          Use in shot {shot.id}
        </Button>
      )}
      <div className={css.two}>
        <Button onClick={() => chooseFiles((files) => void uploads.upload(files, { replaces: id }))}>Replace</Button>
        <Button onClick={onRemove}>Remove</Button>
      </div>
      <Prompt
        picture={picture}
        onPrompt={(prompt) => onChange(setPrompt(cinematic, id, prompt), `prompt ${id}`)}
        onWritten={onWritten}
      />
      <span className={details.label}>Used in</span>
      {used.length === 0 && <p className={css.quiet}>No shot yet.</p>}
      {used.map((one) => (
        <div key={one.key} className={css.shot}>
          <button type="button" className={css.go} title={aboutShot(one)} onClick={() => onShot(one)}>
            {one.id} · {aboutShot(one)}
          </button>
          <button
            type="button"
            className={css.out}
            aria-label={`Take out of shot ${one.id}`}
            title="Take out of this shot"
            onClick={() => onChange(putInShot(cinematic, one.key, undefined))}
          >
            <Icon name="close" size={12} />
          </button>
        </div>
      ))}
    </>
  );
}

interface AskRemovingProps {
  shots: KeyedShot[];
  onCancel: () => void;
  onRemove: () => void;
}

function AskRemoving({ shots, onCancel, onRemove }: AskRemovingProps) {
  const many = shots.length > 1;
  return (
    <>
      <p className={css.question}>
        It is used in {many ? 'shots' : 'shot'} {listed(shots.map(({ id }) => id))}.{' '}
        {many ? 'They will be left without a picture.' : 'It will be left without a picture.'}
      </p>
      <div className={css.answers}>
        <Button onClick={onCancel}>Cancel</Button>
        <Button removes onClick={onRemove}>
          Remove
        </Button>
      </div>
    </>
  );
}
