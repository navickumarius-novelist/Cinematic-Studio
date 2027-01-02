import { type Cinematic, type Line, isOutdated } from '../data/cinematic';
import { formatTimecode, secondsOf } from '../lib/time';
import { ContextMenu, type MenuItem } from '../parts/ContextMenu';
import { type Arranged, splitSound, wholeSound } from './arrange';
import { type SoundKind, type Target, fromOf, lengthOf, soundOf } from './sounds';
import type { SoundMenuAt } from './useChosenSound';

interface SoundMenuProps {
  cinematic: Cinematic;
  target: Target;
  at: SoundMenuAt;
  onPlay: () => void;
  onUpload: () => void;
  onSpeaker: () => void;
  onWrite: () => void;
  onRemove: () => void;
  onDuplicate: () => void;
  /** The sound was split, or is whole again. */
  onArranged: (arranged: Arranged) => void;
  onClose: () => void;
}

const adds = {
  line: ['Voices', 'Add line here'],
  music: ['Music', 'Upload music here'],
  ambience: ['Ambience', 'Upload ambience here'],
  effect: ['Effects', 'Upload effect here'],
} as const;

interface FreeMenuProps {
  kind: SoundKind;
  at: SoundMenuAt;
  onAdd: () => void;
  onClose: () => void;
}

/** What can be put into a free place of a row. */
export function FreeMenu({ kind, at, onAdd, onClose }: FreeMenuProps) {
  const [title, name] = adds[kind];
  return (
    <ContextMenu
      at={at}
      title={title}
      aside={formatTimecode(at.time)}
      items={[{ name, onPick: onAdd }]}
      onClose={onClose}
    />
  );
}

/** Everything that can be done with one sound on the timeline. */
export function SoundMenu({ cinematic, target, at, onClose, ...on }: SoundMenuProps) {
  const { kind, item } = target;
  const sound = soundOf(cinematic, item);
  const line = kind === 'line' ? (item as Line) : undefined;
  const facts: string[] = [];
  if (sound) {
    const used = Math.min(lengthOf(cinematic, target), sound.duration - fromOf(item));
    facts.push(`${sound.name} · ${secondsOf(used)} of ${secondsOf(sound.duration)} s`);
  } else facts.push(line ? 'No voice yet' : 'No sound yet');
  if (line && isOutdated(line)) facts.push('The voice is out of date: the line was changed after it');

  const play: MenuItem[] = sound ? [{ name: 'Play', onPick: on.onPlay }] : [];
  const upload = { name: sound ? 'Replace' : line ? 'Upload voice' : 'Upload sound', onPick: on.onUpload };
  const remove: MenuItem = { name: line ? 'Remove voice' : 'Remove', removes: true, onPick: on.onRemove };
  const words: MenuItem[] = line
    ? [
        { name: 'Character', hint: line.speaker, onPick: on.onSpeaker },
        { name: 'Edit subtitle', onPick: on.onWrite },
      ]
    : [{ name: 'Rename', onPick: on.onWrite }];
  const arranged = (name: string, result: Arranged | undefined): MenuItem[] =>
    result ? [{ name, onPick: () => on.onArranged(result) }] : [];
  const places: MenuItem[] = [
    ...arranged('Split here', splitSound(cinematic, target, at.time)),
    ...(line ? [] : [{ name: 'Duplicate', onPick: on.onDuplicate }]),
    ...arranged('Use the whole sound', wholeSound(cinematic, target)),
  ];
  const groups = sound
    ? [play, places, words, [upload, remove]]
    : // The one thing that is missing comes first. A line without a voice has none to remove.
      [[upload], places, words, line ? [] : [remove]];

  return (
    <ContextMenu
      at={at}
      title={line ? line.speaker : 'name' in item && item.name ? item.name : 'Without a name'}
      aside={formatTimecode(at.time)}
      facts={facts}
      items={groups.flatMap((group) => group.map((one, index) => ({ ...one, apart: index === 0 && group !== groups[0] })))}
      onClose={onClose}
    />
  );
}
