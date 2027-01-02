import { useState } from 'react';

import type { KeyedShot } from '../data/belonging';
import type { Cinematic } from '../data/cinematic';
import { Button } from '../parts/Button';
import { CloseButton } from '../parts/CloseButton';
import type { MenuItem } from '../parts/ContextMenu';
import { Icon } from '../parts/Icon';
import { LargeWindow } from '../parts/LargeWindow';
import { Photo } from '../parts/Photo';
import { ShotPicture } from '../parts/ShotPicture';
import { Window } from '../parts/Window';
import type { ListView } from '../parts/list/List';
import details from './Details.module.css';
import { PictureList } from './PictureList';
import css from './PicturesWindow.module.css';
import { ClashWindow } from './ClashWindow';
import { Prompt } from './Prompt';
import { Refused } from './Refused';
import { chooseFiles } from './chooseFiles';
import { type Used, takeInto } from './columns';
import { isEmpty, pictureOf, putInShot, removePictures, setPrompt, shotsWith, shotsWithAny } from './pictures';
import { useAllPictures } from './useAllPictures';
import type { Uploads } from './useUploads';
import { aboutShot, factsOf, listed } from './words';

const VIEW = 'studio.pictures';
const NONE: Used[] = [];

interface PicturesWindowProps {
  /** The `id` of the cinematic. */
  id: string;
  cinematic: Cinematic;
  /** The sample is only looked at. */
  editable: boolean;
  /** The current shot, which a picture goes into. */
  shot: KeyedShot | undefined;
  /** Opens with the pictures of every cinematic, to choose one of them. */
  everywhere: boolean;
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
  const all = useAllPictures(props.id, cinematic);
  const [chosen, setChosen] = useState<string[]>(() => (shot?.picture === undefined ? [] : [shot.picture]));
  const [removing, setRemoving] = useState<string[]>([]);
  const rows = all.rows.filter(({ id }) => chosen.includes(id));
  const [row] = rows;
  const asked = pictures.filter(({ id }) => removing.includes(id));
  const waiting = shots.filter((one) => isEmpty(pictures, one)).length;

