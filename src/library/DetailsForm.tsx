import { type FormEvent, useId, useState } from 'react';

import { MAX_DESCRIPTION, MAX_NAME } from '../data/check';
import type { Cinematic } from '../data/cinematic';
import { Button } from '../parts/Button';
import { Window } from '../parts/Window';
import type { Item } from '../saving/studio';
import { studio } from '../saving/useStudio';
import css from './DetailsForm.module.css';

interface DetailsFormProps {
  item?: Item;
  /** Saves the change where it can be undone. False when something else was changed first. */
  onChange?: (data: Cinematic) => boolean;
  onClose: () => void;
}

/** Name and description: of a new cinematic, or of `item` when there is one. */
export function DetailsForm({ item, onChange, onClose }: DetailsFormProps) {
  const [seen, setSeen] = useState(item?.data);
  const [name, setName] = useState(item?.data.name ?? '');
  const [description, setDescription] = useState(item?.data.description ?? '');
  const [changedMeanwhile, setChangedMeanwhile] = useState(false);
  const id = useId();

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const details = { name: name.trim(), description: description.trim() };
    if (!details.name) return;
    if (!item || !seen) {
      studio.create(details.name, details.description);
      return onClose();
    }
    const { data } = item;
    const change = onChange ?? ((to: Cinematic) => studio.change(item.id, data, to));
    // Anything else may have changed, such as a picture that arrived.
    const same = seen.name === data.name && seen.description === data.description;
    if (!same || !change({ ...data, ...details })) {
      // Another window or device was faster. Saving a second time is then a decision.
      setSeen(data);
      setChangedMeanwhile(true);
      return;
    }
    onClose();
  };

  return (
    <Window title={item ? 'Name and description' : 'New cinematic'} typed onClose={onClose}>
      <form className={css.form} onSubmit={submit}>
        <div className={css.field}>
          <label htmlFor={`${id}-name`}>Name</label>
          <input
            id={`${id}-name`}
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={MAX_NAME}
            autoComplete="off"
          />
        </div>
        <div className={css.field}>
          <label htmlFor={`${id}-description`}>
            Description <span className={css.optional}>optional</span>
          </label>
          <textarea
            id={`${id}-description`}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            maxLength={MAX_DESCRIPTION}
            rows={4}
          />
        </div>
        {changedMeanwhile && item && (
          <div role="alert" className={css.notice}>
            This was changed somewhere else while the window was open. It now says:
            <b>{item.data.name}</b>
            {item.data.description && <span>{item.data.description}</span>}
            Save again to replace it with yours.
          </div>
        )}
        <div className={css.buttons}>
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" main disabled={!name.trim()}>
            {item ? 'Save' : 'Create'}
          </Button>
        </div>
      </form>
    </Window>
  );
}
