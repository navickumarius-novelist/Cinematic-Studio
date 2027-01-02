import { useEffect, useId, useRef, useState } from 'react';

import type { Picture } from '../data/cinematic';
import { Icon } from '../parts/Icon';
import css from './Details.module.css';
import { MAX_PROMPT } from './pictures';

/** How long the button says that it has copied. In milliseconds. */
const SAYS = 1600;

interface PromptProps {
  picture: Picture;
  /** Missing where it is only read and copied. */
  onPrompt?: (prompt: string) => void;
  onWritten: () => void;
}

/** The words a picture was generated with: pasted here, changed, and copied for the next one. */
export function Prompt({ picture: { prompt = '' }, onPrompt, onWritten }: PromptProps) {
  const id = useId();
  const field = useRef<HTMLTextAreaElement>(null);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), SAYS);
    return () => clearTimeout(timer);
  }, [copied]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(prompt);
      setCopied(true);
    } catch {
      // The browser did not allow it. Chosen, it can be copied by hand.
      field.current?.select();
    }
  };
  return (
    <>
      <div className={css.labels}>
        <label className={css.label} htmlFor={id}>
          Prompt
        </label>
        <button type="button" className={css.copy} disabled={!prompt} onClick={() => void copy()}>
          <Icon name="copy" size={13} />
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <textarea
        ref={field}
        id={id}
        className={css.prompt}
        placeholder="Paste the prompt this picture was made with"
        maxLength={MAX_PROMPT}
        value={prompt}
        readOnly={!onPrompt}
        onChange={({ target }) => onPrompt?.(target.value)}
        onBlur={onWritten}
      />
    </>
  );
}
