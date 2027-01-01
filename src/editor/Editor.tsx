import { useEffect, useMemo, useState } from 'react';

import { type Cinematic, lastStarted } from '../data/cinematic';
import { usePlayback } from '../lib/usePlayback';
import { Sidebar } from '../parts/Sidebar';
import { type Item, sameContent } from '../saving/studio';
import { useHistory } from '../saving/useHistory';
import { ChapterPanel } from './ChapterPanel';
import css from './Editor.module.css';
import { Header } from './Header';
import { Message } from './Message';
import { Player } from './Player';
import { ShotPanel } from './ShotPanel';
import { Timeline } from './Timeline';
import {
  type Changed,
  addChapter,
  addShot,
  belongings,
  describeShot,
  moveShot,
  overlapping,
  removeChapter,
  removeShot,
  renameChapter,
  scenesOf,
  setLength,
  splitChapter,
} from './shots';

/** What is open on the right: the shot at the playhead, or a chapter by its place. */
type Panel = 'shot' | { chapter: number };

/** Where somebody was when making a change. */
interface Mark {
  time: number;
  panel: Panel | undefined;
}

export function Editor({ item, safe }: { item: Item; safe: boolean }) {
  const editable = !item.sample;
  const history = useHistory<Mark>(item);
  const [panel, setPanel] = useState<Panel>();
  /** A length that is being dragged and not saved yet. */
  const [stretched, setStretched] = useState<{ shot: string; length: number }>();
  /** The shot or chapter that was just added and gets the cursor. */
  const [added, setAdded] = useState<string>();
  const [message, setMessage] = useState<{ text: string; about: Cinematic }>();

  const cinematic = useMemo(() => {
    const changed = stretched && setLength(item.data, stretched.shot, stretched.length);
    return changed?.cinematic ?? item.data;
  }, [item.data, stretched]);
  const playback = usePlayback(cinematic.duration);
  const { time, seek, pause } = playback;
  const scenes = useMemo(() => scenesOf(cinematic), [cinematic]);
  const overlaps = useMemo(() => overlapping(cinematic.lines), [cinematic]);
  const shots = useMemo(() => scenes.flatMap((scene) => scene.shots), [scenes]);

  const shot = shots.find(({ key }) => key === stretched?.shot) ?? lastStarted(shots, time);
  const chapterAt = typeof panel === 'object' && scenes[panel.chapter] ? panel.chapter : undefined;
  const shotOpen = panel !== undefined && chapterAt === undefined && shot !== undefined;

  // Undo in the message means this change, so the message goes when something else has changed.
  const said = useMemo(
    () => (message && sameContent(message.about, item.data) ? message.text : undefined),
    [message, item.data],
  );

  // Words typed just before a click have to count before the click does. Some clicks take the field away.
  useEffect(() => {
    const leave = (event: PointerEvent) => {
      const field = document.activeElement;
      if (!(field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement)) return;
      if (event.target !== field) field.blur();
    };
    window.addEventListener('pointerdown', leave, true);
    return () => window.removeEventListener('pointerdown', leave, true);
  }, []);

  const make = (next: Cinematic, written?: string) =>
    history.change(next, { time, panel }, written) !== 'refused';

  /** Makes a change and goes to the shot it is about. */
  const act = (changed: Changed | undefined, next: Panel | undefined = panel): boolean => {
    if (!changed || !make(changed.cinematic)) return false;
    const { cinematic: now, shot: key, say } = changed;
    const target = now.shots.find((one) => one.key === key);
    // The playhead stays where it is as long as that is in the shot.
    if (target && lastStarted(now.shots, time) !== target) seek(target.start, now.duration);
    setPanel(next);
    setMessage(say ? { text: say, about: now } : undefined);
    return true;
  };
  const add = (changed: Changed | undefined, chapter = false) => {
    pause();
    if (!changed) return;
    const at = scenesOf(changed.cinematic).findIndex((scene) => scene.shots.some(({ key }) => key === changed.shot));
    if (act(changed, chapter ? { chapter: at } : 'shot')) setAdded(changed.shot);
  };
  const undo = () => {
    const before = history.undo();
    if (!before) return;
    setPanel(before.mark.panel);
    seek(before.mark.time, before.cinematic.duration);
    setMessage(undefined);
  };
  /** Somebody goes to another moment, which also leaves the chosen chapter. */
  const look = (to: number) => {
    if (chapterAt !== undefined) setPanel('shot');
    seek(to);
  };
  const open = (next: Panel, to: number) => {
    pause();
    setAdded(undefined);
    setPanel(next);
    seek(to);
  };

  const close = () => setPanel(undefined);
  const chapterOf = scenes.findIndex((scene) => scene.shots.some(({ key }) => key === shot?.key));
  const scene = chapterAt === undefined ? undefined : scenes[chapterAt];

  return (
    <div className={css.editor}>
      <Sidebar inCinematic />
      <main className={css.main}>
        <Header
          item={item}
          safe={safe}
          overlaps={overlaps.size}
          onUndo={history.canUndo ? undo : undefined}
        />
        <div className={css.middle}>
          <Player cinematic={cinematic} playback={{ ...playback, seek: look }} />
          {editable && shotOpen && (
            <ShotPanel
              key={shot.key}
              shot={shot}
              chapter={chapterOf}
              scenes={scenes}
              belongings={belongings(cinematic, shot.key)}
              isNew={added === shot.key}
              onBusy={pause}
              onWords={(words) =>
                make(describeShot(item.data, shot.key, words), `${Object.keys(words)[0]} ${shot.key}`)
              }
              onWritten={history.stopWriting}
              onLength={(length) => act(setLength(item.data, shot.key, length))}
              onChapter={(chapter) =>
                act(moveShot(item.data, shot.key, { chapter, at: scenes[chapter]?.shots.length ?? 0 }))
              }
              onAdd={() => add(addShot(item.data, shot.key))}
              onSplit={() => add(splitChapter(item.data, shot.key), true)}
              onRemove={shots.length > 1 ? () => act(removeShot(item.data, shot.key)) : undefined}
              onClose={close}
            />
          )}
          {editable && scene && chapterAt !== undefined && (
            <ChapterPanel
              key={`${chapterAt} ${added}`}
              scene={scene}
              at={chapterAt}
              isNew={added === scene.shots[0]?.key}
              onBusy={pause}
              onTitle={(title) => make(renameChapter(item.data, chapterAt, title), `chapter ${chapterAt}`)}
              onWritten={history.stopWriting}
              onShot={({ start }) => open('shot', start)}
              onAdd={() => add(addShot(item.data, scene.shots.at(-1)?.key))}
              onRemove={
                scenes.length > 1 ? () => act(removeChapter(item.data, chapterAt), 'shot') : undefined
              }
              onClose={close}
            />
          )}
          {said && (
            <Message key={said} text={said} onUndo={undo} onClose={() => setMessage(undefined)} />
          )}
        </div>
        <Timeline
          cinematic={cinematic}
          scenes={scenes}
          overlaps={overlaps}
          playback={{ ...playback, seek: look }}
          editable={editable}
          shot={chapterAt === undefined ? shot?.key : undefined}
          chapter={chapterAt}
          stretched={stretched?.shot}
          onShot={(to) => open('shot', to)}
          onChapter={(at) => open({ chapter: at }, scenes[at]?.start ?? 0)}
          onAddShot={() => add(addShot(item.data, shot?.key))}
          onAddChapter={() => add(addChapter(item.data, shot?.key), true)}
          onDragStart={pause}
          onMove={(key, place) => act(moveShot(item.data, key, place), panel && 'shot')}
          onStretch={(key, length) => setStretched(length === undefined ? undefined : { shot: key, length })}
          onLength={(key, length) => act(setLength(item.data, key, length), panel && 'shot')}
        />
      </main>
    </div>
  );
}
