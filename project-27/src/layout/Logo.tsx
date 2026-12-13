export function Logo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} role="img" aria-label="PROJECT 27">
      <rect width="64" height="64" rx="15" fill="#0f1412" />
      <rect x="1" y="1" width="62" height="62" rx="14" fill="none" stroke="#34d399" strokeOpacity="0.35" strokeWidth="2" />
      <path d="M17 20h19.5c5 0 8.5 3.1 8.5 7.6 0 3.5-2.2 6.2-6 7.7L17 44v-6l17-5.8c1.6-.6 2.4-1.5 2.4-2.6 0-1.4-1-2.3-2.8-2.3H17z" fill="#34d399" />
      <path d="M17 44h30v-4H17z" fill="#34d399" fillOpacity="0.5" />
    </svg>
  );
}
