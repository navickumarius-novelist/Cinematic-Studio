import { type KeyboardEvent, useRef, useState } from 'react';

import { type Cinematic, itemAt, lastStarted } from '../data/cinematic';
import { scrub } from '../lib/scrub';
import { clamp, formatClock, formatTimecode } from '../lib/time';
import type { Playback } from '../lib/usePlayback';
import { Icon } from '../parts/Icon';
import css from './Player.module.css';
import { ShotPicture } from '../parts/ShotPicture';

const KEY_STEP = 1;

export function Player({ cinematic, playback }: { cinematic: Cinematic; playback: Playback }) {
  const { chapters, shots, lines, duration } = cinematic;
  const { time, playing, toggle, seek } = playback;
  const [subtitlesOn, setSubtitlesOn] = useState(true);
  const picture = useRef<HTMLDivElement>(null);

  const chapter = lastStarted(chapters, time);
  const shot = lastStarted(shots, time);
  const line = itemAt(lines, time);

  const toggleFullScreen = () => {
    // A browser may refuse full screen; the picture then simply stays where it is.
    const change = document.fullscreenElement
      ? document.exitFullscreen()
      : picture.current?.requestFullscreen();
    change?.catch(() => undefined);
  };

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
        <div className={css.picture} ref={picture}>
          {shot && <ShotPicture palette={shot.palette} className={css.image} />}
          {!shot && <p className={css.empty}>No shots yet</p>}
          <div className={css.shade} />
          {subtitlesOn && line && <p className={css.subtitle}>{line.text}</p>}
          <div className={css.controls}>
            <SeekBar cinematic={cinematic} time={time} seek={seek} onKeyDown={seekWithKeys} />
            <div className={css.buttons}>
              <button type="button" aria-label={playing ? 'Pause' : 'Play'} onClick={toggle}>
                <Icon name={playing ? 'pause' : 'play'} />
              </button>
              <span className={css.time}>
                <b>{formatTimecode(time)}</b> / {formatTimecode(duration)}
              </span>
              {chapter && (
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
              {document.fullscreenEnabled && (
                <button type="button" aria-label="Full screen" onClick={toggleFullScreen}>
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
  onKeyDown: (event: KeyboardEvent) => void;
}

function SeekBar({ cinematic: { chapters, duration }, time, seek, onKeyDown }: SeekBarProps) {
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
      {...scrub((x, width) => seek((x / width) * duration))}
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
