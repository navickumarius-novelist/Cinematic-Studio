import { Icon, type IconName } from './Icon';
import css from './ViewSwitch.module.css';

interface ViewSwitchProps<View extends string> {
  name: string;
  views: { view: View; icon: IconName; label: string }[];
  chosen: View;
  onChoose: (view: View) => void;
}

/** Two or more ways to look at the same thing. */
export function ViewSwitch<View extends string>({ name, views, chosen, onChoose }: ViewSwitchProps<View>) {
  return (
    <div className={css.views} role="group" aria-label={name}>
      {views.map(({ view, icon, label }) => (
        <button
          key={view}
          type="button"
          aria-label={label}
          title={label}
          aria-pressed={view === chosen}
          onClick={() => onChoose(view)}
        >
          <Icon name={icon} />
        </button>
      ))}
    </div>
  );
}
