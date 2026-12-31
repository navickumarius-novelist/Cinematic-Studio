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

export function Sidebar() {
  return (
    <nav className={css.sidebar} aria-label="Main">
      <div className={css.brand}>
        <span className={css.logo} aria-hidden="true">
          ÷
        </span>
        Cinematic Studio
      </div>
      <Item icon="back" label="All cinematics" />
      <Item icon="characters" label="Characters" />
      <Item icon="script" label="Script" />
      <Item icon="voices" label="Voices" />
      <Item icon="pictures" label="Pictures" />
      <span className={css.space} />
      <Item icon="settings" label="Settings" />
    </nav>
  );
}
