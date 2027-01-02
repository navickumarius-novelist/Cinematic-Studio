import { Icon, type IconName } from './Icon';
import css from './ViewSwitch.module.css';

interface ViewSwitchProps<View extends string> {
  name: string;
  views: { view: View; icon: IconName; label: string }[];
  chosen: View;
  /** Only the icons, for the dark bar on top of a phone. */
  plain?: boolean;
  onChoose: (view: View) => void;
}

/** Two or more ways to look at the same thing. */
export function ViewSwitch<View extends string>({ name, views, chosen, plain = false, onChoose }: ViewSwitchProps<View>) {
  return (
    <div className={plain ? css.plain : css.views} role="group" aria-label={name}>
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
