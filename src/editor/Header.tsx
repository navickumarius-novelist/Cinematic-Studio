import css from './Header.module.css';
import { Icon } from '../parts/Icon';
import { notBuilt } from '../parts/notBuilt';

export function Header({ name }: { name: string }) {
  return (
    <header className={css.header}>
      <h1 className={css.name}>{name}</h1>
      <button type="button" className={css.versions} {...notBuilt}>
        <Icon name="versions" />
        Versions
      </button>
      <button type="button" className={css.export} {...notBuilt}>
        <Icon name="export" />
        Export video
      </button>
    </header>
  );
}
