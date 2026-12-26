/**
 * The site's icons: thin line drawings on a 24-unit grid, drawn here so they match each other and
 * the text beside them (they take its colour and scale with its size). They replace the emoji and
 * arrow characters the first version used, which looked different on every device.
 */
const PATHS = {
  back: 'M19 12H5m6-6-6 6 6 6',
  left: 'm15 6-6 6 6 6',
  right: 'm9 6 6 6-6 6',
  down: 'm6 9 6 6 6-6',
  up: 'M12 19V5m-6 6 6-6 6 6',
  out: 'M9 5h10v10M19 5 6 18',
  plus: 'M12 5v14M5 12h14',
  move: 'M5 12h14m-6-6 6 6-6 6',
  expand: 'M14 4h6v6M20 4l-6.5 6.5M10 20H4v-6M4 20l6.5-6.5',
  tag: 'M3.5 12.3V4.5h7.8l9.2 9.2-7.8 7.8zM7.7 8.7h.01',
  check: 'm5 12.5 4.5 4.5L19 7.5',
  close: 'M6 6l12 12M18 6 6 18',
  brush: 'M18.4 3.6a2 2 0 0 1 2 3.4l-8.2 8.3-3.4-3.4zM8.8 11.9l3.4 3.4M7 14.5c-2 0-3.2 1.4-3.2 3.2 0 1.2-.6 2-1.3 2.6 3.6.6 7-.6 7-3.6 0-1.3-1.1-2.2-2.5-2.2z',
  scan: 'M4 9V6a2 2 0 0 1 2-2h3M15 4h3a2 2 0 0 1 2 2v3M20 15v3a2 2 0 0 1-2 2h-3M9 20H6a2 2 0 0 1-2-2v-3M4 12h16',
  download: 'M12 4v11m-4.5-4.5L12 15l4.5-4.5M5 19h14',
  camera: 'M4 8h3l1.6-2.5h6.8L17 8h3v11H4zM12 16.2a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4z',
  pages: 'M4 5h7v14H4zM13 5h7v14h-7zM6.5 8.5h2M6.5 11.5h2M15.5 8.5h2M15.5 11.5h2',
  sliders: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 4.5v5M9 14.5v5',
  // The usual cog, for Settings: people look for this shape (owner, 25 Dec 2026: the sliders were not read as settings).
  gear: 'M9.38 5.30L10.65 4.93L10.75 2.68L13.25 2.68L13.35 4.93L14.89 5.40L16.05 6.05L17.70 4.53L19.47 6.30L17.95 7.95L18.70 9.38L19.07 10.65L21.32 10.75L21.32 13.25L19.07 13.35L18.60 14.89L17.95 16.05L19.47 17.70L17.70 19.47L16.05 17.95L14.62 18.70L13.35 19.07L13.25 21.32L10.75 21.32L10.65 19.07L9.11 18.60L7.95 17.95L6.30 19.47L4.53 17.70L6.05 16.05L5.30 14.62L4.93 13.35L2.68 13.25L2.68 10.75L4.93 10.65L5.40 9.11L6.05 7.95L4.53 6.30L6.30 4.53L7.95 6.05zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  heart: 'M12 19.5 5.2 12.9a4.3 4.3 0 0 1 6.1-6.1l.7.7.7-.7a4.3 4.3 0 0 1 6.1 6.1z',
  search: 'M10.8 17.6a6.8 6.8 0 1 0 0-13.6 6.8 6.8 0 0 0 0 13.6zM20 20l-4.3-4.3',
  star: 'm12 3.6 2.6 5.3 5.8.8-4.2 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.2-4.1 5.8-.8z',
  people: 'M9 11.2a3.4 3.4 0 1 0 0-6.8 3.4 3.4 0 0 0 0 6.8zM2.8 19.5c.5-3.3 3-5.3 6.2-5.3s5.7 2 6.2 5.3M15.8 4.8a3.3 3.3 0 0 1 0 6.2M18 14.6c1.8.7 3 2.3 3.3 4.9',
  edit: 'M4 20h4L19.5 8.5l-4-4L4 16zM13.5 6.5l4 4',
  person: 'M12 11.5a3.7 3.7 0 1 0 0-7.4 3.7 3.7 0 0 0 0 7.4zM5 20c.6-3.7 3.4-5.8 7-5.8s6.4 2.1 7 5.8',
} as const;

/** GitHub's mark, for the sign-in button: a solid shape, where the rest of the set is line. */
const GITHUB =
  'M12 2C6.48 2 2 6.58 2 12.25c0 4.53 2.87 8.37 6.84 9.73.5.1.68-.22.68-.49 0-.24-.01-.88-.01-1.73-2.78.62-3.37-1.37-3.37-1.37-.46-1.19-1.11-1.5-1.11-1.5-.91-.64.07-.62.07-.62 1 .07 1.53 1.06 1.53 1.06.89 1.57 2.34 1.11 2.91.85.09-.66.35-1.11.63-1.37-2.22-.26-4.56-1.14-4.56-5.07 0-1.12.39-2.03 1.03-2.75-.1-.26-.45-1.3.1-2.71 0 0 .84-.28 2.75 1.05A9.3 9.3 0 0 1 12 6.96c.85 0 1.7.12 2.5.34 1.91-1.33 2.75-1.05 2.75-1.05.55 1.41.2 2.45.1 2.71.64.72 1.03 1.63 1.03 2.75 0 3.94-2.34 4.81-4.57 5.06.36.32.68.94.68 1.9 0 1.37-.01 2.48-.01 2.82 0 .27.18.59.69.49A10.2 10.2 0 0 0 22 12.25C22 6.58 17.52 2 12 2z';

const GOOGLE =
  'M12.48 10.92v3.28h7.84c-.24 1.84-.853 3.187-1.787 4.133-1.147 1.147-2.933 2.4-6.053 2.4-4.827 0-8.6-3.893-8.6-8.72s3.773-8.72 8.6-8.72c2.6 0 4.507 1.027 5.907 2.347l2.307-2.307C18.747 1.44 16.133 0 12.48 0 5.867 0 .307 5.387.307 12s5.56 12 12.173 12c3.573 0 6.267-1.173 8.373-3.36 2.16-2.16 2.84-5.213 2.84-7.667 0-.76-.053-1.467-.173-2.053H12.48z';

/** Google's "G", in one colour like the rest of the line set. */
export function GoogleMark({ size = '1.1em' }: { size?: string | number }) {
  return (
    <svg className="icon" width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden focusable="false">
      <path d={GOOGLE} />
    </svg>
  );
}

export function GithubMark({ size = '1.2em' }: { size?: string | number }) {
  return (
    <svg className="icon" width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden focusable="false">
      <path d={GITHUB} />
    </svg>
  );
}

export function Icon({ name, size = '1.15em', fill = false }: { name: keyof typeof PATHS; size?: string | number; fill?: boolean }) {
  return (
    <svg className="icon" width={size} height={size} viewBox="0 0 24 24" fill={fill ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth={fill ? 1.2 : 1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden focusable="false">
      <path d={PATHS[name]} />
    </svg>
  );
}
