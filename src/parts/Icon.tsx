const outlines = {
  back: 'M8 3L3 8l5 5M3 8h10',
  undo: 'M5.5 2.5L2 6l3.5 3.5M2.5 6H10a3.75 3.75 0 010 7.5H6',
  more: 'M4 6l4 4 4-4',
  middle: 'M1.75 2.5h12.5v11H1.75zM5 5.5h6v5H5z',
  beside: 'M1.75 2.5h12.5v11H1.75zM9.5 3v10',
  remove: 'M2.5 4h11M6 4V2h4v2M4 4l.7 10h6.6L12 4',
  plus: 'M8 2.5v11M2.5 8h11',
  minus: 'M3 8h10',
  split: 'M4 14V2.5h8.5l-2 3 2 3H4',
  warning: 'M8 5v4M8 11.2v.2M8 2l6.5 12h-13z',
  check: 'M3 8.5l3.5 3.5L13 4.5',
  close: 'M3.5 3.5l9 9M12.5 3.5l-9 9',
  edit: 'M3 13l.5-3L11 2.5 13.5 5 6 12.5z',
  cinematics: 'M2 3h12v10H2zM5 3v10M11 3v10',
  covers: 'M2.5 2.5h4v4h-4zM9.5 2.5h4v4h-4zM2.5 9.5h4v4h-4zM9.5 9.5h4v4h-4z',
  list: 'M2 3.5h12M2 8h12M2 12.5h12',
  characters: 'M6 2.5h4v4H6zM2.5 13.5v-3.5h11v3.5',
  script: 'M3.5 2h9v12h-9zM6 5.5h4M6 8h4M6 10.5h2.5',
  voices: 'M3 6v4M6.5 3v10M10 5v6M13.5 7v2',
  pictures: 'M2 3h12v10H2zM2.5 11.5l3.5-3.5 2.5 2.5 2-2 3 3',
  settings: 'M2 5h12M2 11h12M5 3v4M11 9v4',
  upload: 'M8 11V3M4.5 6L8 2.5 11.5 6M2.5 13.5h11',
  search: 'M7 2.5a4.5 4.5 0 100 9 4.5 4.5 0 000-9zM10.5 10.5l3 3',
  funnel: 'M2.5 3h11L9.5 8.2v4.8l-3-1.6V8.2z',
  several: 'M2 4l1.2 1.2L5.5 3M2 9l1.2 1.2L5.5 8M8 4h6M8 9h6M8 13.5h6',
  copy: 'M5.5 5.5h8v8h-8zM10.5 2.5h-8v8',
  up: 'M8 13V3.5M4.5 7L8 3.5 11.5 7',
  down: 'M8 3v9.5M4.5 9L8 12.5 11.5 9',
  collapseAll: 'M4.5 2.5L8 6l3.5-3.5M4.5 13.5L8 10l3.5 3.5',
  expandAll: 'M4.5 6L8 2.5 11.5 6M4.5 10L8 13.5l3.5-3.5',
  forward: 'M6.5 5l3 3-3 3',
  export: 'M8 2v8M4.5 6.5L8 10l3.5-3.5M2.5 13.5h11',
  subtitles: 'M1.75 3h12.5v10H1.75zM4.5 7.5h2.5M9 7.5h2.5M4.5 10.5h7',
  subtitlesOff: 'M1.75 3h12.5v10H1.75z',
  fullScreen: 'M1 5V1h4M11 1h4v4M15 11v4h-4M5 15H1v-4',
  leaveFullScreen: 'M5 1v4H1M15 5h-4V1M11 15v-4h4M1 11h4v4',
};

const solids = {
  play: 'M3 2l11 6-11 6z',
  pause: 'M3 2h4v12H3zM9 2h4v12H9z',
  expand: 'M4 1l9 7-9 7z',
};

export type IconName = keyof typeof outlines | keyof typeof solids;

export function Icon({ name, size = 14 }: { name: IconName; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden="true" style={{ flex: 'none' }}>
      {name in solids ? (
        <path d={solids[name as keyof typeof solids]} fill="currentColor" />
      ) : (
        <path
          d={outlines[name as keyof typeof outlines]}
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="square"
        />
      )}
    </svg>
  );
}
