import { type ReactNode, useMemo, useState } from 'react';

import type { Cinematic } from '../data/cinematic';
import type { MenuItem } from '../parts/ContextMenu';
import { Photo } from '../parts/Photo';
import { List, type ListView } from '../parts/list/List';
import type { Level } from '../parts/list/look';
import css from './PicturesWindow.module.css';
import { UploadTiles } from './UploadTile';
import { CINEMATIC, type Used, pictureColumns, whereUsed } from './columns';
import type { AllPictures } from './useAllPictures';
import type { Uploads } from './useUploads';

const NEWEST_FIRST: Level[] = [{ key: 'added', down: true }];
const idOf = ({ id }: Used) => id;

interface PictureListProps {
  cinematic: Cinematic;
  all: AllPictures;
  /** Opens with the pictures of every cinematic, and not only with those of this one. */
  everywhere?: boolean;
  uploads: Uploads;
  view: ListView;
  /** For a phone. */
  compact?: boolean;
  onView?: (view: ListView) => void;
  chosen: readonly string[];
  onChoose: (ids: string[]) => void;
  several?: boolean;
  menu?: (ids: string[]) => MenuItem[];
  empty: ReactNode;
}

/** All pictures, the same list on the computer and on the phone. */
export function PictureList({ cinematic, all, everywhere = false, uploads, view, ...rest }: PictureListProps) {
  const [now] = useState(() => Date.now());
  const columns = useMemo(() => pictureColumns(cinematic, all, now), [cinematic, all, now]);
  return (
    <List
      {...rest}
      what="pictures"
      rows={all.rows}
      columns={columns}
      idOf={idOf}
      start={NEWEST_FIRST}
      startFilters={everywhere ? undefined : { [CINEMATIC]: [all.open] }}
      view={view}
      picture={(row) => <Photo picture={row} />}
      tile={(row) => (
        <>
          <span className={css.name} title={row.name}>
            {row.name}
          </span>
          <span className={css.note}>
            {row.own ? whereUsed(row) : row.cinematics.map((id) => all.names.get(id)).join(', ')}
          </span>
        </>
      )}
      before={uploads.uploads.length > 0 && <UploadTiles uploads={uploads} view={view} compact={rest.compact} />}
    />
  );
}
