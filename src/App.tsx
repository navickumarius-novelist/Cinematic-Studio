import css from './App.module.css';
import { Editor } from './editor/Editor';
import { ALL_CINEMATICS, useOpened } from './lib/address';
import { useHandheld } from './lib/usePhone';
import { Library } from './library/Library';
import { SignIn } from './parts/SignIn';
import { useStudio } from './saving/useStudio';
import { PhoneScript } from './script/PhoneScript';

/** The address decides what is on screen, so reloading and the browser's Back button both work. */
export function App() {
  const opened = useOpened();
  const { items, loaded, trouble, safe } = useStudio();
  const handheld = useHandheld();
  const item = items.find(({ id }) => id === opened);
  if (item && handheld) return <PhoneScript key={item.id} item={item} safe={safe} />;
  if (item) return <Editor key={item.id} item={item} safe={safe} />;
  if (!opened || loaded) return <Library />;

  // Not the list: it would be swapped for the editor in the middle of whatever is done there.
  return (
    <main className={css.opening}>
      <p role="status">
        {trouble ? 'This cinematic cannot be reached right now. It will open by itself.' : 'Opening…'}
      </p>
      {trouble === 'signedOut' && <SignIn safe={safe} />}
      <a href={ALL_CINEMATICS}>All cinematics</a>
    </main>
  );
}
