import css from './CloseButton.module.css';
import { Icon } from './Icon';

/** The X of every window and panel. */
export function CloseButton({ onClose }: { onClose: () => void }) {
  return (
    <button type="button" className={css.close} aria-label="Close" onClick={onClose}>
      <Icon name="close" />
    </button>
  );
}
