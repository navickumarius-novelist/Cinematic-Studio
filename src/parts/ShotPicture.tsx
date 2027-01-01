import { type Palette, type Picture, isNotMade } from '../data/cinematic';
import { Photo } from './Photo';

interface ShotPictureProps {
  palette: Palette;
  /** Its real picture, once it has one. */
  picture?: Picture;
  /** All of it in full, not small and cut to its frame. */
  whole?: boolean;
  className?: string;
}

/**
 * The picture of a shot in small. Until it has a real one a drawn placeholder stands in: a view for
 * the sample, an empty frame for a picture that nobody has made yet.
 */
export function ShotPicture({ palette, picture, whole = false, className }: ShotPictureProps) {
  if (picture) return <Photo picture={picture} large={whole} all={whole} className={className} />;
  if (isNotMade(palette)) {
    return (
      <svg className={className} viewBox="0 0 800 450" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <path fill={palette.sky} d="M0 0h800v450H0z" />
        <path
          d="M325 164h150v122H325zM331 266l44-44 31 31 25-25 38 38"
          fill="none"
          stroke="#8a8a90"
          strokeWidth="1.5"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
    );
  }
  const hills = `color-mix(in srgb, ${palette.sky}, ${palette.ground} 65%)`;
  return (
    <svg className={className} viewBox="0 0 800 450" preserveAspectRatio={whole ? 'xMidYMid meet' : 'xMidYMid slice'} aria-hidden="true">
      <path fill={palette.sky} d="M0 0h800v450H0z" />
      <path fill={palette.haze} d="M0 196h800v110H0z" />
      <circle cx="560" cy="250" r="46" fill="#e8d9b0" />
      <path fill={hills} d="M0 292l120-80 100 50 110-80 140 90 130-50 120 44 80-34v108H0z" />
      <path fill={palette.ground} d="M0 300h800v150H0z" />
      <path fill="#0a0e14" d="M0 450v-88l160-30 140 42 160-32 180 44 160-34v98z" />
    </svg>
  );
}
