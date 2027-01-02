import { useState } from 'react';

import type { Cinematic, Picture } from '../data/cinematic';
import { Button } from '../parts/Button';
import { Photo } from '../parts/Photo';
import { Window } from '../parts/Window';
import css from './ClashWindow.module.css';
import { freeNames } from './names';
import { shotsWith } from './pictures';
import { formatSize } from './upload';
import type { Choice } from './uploadDesk';
import type { Uploads } from './useUploads';
import { listed } from './words';

const choices: { choice: Choice; name: string }[] = [
  { choice: 'replace', name: 'Replace' },
  { choice: 'skip', name: 'Skip' },
  { choice: 'rename', name: 'Rename' },
];

/** What to do with files whose names are in Pictures already: for all at once, or one by one. */
export function ClashWindow({ cinematic, uploads }: { cinematic: Cinematic; uploads: Uploads }) {
  const { clashes, answer } = uploads;
  const { pictures = [], shots } = cinematic;
  const [chosen, setChosen] = useState<Record<string, Choice>>({});
  if (clashes.length === 0) return null;

  /** The same picture again is hardly ever wanted. Any other is most likely a newer one. */
  const choiceOf = ({ id, same }: (typeof clashes)[number]) => chosen[id] ?? (same ? 'skip' : 'replace');
  const names = freeNames(
    clashes.map(({ name }) => name),
    [...pictures, ...uploads.uploads, ...clashes].map(({ name }) => name),
  );
  const [first] = clashes;
  const common = clashes.every((clash) => choiceOf(clash) === choiceOf(first!)) ? choiceOf(first!) : undefined;
  const usedIn = ({ id }: Picture) => {
    const used = shotsWith(shots, id);
    if (used.length === 0) return 'not used';
    return `${used.length > 1 ? 'shots' : 'shot'} ${listed(used.map((shot) => shot.id))}`;
  };

  return (
    <Window
      wide
      title={clashes.length > 1 ? `${clashes.length} files are already in Pictures` : `${first!.name} is already in Pictures`}
      onClose={() => answer(clashes.map(({ id, name }) => ({ id, name, choice: 'skip' })))}
    >
      <div className={css.rows}>
        <div className={`${css.row} ${css.top}`}>
          <span>New file</span>
          <span>In Pictures now</span>
          {clashes.length > 1 && (
            <Choices
              about="all files"
              all
              chosen={common}
              onChoose={(choice) => setChosen(Object.fromEntries(clashes.map(({ id }) => [id, choice])))}
            />
          )}
        </div>
        {clashes.map((clash, index) => {
          const { id, name, size, preview, old, same } = clash;
          const choice = choiceOf(clash);
          const next = choice === 'rename' ? names[index]! : name;
          return (
            <div key={id} className={css.row}>
              <div className={css.file}>
                <img className={css.picture} src={preview} alt="" draggable={false} />
                <div className={css.words}>
                  <span title={next}>{next}</span>
                  <small>
                    {formatSize(size)}
                    {same && ' · the same picture'}
                  </small>
                </div>
              </div>
              <div className={css.file}>
                <Photo picture={old} className={css.picture} />
                <div className={css.words}>
                  <span title={old.name}>{old.name}</span>
                  <small title={usedIn(old)}>
                    {formatSize(old.size)} · {usedIn(old)}
                  </small>
                </div>
              </div>
              <Choices about={name} chosen={choice} onChoose={(now) => setChosen({ ...chosen, [id]: now })} />
            </div>
          );
        })}
      </div>
      <div className={css.answers}>
        <Button onClick={() => answer(clashes.map(({ id, name }) => ({ id, name, choice: 'skip' })))}>Cancel</Button>
        <Button
          main
          onClick={() =>
            answer(clashes.map((clash, index) => ({ id: clash.id, name: names[index]!, choice: choiceOf(clash) })))
          }
        >
          Continue
        </Button>
      </div>
    </Window>
  );
}

interface ChoicesProps {
  /** What is chosen for, for who cannot see it. */
  about: string;
  all?: boolean;
  chosen: Choice | undefined;
  onChoose: (choice: Choice) => void;
}

function Choices({ about, all = false, chosen, onChoose }: ChoicesProps) {
  return (
    <div className={css.choices} role="group" aria-label={`What to do with ${about}`}>
      {choices.map(({ choice, name }) => (
        <button key={choice} type="button" aria-pressed={choice === chosen} onClick={() => onChoose(choice)}>
          {all ? `${name} all` : name}
        </button>
      ))}
    </div>
  );
}
