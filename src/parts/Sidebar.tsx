import { ALL_CINEMATICS } from '../lib/address';
import { Icon, type IconName } from './Icon';
import { notBuilt } from './notBuilt';
import css from './Sidebar.module.css';

function Item({ icon, label }: { icon: IconName; label: string }) {
  return (
    <button type="button" className={css.item} {...notBuilt}>
      <Icon name={icon} />
      {label}
    </button>
  );
}

/** Every item keeps its place when a cinematic is opened; only the words change. */
export function Sidebar({ inCinematic = false }: { inCinematic?: boolean }) {
  return (
    <nav className={css.sidebar} aria-label="Main">
      <div className={css.brand}>
        <span className={css.logo} aria-hidden="true">
          ÷
        </span>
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
      <Item icon="script" label={inCinematic ? 'Script' : 'All scripts'} />
      <Item icon="voices" label={inCinematic ? 'Voices' : 'All voices'} />
      <Item icon="pictures" label={inCinematic ? 'Pictures' : 'All pictures'} />
      <span className={css.space} />
      <Item icon="settings" label="Settings" />
    </nav>
  );
}
