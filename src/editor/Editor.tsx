import { usePlayback } from '../lib/usePlayback';
import { Sidebar } from '../parts/Sidebar';
import type { Item } from '../saving/studio';
import css from './Editor.module.css';
import { Header } from './Header';
import { Player } from './Player';
import { Timeline } from './Timeline';

export function Editor({ item, safe }: { item: Item; safe: boolean }) {
  const cinematic = item.data;
  const playback = usePlayback(cinematic.duration);

  return (
    <div className={css.editor}>
      <Sidebar inCinematic />
      <main className={css.main}>
        <Header item={item} safe={safe} />
        <Player cinematic={cinematic} playback={playback} />
        <Timeline cinematic={cinematic} playback={playback} />
      </main>
    </div>
  );
}
