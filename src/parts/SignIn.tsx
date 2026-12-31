interface SignInProps {
  /** False when waiting work would be lost with the window: then signing in gets its own. */
  safe: boolean;
  className?: string;
}

export function SignIn({ safe, className }: SignInProps) {
  const signIn = () => {
    if (safe) location.reload();
    else window.open(location.href, '_blank');
  };
  return (
    <button type="button" className={className} onClick={signIn}>
      Sign in
    </button>
  );
}
