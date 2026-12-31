import type { ComponentProps } from 'react';

import css from './Button.module.css';

interface ButtonProps extends ComponentProps<'button'> {
  /** The one thing the screen is for. */
  main?: boolean;
}

export function Button({ main = false, className = '', ...rest }: ButtonProps) {
  return (
    <button type="button" className={`${css.button} ${main ? css.main : ''} ${className}`} {...rest} />
  );
}
