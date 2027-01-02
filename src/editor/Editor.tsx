import { useEffect, useMemo, useRef, useState } from 'react';

import { type Cinematic, lastStarted } from '../data/cinematic';
import { useUndoKey } from '../lib/undoKey';
import { usePlayKey } from '../lib/playKey';
import { usePlayback } from '../lib/usePlayback';
import { ClashWindow } from '../pictures/ClashWindow';
import { DropHere, EmptyShot, Uploading } from '../pictures/OverPicture';
import { PicturesWindow } from '../pictures/PicturesWindow';
import { Refused } from '../pictures/Refused';
import { UploadMessage } from '../pictures/UploadMessage';
import { chooseFiles } from '../pictures/chooseFiles';
import { isEmpty, nextEmpty } from '../pictures/pictures';
import { useFileDrop } from '../pictures/useFileDrop';
import { useUploads } from '../pictures/useUploads';
import { keepsCursor } from '../script/OpenRow';
import { SpeakerWindow } from '../script/SpeakerWindow';
import { ScriptWindow, type ScriptView } from '../script/ScriptWindow';
import { addLineAt, setSpeaker, setText } from '../script/edit';
import { listEntries, toScript } from '../script/script';
import { useEditing } from '../script/useEditing';
import { FreeMenu, SoundMenu } from '../sounds/SoundMenu';
import { type Arranged, type Drag, dragSound, duplicateSound, nudgeSound } from '../sounds/arrange';
import {
  type SoundKind,
  type Target,
  cuesOf,
  entryOf,
  goalAt,
  goalOf,
  lengthOf,
  removeSound,
  targetAt,
  targetOfEntry,
} from '../sounds/sounds';
import { type SoundMenuAt, useChosenSound } from '../sounds/useChosenSound';
import { useNudgeKeys } from '../sounds/useNudgeKeys';
import { Sidebar } from '../parts/Sidebar';
import { type Item, sameContent } from '../saving/studio';
import { useHistory } from '../saving/useHistory';
import { ChapterPanel } from './ChapterPanel';
import css from './Editor.module.css';
import { Header } from './Header';
import { Message } from './Message';
import { Player } from './Player';
import { ShotPanel } from './ShotPanel';
import { type ClickedSound, Timeline } from './Timeline';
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

/** What is open: the shot at the playhead, the chapter that begins with this shot, or the script. */
type Panel = 'shot' | 'script' | { chapter: string };

const SCRIPT_VIEW = 'studio.script';

/** Where somebody was when making a change. */
interface Mark {
  time: number;
  panel: Panel | undefined;
}

