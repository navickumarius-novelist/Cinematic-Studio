import { Editor } from './editor/Editor';
import { useOpened } from './lib/address';
import { Library } from './library/Library';
import { useStudio } from './saving/useStudio';

/** The address decides what is on screen, so reloading and the browser's Back button both work. */
export function App() {
  const opened = useOpened();
  const { items, safe } = useStudio();
  const item = items.find(({ id }) => id === opened);
  // One that is still being fetched opens by itself as soon as it arrives.
  return item ? <Editor key={item.id} item={item} safe={safe} /> : <Library />;
}
