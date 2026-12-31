/** The studio's sign: the same picture as on the browser tab and the phone's home screen. */
export function Logo({ className }: { className?: string }) {
  return <img src="/icon.svg" alt="" className={className} />;
}
