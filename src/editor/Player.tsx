import { type KeyboardEvent, type ReactNode, useEffect, useRef, useState } from 'react';

import { type Cinematic, itemAt, lastStarted } from '../data/cinematic';
import { canFillScreen, toggleFullScreen } from '../lib/fullScreen';
import { scrub } from '../lib/scrub';
import { clamp, formatClock, formatTimecode } from '../lib/time';
import type { Playback } from '../lib/usePlayback';
import { Icon } from '../parts/Icon';
import css from './Player.module.css';
import { Photo } from '../parts/Photo';
import { ShotPicture } from '../parts/ShotPicture';
import { fileAddress } from '../data/files';
import { pictureOf } from '../pictures/pictures';
import { DROP_HERE } from '../pictures/useFileDrop';

const KEY_STEP = 1;

interface PlayerProps {
  cinematic: Cinematic;
  playback: Playback;
  /** Stands over the picture, under the buttons. */
  over?: ReactNode;
  /** A file held over it would land here. */
  landing?: boolean;
}

export function Player({ cinematic, playback, over, landing = false }: PlayerProps) {
  const { chapters, shots, lines, duration, pictures } = cinematic;
  const { time, playing, toggle, seek, hold, release } = playback;
  const [subtitlesOn, setSubtitlesOn] = useState(true);
  const picture = useRef<HTMLDivElement>(null);

  const chapter = lastStarted(chapters, time);
  const shot = lastStarted(shots, time);
  const line = itemAt(lines, time);
  const photo = shot && pictureOf(pictures, shot);

  // Loaded ahead, so that the next shot does not begin without its picture.
  const next = shot && shots.find(({ start }) => start > shot.start);
  const ahead = next && pictureOf(pictures, next)?.file;
  useEffect(() => {
    if (ahead) new Image().src = fileAddress(ahead);
  }, [ahead]);

  const seekWithKeys = (event: KeyboardEvent) => {
    const target = {
      ArrowLeft: time - KEY_STEP,
      ArrowRight: time + KEY_STEP,
      Home: 0,
      End: duration,
    }[event.key];
    if (target === undefined) return;
    event.preventDefault();
    seek(target);
  };

  return (
    <div className={css.stage}>
      <div className={css.fit}>
        <div className={css.picture} ref={picture} {...{ [DROP_HERE]: '' }}>
          {photo && <Photo picture={photo} large className={css.image} />}
          {shot && !photo && <ShotPicture palette={shot.palette} className={css.image} />}
          {!shot && <p className={css.empty}>No shots yet</p>}
          {over}
          <div className={css.shade} />
          {landing && <div className={css.landing} />}
          {subtitlesOn && line && <p className={css.subtitle}>{line.text}</p>}
          <div className={css.controls}>
            <SeekBar cinematic={cinematic} time={time} seek={seek} hold={hold} release={release} onKeyDown={seekWithKeys} />
            <div className={css.buttons}>
              <button type="button" aria-label={playing ? 'Pause' : 'Play'} onClick={toggle}>
                <Icon name={playing ? 'pause' : 'play'} />
              </button>
              <span className={css.time}>
                <b>{formatTimecode(time)}</b> / {formatTimecode(duration)}
              </span>
              {chapter?.title && (
                <>
                  <span className={css.quiet}>·</span>
                  <span className={css.chapter}>{chapter.title}</span>
                </>
              )}
              <span className={css.space} />
              <button
                type="button"
                aria-label="Subtitles"
                aria-pressed={subtitlesOn}
                onClick={() => setSubtitlesOn(!subtitlesOn)}
              >
                <Icon name={subtitlesOn ? 'subtitles' : 'subtitlesOff'} size={16} />
              </button>
              {canFillScreen() && (
                <button
                  type="button"
                  aria-label="Full screen"
                  onClick={() => picture.current && toggleFullScreen(picture.current)}
                >
                  <Icon name="fullScreen" size={16} />
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

interface SeekBarProps {
  cinematic: Cinematic;
  time: number;
  seek: (time: number) => void;
  hold: () => void;
  release: () => void;
  onKeyDown: (event: KeyboardEvent) => void;
}

function SeekBar({ cinematic: { chapters, duration }, time, seek, hold, release, onKeyDown }: SeekBarProps) {
  return (
    <div
      className={css.seek}
      role="slider"
      tabIndex={0}
      aria-label="Position"
      aria-valuemin={0}
      aria-valuemax={Math.round(duration)}
      aria-valuenow={Math.round(time)}
      aria-valuetext={formatClock(time)}
      onKeyDown={onKeyDown}
      {...scrub((x, width) => seek((x / width) * duration), { onHold: hold, onRelease: release })}
    >
      {chapters.map((chapter) => {
        const played = clamp((time - chapter.start) / chapter.duration, 0, 1) * 100;
        return (
          <span key={chapter.start} className={css.segment} style={{ flexGrow: chapter.duration }}>
            <span className={css.played} style={{ width: `${played}%` }} />
          </span>
        );
      })}
      <span className={css.handle} style={{ left: `${duration > 0 ? (time / duration) * 100 : 0}%` }} />
    </div>
  );
}
