import type { ComponentProps } from 'react';

import css from './Button.module.css';

interface ButtonProps extends ComponentProps<'button'> {
  /** The one thing the screen is for. */
  main?: boolean;
  /** Takes something away. */
  removes?: boolean;
}

export function Button({ main = false, removes = false, className = '', ...rest }: ButtonProps) {
  return (
    <button type="button" className={`${css.button} ${main ? css.main : ''} ${removes ? css.removes : ''} ${className}`} {...rest} />
  );
}
