import { Icon, type IconName } from './Icon';
import css from './RoundButton.module.css';

interface RoundButtonProps {
  icon: IconName;
  label: string;
  /** Stays where it is on the screen while the whole page moves behind it. */
  fixed?: boolean;
  onClick: () => void;
}

/** The one thing a screen of the phone is for, under the thumb. */
export function RoundButton({ icon, label, fixed = false, onClick }: RoundButtonProps) {
  return (
    <button type="button" className={`${css.round} ${fixed ? css.fixed : ''}`} aria-label={label} onClick={onClick}>
      <Icon name={icon} size={22} />
    </button>
  );
}
