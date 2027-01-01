import type { Line } from '../data/cinematic';
import { AddMenu } from './AddMenu';
import { RemoveWindow } from './RemoveWindow';
import { SoundWindow } from './SoundWindow';
import { SpeakerWindow } from './SpeakerWindow';
import { goesOn, isLong, wordsOf } from './script';
import type { Rows } from './useRows';

/** The window that asks about a row, whichever it is. */
export function Questions({ rows, lines }: { rows: Rows; lines: readonly Line[] }) {
  const { entries, question, answered } = rows;
  if (!question) return null;
  if (question.about === 'kind') {
    const { below, beside } = question;
    return <AddMenu beside={beside} onAdd={(kind) => rows.addBelow(below, kind)} onClose={answered} />;
  }
  const entry = 'at' in question ? entries[question.at] : undefined;
  if (question.about === 'speaker') {
    return (
      <SpeakerWindow
        lines={lines}
        speaker={entry?.kind === 'line' ? entry.item.speaker : undefined}
        onPick={(speaker) =>
          'at' in question ? rows.recast(question.at, speaker) : rows.addLine(question.below, speaker)
        }
        onClose={answered}
      />
    );
  }
  if (!entry) return null;
  const { at } = question;
  if (question.about === 'removing') {
    return (
      <RemoveWindow kind={entry.kind} words={wordsOf(entry)} onRemove={() => rows.remove(at)} onClose={answered} />
    );
  }
  if (!isLong(entry)) return null;
  /** Without one of its kind before it there is nothing that could go on. */
  const before = entries.slice(0, at).findLast(({ kind }) => kind === entry.kind);
  return (
    <SoundWindow
      kind={entry.kind}
      continues={goesOn(entry)}
      earlier={before && wordsOf(before)}
      onPick={(continues) => rows.changeSound(at, continues)}
      onClose={answered}
    />
  );
}