  const show = (next: ListView) => {
    setView(next);
    try {
      localStorage.setItem(VIEW, next);
    } catch {
      // Only the choice of view is forgotten.
    }
  };
  const ownOf = (ids: readonly string[]) => pictures.filter(({ id }) => ids.includes(id)).map(({ id }) => id);
  const remove = (ids: string[]) => {
    setRemoving([]);
    onChange(removePictures(cinematic, ids));
  };
  /** Only those of this cinematic can be. */
  const askRemoving = (ids: readonly string[]) => setRemoving(ownOf(ids));
  const putInto = (picture: Used) => {
    if (!shot) return;
    const next = takeInto(cinematic, shot, picture);
    onChange(next);
    // One of another cinematic is a picture of this one from now on.
    const now = next.shots.find(({ key }) => key === shot.key)?.picture;
    if (now !== undefined) setChosen([now]);
  };
  const menu = (ids: string[]): MenuItem[] => {
    const one = ids.length === 1 ? all.rows.find(({ id }) => id === ids[0]) : undefined;
    const own = ownOf(ids).length;
    return [
      ...(one && shot && shot.picture !== one.id ? [{ name: `Use in shot ${shot.id}`, onPick: () => putInto(one) }] : []),
      ...(own > 0
        ? [{ name: own > 1 ? `Remove ${own} pictures` : 'Remove', removes: true, onPick: () => askRemoving(ids) }]
        : []),
    ];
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
            // The sample has nothing to put them into.
            all={editable ? all : { ...all, rows: NONE }}
            everywhere={props.everywhere}
            uploads={uploads}
            view={view}
            onView={show}
            chosen={chosen}
            onChoose={setChosen}
            several
            menu={editable ? menu : undefined}
            empty={
              editable
                ? 'No pictures yet. Upload some, or drop them here.'
                : 'The pictures of the sample are drawn, so there are none to show.'
            }
          />
          {editable && (
            <aside className={css.details} aria-label="Chosen picture">
              {rows.length > 1 && <Several rows={rows} onRemove={() => askRemoving(chosen)} />}
              {rows.length === 1 && row && (
                <Chosen
                  key={row.id}
                  {...props}
                  picture={row}
                  names={all.names}
                  onUse={() => putInto(row)}
                  onRemove={() => askRemoving([row.id])}
                />
              )}
              {rows.length === 0 && <p className={css.quiet}>Choose a picture.</p>}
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
      <ClashWindow cinematic={cinematic} uploads={uploads} />
      {asked[0] && (
        <Window
          title={asked.length > 1 ? `Remove ${asked.length} pictures?` : `Remove ${asked[0].name}?`}
          onClose={() => setRemoving([])}
        >
          <AskRemoving
            several={asked.length > 1}
            shots={shotsWithAny(shots, removing)}
            onCancel={() => setRemoving([])}
            onRemove={() => remove(removing)}
          />
        </Window>
      )}
    </>
  );
}

/** What can be done with several pictures at once. */
function Several({ rows, onRemove }: { rows: Used[]; onRemove: () => void }) {
  const own = rows.filter((row) => row.own).length;
  return (
    <>
      <h3 className={`${details.name} ${css.first}`}>{rows.length} pictures chosen</h3>
      {own < rows.length && (
        <p className={css.quiet}>
          {own === 0 ? 'They are' : `${rows.length - own} of them ${rows.length - own > 1 ? 'are' : 'is'}`} in other
          cinematics, and can only be removed there.
        </p>
      )}
      {own > 0 && (
        <Button removes className={css.use} onClick={onRemove}>
          Remove {own === 1 ? '1 picture' : `${own} pictures`}
        </Button>
      )}
    </>
  );
}

interface ChosenProps extends PicturesWindowProps {
  picture: Used;
  /** The names of all cinematics, by their `id`. */
  names: ReadonlyMap<string, string>;
  onUse: () => void;
  onRemove: () => void;
}

/** What can be done with one picture. */
function Chosen(props: ChosenProps) {
  const { cinematic, picture, names, shot, uploads, onChange, onWritten, onShot, onUse, onRemove } = props;
  const [now] = useState(() => Date.now());
  const { id, own, cinematics } = picture;
  const used = shotsWith(cinematic.shots, id);
  return (
    <>
      <Photo picture={picture} all className={css.large} />
      <h3 className={details.name}>{picture.name}</h3>
      <p className={details.facts}>{factsOf(picture, now)}</p>
      {shot && shot.picture !== id && (
        <Button main className={css.use} onClick={onUse}>
          Use in shot {shot.id}
        </Button>
      )}
      {own && (
        <div className={css.two}>
          <Button onClick={() => chooseFiles((files) => void uploads.upload(files, { replaces: id }))}>Replace</Button>
          <Button removes onClick={onRemove}>
            Remove
          </Button>
        </div>
      )}
      {(own || picture.prompt) && (
        <Prompt
          picture={picture}
          onPrompt={own ? (prompt) => onChange(setPrompt(cinematic, id, prompt), `prompt ${id}`) : undefined}
          onWritten={onWritten}
        />
      )}
      {!own && (
        <>
          <span className={details.label}>In other cinematics</span>
          {cinematics.map((one) => (
            <p key={one} className={css.quiet}>
              {names.get(one)}
            </p>
          ))}
        </>
      )}
      {own && <span className={details.label}>Used in</span>}
      {own && used.length === 0 && <p className={css.quiet}>No shot yet.</p>}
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
  /** Several pictures, and some or all of them may not be used. */
  several: boolean;
  shots: KeyedShot[];
  onCancel: () => void;
  onRemove: () => void;
}

function AskRemoving({ several, shots, onCancel, onRemove }: AskRemovingProps) {
  const many = shots.length > 1;
  const names = listed(shots.map(({ id }) => id));
  return (
    <>
      <p className={css.question}>
        {shots.length === 0
          ? `No shot uses ${several ? 'them' : 'it'}.`
          : several
          ? `${many ? 'Shots' : 'Shot'} ${names} will be left without a picture.`
          : `It is used in ${many ? 'shots' : 'shot'} ${names}. ${many ? 'They' : 'It'} will be left without a picture.`}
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
