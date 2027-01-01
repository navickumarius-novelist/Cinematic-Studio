import { ALL_CINEMATICS } from '../lib/address';
import { Icon, type IconName } from './Icon';
import { Logo } from './Logo';
import { notBuilt } from './notBuilt';
import css from './Sidebar.module.css';

interface ItemProps {
  icon: IconName;
  label: string;
  /** Whether its window is open. */
  open?: boolean;
  /** Missing for what is not built yet. */
  onOpen?: () => void;
}

function Item({ icon, label, open = false, onOpen }: ItemProps) {
  return (
    <button
      type="button"
      className={`${css.item} ${open ? css.here : ''}`}
      aria-expanded={onOpen && open}
      {...(onOpen ? { onClick: onOpen } : notBuilt)}
    >
      <Icon name={icon} />
      {label}
    </button>
  );
}

/** Whether the window of an item is open, and how to open it. */
interface Opens {
  open: boolean;
  onOpen: () => void;
}

interface SidebarProps {
  inCinematic?: boolean;
  script?: Opens;
  pictures?: Opens;
}

/** Every item keeps its place when a cinematic is opened; only the words change. */
export function Sidebar({ inCinematic = false, script, pictures }: SidebarProps) {
  return (
    <nav className={css.sidebar} aria-label="Main">
      <div className={css.brand}>
        <Logo className={css.logo} />
        Cinematic Studio
      </div>
      <a
        href={ALL_CINEMATICS}
        className={`${css.item} ${inCinematic ? '' : css.here}`}
        aria-current={inCinematic ? undefined : 'page'}
      >
        <Icon name={inCinematic ? 'back' : 'cinematics'} />
        All cinematics
      </a>
      <Item icon="characters" label={inCinematic ? 'Characters' : 'All characters'} />
      <Item icon="script" label={inCinematic ? 'Script' : 'All scripts'} {...script} />
      <Item icon="voices" label={inCinematic ? 'Voices' : 'All voices'} />
      <Item icon="pictures" label={inCinematic ? 'Pictures' : 'All pictures'} {...pictures} />
      <span className={css.space} />
      <Item icon="settings" label="Settings" />
    </nav>
  );
}
