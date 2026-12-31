import type { Cinematic } from '../data/cinematic';
import { usePlayback } from '../lib/usePlayback';
import css from './Editor.module.css';
import { Header } from './Header';
import { Player } from './Player';
import { Sidebar } from '../parts/Sidebar';
import { Timeline } from './Timeline';

export function Editor({ cinematic }: { cinematic: Cinematic }) {
  const playback = usePlayback(cinematic.duration);

  return (
    <div className={css.editor}>
      <Sidebar />
      <main className={css.main}>
        <Header name={cinematic.name} />
        <Player cinematic={cinematic} playback={playback} />
        <Timeline cinematic={cinematic} playback={playback} />
      </main>
    </div>
  );
}