export function Editor({ item, safe }: { item: Item; safe: boolean }) {
  const editable = !item.sample;
  const history = useHistory<Mark>(item);
  const [panel, setPanel] = useState<Panel>();
  const [scriptView, setScriptView] = useState<ScriptView>(() =>
    localStorage.getItem(SCRIPT_VIEW) === 'middle' ? 'middle' : 'beside',
  );
  const [picturesOpen, setPicturesOpen] = useState<'here' | 'everywhere'>();
  /** A length that is being dragged and not saved yet. */
  const [stretched, setStretched] = useState<{ shot: string; length: number }>();
  /** The shot or chapter that was just added and gets the cursor. */
  const [added, setAdded] = useState<string>();
  const [message, setMessage] = useState<{ text: string; about: Cinematic; count: number; undo: boolean }>();
  const sound = useChosenSound(item.data);
  /** The menu of a free place on the timeline. */
  const [free, setFree] = useState<{ kind: SoundKind; at: SoundMenuAt }>();

  /** What is being done to the chosen sound with the mouse, and not saved yet. */
  const [dragged, setDragged] = useState<Drag>();
  const arranged = useMemo(
    () => (dragged && sound.target ? dragSound(item.data, sound.target, dragged) : undefined),
    [item.data, sound.target, dragged],
  );

  const cinematic = useMemo(() => {
    const changed = stretched && setLength(item.data, stretched.shot, stretched.length);
    return (changed ?? arranged)?.cinematic ?? item.data;
  }, [item.data, stretched, arranged]);
  const cues = useMemo(() => cuesOf(cinematic), [cinematic]);
  const playback = usePlayback(cinematic.duration, cues);
  const { time, seek, pause, toggle } = playback;
  const scenes = useMemo(() => scenesOf(cinematic), [cinematic]);
  const overlaps = useMemo(() => overlapping(cinematic.lines), [cinematic]);
  const shots = useMemo(() => scenes.flatMap((scene) => scene.shots), [scenes]);

  const shot = shots.find(({ key }) => key === stretched?.shot) ?? lastStarted(shots, time);
  const chosen = typeof panel === 'object' ? panel.chapter : undefined;
  const scene = scenes.find((one) => chosen !== undefined && one.shots[0]?.key === chosen);
  const chapterAt = scene && scenes.indexOf(scene);
  const scriptOpen = panel === 'script';
  const shotOpen = panel !== undefined && !scriptOpen && chapterAt === undefined && shot !== undefined;

  // Undo in the message means this change, so the message goes when something else has changed.
  const said = useMemo(
    () => (message && sameContent(message.about, item.data) ? message : undefined),
    [message, item.data],
  );

  // Words typed just before a click have to count before the click does. Some clicks take the field away.
  useEffect(() => {
    const leave = (event: PointerEvent) => {
      const field = document.activeElement;
      if (!(field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement)) return;
      if (event.target !== field && !keepsCursor(event.target)) field.blur();
    };
    window.addEventListener('pointerdown', leave, true);
    return () => window.removeEventListener('pointerdown', leave, true);
  }, []);

  const mark = { time, panel };
  const script = useEditing(item.data, history, mark);
  /** The chosen row of the script gives way to the moment that somebody goes to. */
  const leaveRow = () => script.setOpen(undefined);
  const tell = (text: string, about: Cinematic, undo = true) =>
    setMessage((last) => ({ text, about, undo, count: (last?.count ?? 0) + 1 }));
  /** The script stays open beside the timeline, and only goes along with it. */
  const openPanel = (next: Panel | undefined) => setPanel(scriptOpen ? 'script' : next);

  const make = (next: Cinematic, written?: string, keep?: (before: Cinematic) => Cinematic) =>
    history.change(next, mark, written, keep) !== 'refused';

  /** Makes a change and goes to the shot it is about. */
  const act = (changed: Changed | undefined, next: Panel | undefined = panel): boolean => {
    if (!changed || !make(changed.cinematic)) return false;
    const { cinematic: now, shot: key, say } = changed;
    const target = now.shots.find((one) => one.key === key);
    // The playhead stays where it is as long as that is in the shot.
    if (target && lastStarted(now.shots, time) !== target) seek(target.start, now.duration);
    leaveRow();
    openPanel(next);
    sound.choose(undefined);
    if (say) tell(say, now);
    else setMessage(undefined);
    return true;
  };
  const add = (changed: Changed | undefined, chapter = false) => {
    pause();
    if (!changed) return;
    // A new chapter begins with the shot it was added for.
    if (act(changed, chapter ? { chapter: changed.shot } : 'shot')) setAdded(changed.shot);
  };
  const undo = () => {
    const before = history.undo();
    if (!before) return;
    setAdded(undefined);
    leaveRow();
    // The script opens and closes only when somebody does that.
    if (!scriptOpen && before.mark.panel !== 'script') setPanel(before.mark.panel);
    seek(before.mark.time, before.cinematic.duration);
    setMessage(undefined);
  };
  useUndoKey(history.canUndo ? undo : undefined);
  /** Somebody goes to another moment, which also leaves the chosen chapter. */
  const look = (to: number) => {
    setAdded(undefined);
    leaveRow();
    sound.choose(undefined);
    if (chapterAt !== undefined) setPanel('shot');
    seek(to);
  };
  const open = (next: Panel, to: number) => {
    pause();
    setAdded(undefined);
    leaveRow();
    openPanel(next);
    sound.choose(undefined);
    seek(to);
  };

  /** The playhead can come back to a shot that was just added, which then must not take the cursor. */
  const play = () => {
    setAdded(undefined);
    leaveRow();
    toggle();
  };
  const controls = { ...playback, seek: look, toggle: play };
  usePlayKey(shots.length > 0 && !picturesOpen && !sound.menu && !free && !dragged && !stretched ? play : undefined);

  const close = () => {
    leaveRow();
    setPanel(undefined);
  };
  const openScript = () => {
    setAdded(undefined);
    setPanel('script');
  };
  const showScript = (view: ScriptView) => {
    setScriptView(view);
    try {
      localStorage.setItem(SCRIPT_VIEW, view);
    } catch {
      // Without room to remember it, it only lasts until the cinematic is closed.
    }
  };
  const goToRow = (now: Cinematic, at: number) => {
    const row = listEntries(toScript(now))[at];
    pause();
    if (row) seek(row.item.start, now.duration);
  };
  /** Goes to a shot without leaving the one that is already there. */
  const visit = (target: { key?: string; start: number }) => {
    pause();
    if (target.key !== shot?.key) look(target.start);
  };

  const openPictures = (from: 'here' | 'everywhere' = 'here') => {
    pause();
    setPicturesOpen((now) => now ?? from);
  };

  const uploads = useUploads(item.id, item.data, make);

  /** Everything about a sound is on the timeline, so the panel of a shot or chapter closes. */
  const holdSound = (target: Target | undefined, more?: { writing?: boolean; menu?: SoundMenuAt }, now = item.data) => {
    pause();
    setAdded(undefined);
    leaveRow();
    openPanel(undefined);
    sound.choose(target, more, now);
  };
  /** The playhead goes along, so that the sound is the one that is heard next. */
  const chooseSound = (target: Target | undefined, more?: { writing?: boolean; menu?: SoundMenuAt }, now = item.data) => {
    if (!target) return;
    holdSound(target, more, now);
    const { start } = target.item;
    if (time < start || time >= start + lengthOf(now, target)) seek(start, now.duration);
  };
  const clickSound = ({ kind, at }: ClickedSound, more?: { writing?: boolean; menu?: SoundMenuAt }) =>
    chooseSound(targetAt(item.data, kind, at), more);
  const uploadSound = (on: Target) => chooseFiles((files) => void uploads.upload(files, { sound: goalOf(on) }), false, 'sound');
  const addSound = (kind: SoundKind, time: number) => {
    pause();
    if (kind === 'line') {
      // A line stands under a shot, so the first one brings its own.
      const ready = shots.length > 0 ? item.data : addShot(item.data, undefined)?.cinematic;
      const line = ready && addLineAt(ready, time);
      if (line?.at === undefined || !make(line.cinematic)) return;
      chooseSound(targetOfEntry(line.cinematic, line.at), { writing: true }, line.cinematic);
      return;
    }
    const goal = goalAt(item.data, kind, time);
    if (!goal) {
      const name = kind === 'music' ? 'Music' : 'Ambience';
      return tell(`${name} begins here already. Replace it, or choose another place.`, item.data, false);
    }
    chooseFiles((files) => void uploads.upload(files, { sound: goal }), false, 'sound');
  };
  const writeSound = (words: string) => {
    const { target } = sound;
    const edited = target && setText(item.data, entryOf(item.data, target), words);
    if (edited) make(edited.cinematic, `words ${target.kind} ${target.at}`);
  };
  const takeSound = (target: Target) => {
    const next = removeSound(item.data, target);
    if (!make(next)) return;
    const name = 'name' in target.item && target.item.name ? `“${target.item.name}”` : 'The sound';
    tell(target.kind === 'line' ? 'Voice removed. The line stays in the script.' : `${name} removed.`, next);
  };
  const dropSound = ({ kind, at }: ClickedSound, drag: Drag) => {
    setDragged(undefined);
    // A very quick one ends before anything was drawn with it chosen.
    const target = dragged ? sound.target : targetAt(item.data, kind, at);
    keepArranged(target && dragSound(item.data, target, drag));
  };
  /** Saves where a sound is by now. It stays chosen, and the playhead stays where it was. */
  const keepArranged = (next: Arranged | undefined, written?: string) => {
    if (!next || !make(next.cinematic, written)) return;
    setMessage(undefined);
    sound.choose(next.target, {}, next.cinematic);
  };
  /** How all was before the sound was moved step by step, and how each step left it, also for after an Undo. */
  const steps = useRef<{ before: Arranged; after: Arranged[] }>(undefined);
  useNudgeKeys(
    editable && sound.target && !sound.writing && !sound.menu && !free && !dragged && !picturesOpen
      ? {
          onNudge: (direction) => {
            pause();
            leaveRow();
            const target = sound.target!;
            const goesOn = steps.current?.after.some(
              (step) =>
                step.target.kind === target.kind &&
                step.target.at === target.at &&
                step.target.item.start === target.item.start &&
                sameContent(step.cinematic, item.data),
            );
            const run = goesOn ? steps.current! : { before: { cinematic: item.data, target }, after: [] };
            const next = nudgeSound(target, direction, run.before);
            if (next) steps.current = { ...run, after: [...run.after, next] };
            keepArranged(next, 'nudge');
          },
          // A key held down is one step of Undo.
          onDone: history.stopWriting,
        }
      : undefined,
  );
  const silent = item.data.sounds?.filter(({ file }) => playback.silent.includes(file)) ?? [];
  const filesOver = useFileDrop(
    editable
      ? (files, landing) => {
          const on = landing === 'here' ? shot : shots.find(({ key }) => key === landing?.shot);
          // Several only go into Pictures, because nobody said which one is for the shot.
          if (files.length > 1 || picturesOpen || !on) {
            // Opened, so that it is seen where they went.
            openPictures();
            return void uploads.upload(files);
          }
          visit(on);
          void uploads.upload(files, { shot: on.key });
        }
      : undefined,
  );
  const landing = filesOver?.several || picturesOpen ? undefined : filesOver?.landing;
  // Not when the shot was given another picture meanwhile, which then stays.
  const arriving = uploads.uploads.find(
    (one) => one.shot !== undefined && one.shot === shot?.key && one.was === shot.picture,
  );
  const overPicture = () => {
    if (!editable || playback.playing) return undefined;
    if (filesOver) {
      const on = landing === 'here' ? shot : shots.find(({ key }) => key === landing?.shot);
      const through = shot !== undefined && !isEmpty(cinematic.pictures, shot);
      return <DropHere shot={on?.id} several={filesOver.several} through={through} />;
    }
    if (!shot) return undefined;
    if (arriving) {
      return (
        <Uploading
          upload={arriving}
          onRetry={() => uploads.retry(arriving)}
          onDiscard={() => uploads.discard(arriving)}
        />
      );
    }
    if (!isEmpty(cinematic.pictures, shot)) return undefined;
    return (
      <EmptyShot
        shot={shot.id}
        onUpload={() => chooseFiles((files) => void uploads.upload(files, { shot: shot.key }))}
        onChoose={() => openPictures('everywhere')}
      />
    );
  };

  const chapterOf = scenes.findIndex((scene) => scene.shots.some(({ key }) => key === shot?.key));

  return (
    <div className={css.editor}>
      <Sidebar
        inCinematic
        script={{ open: scriptOpen && !picturesOpen, onOpen: openScript }}
        pictures={{ open: picturesOpen !== undefined, onOpen: () => openPictures() }}
      />
      <main className={css.main}>
        <Header
          item={item}
          safe={safe}
          overlaps={overlaps.size}
          onUndo={history.canUndo ? undo : undefined}
          covered={picturesOpen !== undefined || (scriptOpen && scriptView === 'middle')}
          onDetails={make}
        />
        {!picturesOpen && (
          <Refused
            uploads={uploads}
            failed={[...uploads.uploads.filter((one) => one.failed && one !== arriving), ...uploads.failedSounds]}
          />
        )}
        <div className={css.middle}>
          <Player
            cinematic={cinematic}
            playback={controls}
            over={overPicture()}
            landing={landing === 'here' && shot !== undefined}
          />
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
              key={`${chosen} ${added}`}
              scene={scene}
              at={chapterAt}
              isNew={added === scene.shots[0]?.key}
              onBusy={pause}
              onTitle={(title) => make(renameChapter(item.data, chapterAt, title), `chapter ${chosen}`)}
              onWritten={history.stopWriting}
              onShot={({ start }) => open('shot', start)}
              onAdd={() => add(addShot(item.data, scene.shots.at(-1)?.key))}
              onRemove={
                scenes.length > 1 ? () => act(removeChapter(item.data, chapterAt), 'shot') : undefined
              }
              onClose={close}
            />
          )}
          {scriptOpen && (
            <ScriptWindow
              cinematic={item.data}
              editable={editable}
              editing={script}
              view={scriptView}
              onView={showScript}
              time={time}
              playing={playback.playing}
              onGo={goToRow}
              onSeek={look}
              onUndo={history.canUndo ? undo : undefined}
              onClose={close}
            />
          )}
          {said && (
            <Message
              key={said.count}
              text={said.text}
              onUndo={said.undo ? undo : undefined}
              onClose={() => setMessage(undefined)}
            />
          )}
          {silent[0] && !said && (
            <Message
              key={silent.length}
              text={
                silent.length === 1
                  ? `${silent[0].name} could not be loaded, so it is silent.`
                  : `${silent.length} sounds could not be loaded, so they are silent.`
              }
              onClose={playback.heardOf}
            />
          )}
        </div>
        <Timeline
          cinematic={cinematic}
          scenes={scenes}
          overlaps={overlaps}
          playback={controls}
          editable={editable}
          shot={chapterAt === undefined ? shot?.key : undefined}
          chapter={chapterAt}
          stretched={stretched?.shot}
          dropOn={landing === 'here' ? shot?.key : landing?.shot}
          onShot={(to) => open('shot', to)}
          onChapter={(at) => {
            const first = scenes[at]?.shots[0];
            if (first) open({ chapter: first.key }, first.start);
          }}
          onAddShot={() => add(addShot(item.data, shot?.key))}
          onAddChapter={() => add(addChapter(item.data, shot?.key), true)}
          onDragStart={pause}
          onMove={(key, place) => act(moveShot(item.data, key, place), panel && 'shot')}
          onStretch={(key, length) => setStretched(length === undefined ? undefined : { shot: key, length })}
          onLength={(key, length) => act(setLength(item.data, key, length), panel && 'shot')}
          sound={arranged?.target ?? sound.target}
          dragged={sound.target && dragged}
          onSoundHold={({ kind, at }) => holdSound(targetAt(item.data, kind, at))}
          onSoundDrag={setDragged}
          onSoundDrop={dropSound}
          writing={sound.writing}
          onSound={(clicked, menu) => clickSound(clicked, { menu })}
          onWrite={(clicked) => clickSound(clicked, { writing: true })}
          onWords={writeSound}
          onWritten={() => {
            sound.write(false);
            history.stopWriting();
          }}
          onFree={(kind, at) => {
            pause();
            setFree({ kind, at });
          }}
          onAddSound={(kind) => addSound(kind, time)}
        />
        {free && (
          <FreeMenu {...free} onAdd={() => addSound(free.kind, free.at.time)} onClose={() => setFree(undefined)} />
        )}
        {sound.target && sound.menu && (
          <SoundMenu
            cinematic={item.data}
            target={sound.target}
            at={sound.menu}
            onPlay={() => {
              const { start } = sound.target!.item;
              playback.playPart(start, start + lengthOf(item.data, sound.target!));
            }}
            onUpload={() => uploadSound(sound.target!)}
            onSpeaker={() => sound.ask(true)}
            onWrite={() => sound.write(true)}
            onRemove={() => takeSound(sound.target!)}
            onDuplicate={() => {
              const next = duplicateSound(item.data, sound.target!);
              if (next) keepArranged(next);
              else tell('There is no room for another one behind this. Trim it, or move what comes next.', item.data, false);
            }}
            onArranged={keepArranged}
            onClose={sound.closeMenu}
          />
        )}
        {sound.asking && sound.target && 'speaker' in sound.target.item && (
          <SpeakerWindow
            lines={item.data.lines}
            speaker={sound.target.item.speaker}
            onPick={(speaker) => {
              const edited = setSpeaker(item.data, entryOf(item.data, sound.target!), speaker);
              if (edited) make(edited.cinematic);
              sound.ask(false);
            }}
            onClose={() => sound.ask(false)}
          />
        )}
        {picturesOpen && (
          <PicturesWindow
            id={item.id}
            everywhere={picturesOpen === 'everywhere'}
            cinematic={item.data}
            editable={editable}
            shot={shot}
            uploads={uploads}
            dropping={filesOver !== undefined}
            onChange={make}
            onWritten={history.stopWriting}
            onShot={visit}
            onNextEmpty={() => {
              const next = nextEmpty(item.data, time);
              if (next) look(next.start);
            }}
            onUndo={history.canUndo ? undo : undefined}
            onClose={() => setPicturesOpen(undefined)}
          />
        )}
        {/* Over Pictures, or alone when that was closed meanwhile. */}
        <ClashWindow cinematic={item.data} uploads={uploads} />
        <UploadMessage uploads={uploads} state={item.state} safe={safe} />
      </main>
    </div>
  );
}
