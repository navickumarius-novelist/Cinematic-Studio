import { type ReactNode, useMemo, useState } from 'react';

import type { Cinematic } from '../data/cinematic';
import { Photo } from '../parts/Photo';
import { List, type ListView } from '../parts/list/List';
import type { Level } from '../parts/list/look';
import css from './PicturesWindow.module.css';
import { UploadTiles } from './UploadTile';
import { type Used, pictureColumns, usedPictures, whereUsed } from './columns';
import type { Uploads } from './useUploads';

const NEWEST_FIRST: Level[] = [{ key: 'added', down: true }];
const idOf = ({ id }: Used) => id;

interface PictureListProps {
  cinematic: Cinematic;
  uploads: Uploads;
  view: ListView;
  onView?: (view: ListView) => void;
  chosen?: string;
  onChoose: (id: string) => void;
  empty: ReactNode;
}

/** All pictures of a cinematic, the same list on the computer and on the phone. */
export function PictureList({ cinematic, uploads, view, ...rest }: PictureListProps) {
  const [now] = useState(() => Date.now());
  const rows = useMemo(() => usedPictures(cinematic), [cinematic]);
  const columns = useMemo(() => pictureColumns(cinematic, now), [cinematic, now]);
  return (
    <List
      {...rest}
      what="pictures"
      rows={rows}
      columns={columns}
      idOf={idOf}
      start={NEWEST_FIRST}
      view={view}
      picture={(row) => <Photo picture={row} />}
      tile={(row) => (
        <>
          <span className={css.name} title={row.name}>
            {row.name}
          </span>
          <span className={css.note}>{whereUsed(row)}</span>
        </>
      )}
      before={uploads.uploads.length > 0 && <UploadTiles uploads={uploads} view={view} />}
    />
  );
}
