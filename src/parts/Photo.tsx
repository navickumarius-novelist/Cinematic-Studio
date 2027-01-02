import type { Picture } from '../data/cinematic';
import { fileAddress } from '../data/files';
import css from './Photo.module.css';

interface PhotoProps {
  picture: Pick<Picture, 'file' | 'small'>;
  /** The full picture, over the small copy that is there sooner. */
  large?: boolean;
  /** Shows all of it, whatever its shape, instead of filling the frame. */
  all?: boolean;
  className?: string;
}

/** A real picture. Its name or what it shows always stands beside it in words. */
export function Photo({ picture: { file, small }, large = false, all = false, className = '' }: PhotoProps) {
  const files = large ? [small, file] : [small ?? file];
  return (
    <span className={`${css.photo} ${all ? css.all : ''} ${className}`}>
      {files.map(
        (name) =>
          name && <img key={name} src={fileAddress(name)} alt="" draggable={false} loading={large ? 'eager' : 'lazy'} />,
      )}
    </span>
  );
}
