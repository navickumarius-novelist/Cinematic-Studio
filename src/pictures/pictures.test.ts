import { describe, expect, it } from 'vitest';

import { complete } from '../data/belonging';
import { isCinematic } from '../data/check';
import { type Cinematic, NO_PICTURE, type Picture, newCinematic } from '../data/cinematic';
import { sampleCinematic } from '../data/sample';
import { addShot, moveShot, removeShot } from '../editor/shots';
import { moveTo, setText } from '../script/edit';
import { keeping } from '../saving/steps';
import { sameRows } from '../saving/studio';
import { bringIn, isEmpty, nextEmpty, pictureOf, putInShot, removePictures, setPrompt, shotsWith } from './pictures';

const made = (name: string, more: Partial<Picture> = {}): Picture => ({
  id: crypto.randomUUID(),
  file: crypto.randomUUID(),
  name,
  size: 1000,
  width: 1920,
  height: 1080,
  addedAt: 1,
  ...more,
});

/** Three shots with the keys 1, 2 and 3, none of them with a picture. */
const story = (): Cinematic => {
  const first = addShot(newCinematic('Boats', ''), undefined)!;
  const second = addShot(first.cinematic, first.shot)!;
  return addShot(second.cinematic, second.shot)!.cinematic;
};
const shown = ({ shots, pictures }: Cinematic) => shots.map((shot) => pictureOf(pictures, shot)?.name);

describe('pictures', () => {
  it('goes into a shot, and into several', () => {
    const boat = made('boat.jpg');
    const one = bringIn(story(), boat, { shot: '2' });
    expect(shown(one)).toEqual([undefined, 'boat.jpg', undefined]);
    const two = putInShot(one, '3', boat.id);
    expect(shown(two)).toEqual([undefined, 'boat.jpg', 'boat.jpg']);
    expect(shotsWith(two.shots, boat.id).map(({ key }) => key)).toEqual(['2', '3']);
    expect(isCinematic(two)).toBe(true);
    expect(shown(putInShot(two, '2', undefined))).toEqual([undefined, undefined, 'boat.jpg']);
  });

  it('takes the place of another in all its shots, without its prompt', () => {
    const old = made('old.jpg', { prompt: 'A boat' });
    const used = putInShot(bringIn(story(), old, { shot: '1' }), '3', old.id);
    const now = bringIn(used, made('new.png'), { replaces: old.id, prompt: old.prompt });
    expect(shown(now)).toEqual(['new.png', undefined, 'new.png']);
    expect(now.pictures).toHaveLength(1);
    expect(now.pictures![0]!.prompt).toBeUndefined();
    // Written while it was on its way, so it is about the new one.
    const written = setPrompt(used, old.id, 'A newer boat');
    const then = bringIn(written, made('new.png'), { replaces: old.id, prompt: old.prompt });
    expect(then.pictures![0]!.prompt).toBe('A newer boat');
  });

  it('is only added when what it was meant for is gone', () => {
    const now = bringIn(story(), made('late.jpg'), { shot: '9' });
    expect(shown(now)).toEqual([undefined, undefined, undefined]);
    expect(bringIn(now, made('later.jpg'), { replaces: 'gone' }).pictures).toHaveLength(2);
  });

  it('does not take the place of a picture that was chosen meanwhile', () => {
    const chosen = bringIn(story(), made('chosen.jpg'), { shot: '1' });
    const late = bringIn(chosen, made('late.jpg'), { shot: '1' });
    expect(shown(late)[0]).toBe('chosen.jpg');
    expect(late.pictures).toHaveLength(2);
    const again = bringIn(chosen, made('asked.jpg'), { shot: '1', was: chosen.shots[0]!.picture });
    expect(shown(again)[0]).toBe('asked.jpg');
  });

  it('stays in Pictures when Undo takes it out of its shot', () => {
    const before = story();
    const boat = made('boat.jpg');
    const keep = (one: Cinematic) => bringIn(one, boat, {});
    const [step, ...more] = keeping([{ cinematic: before, mark: 0 }], bringIn(before, boat, { shot: '1' }), keep);
    expect(more).toEqual([]);
    expect(shown(step!.cinematic)[0]).toBeUndefined();
    expect(step!.cinematic.pictures).toEqual([boat]);
    // Only added, it is no step at all.
    expect(keeping([{ cinematic: before, mark: 0 }], keep(before), keep)).toEqual([]);
  });

  it('is not added a second time when the same file is there', () => {
    const boat = made('boat.jpg');
    const used = bringIn(story(), boat, { shot: '1' });
    const again = bringIn(used, { ...made('copy.jpg'), file: boat.file }, { shot: '2' });
    expect(shown(again)).toEqual(['boat.jpg', 'boat.jpg', undefined]);
    expect(again.pictures).toHaveLength(1);
  });

  it('can be removed together with others', () => {
    const [one, two, three] = [made('one.jpg'), made('two.jpg'), made('three.jpg')];
    let now = bringIn(story(), one, { shot: '1' });
    now = bringIn(bringIn(now, two, {}), three, { shot: '3' });
    const left = removePictures(now, [one.id, two.id]);
    expect(shown(left)).toEqual([undefined, undefined, 'three.jpg']);
    expect(left.pictures).toEqual([three]);
  });

  it('does not change the rows of the script when it arrives', () => {
    const before = complete(story());
    expect(sameRows(before, bringIn(before, made('boat.jpg'), { shot: '1' }))).toBe(true);
    expect(sameRows(before, removeShot(before, '1')!.cinematic)).toBe(false);
  });

  it('leaves its shots without a picture when it is removed', () => {
    const boat = made('boat.jpg');
    const other = made('other.jpg');
    const used = bringIn(bringIn(story(), boat, { shot: '1' }), other, { shot: '2' });
    const now = removePictures(used, [boat.id]);
    expect(shown(now)).toEqual([undefined, 'other.jpg', undefined]);
    expect(now.shots[0]).toMatchObject({ palette: NO_PICTURE });
    expect(now.shots[0]).not.toHaveProperty('picture');
    expect(now.pictures).toEqual([other]);
  });

  it('keeps a prompt, and nothing once it is emptied', () => {
    const boat = made('boat.jpg');
    const told = setPrompt(bringIn(story(), boat, {}), boat.id, 'A boat');
    expect(told.pictures![0]!.prompt).toBe('A boat');
    expect(setPrompt(told, boat.id, '').pictures).toEqual([boat]);
  });

  it('stays with its shot when shots move, and in the list when its shot goes', () => {
    const boat = made('boat.jpg');
    const used = bringIn(story(), boat, { shot: '1' });
    expect(shown(moveShot(used, '1', { chapter: 0, at: 3 })!.cinematic)).toEqual([undefined, undefined, 'boat.jpg']);
    const without = removeShot(used, '1')!.cinematic;
    expect(shown(without)).toEqual([undefined, undefined]);
    expect(without.pictures).toEqual([boat]);
  });

  it('stays with its shot when the script is changed', () => {
    const used = bringIn(story(), made('boat.jpg'), { shot: '1' });
    // The rows are the chapter and then the three pictures.
    expect(shown(setText(used, 1, 'A boat leaves.')!.cinematic)).toEqual(['boat.jpg', undefined, undefined]);
    expect(shown(moveTo(used, 1, 3)!.cinematic)).toEqual([undefined, undefined, 'boat.jpg']);
  });

  it('finds the next shot without a picture, and goes round', () => {
    const used = bringIn(story(), made('boat.jpg'), { shot: '2' });
    const [first, second, third] = used.shots;
    expect(nextEmpty(used, first!.start)).toBe(third);
    expect(nextEmpty(used, third!.start)).toBe(first);
    expect(isEmpty(used.pictures, second!)).toBe(false);
    expect(nextEmpty(sampleCinematic, 0)).toBeUndefined();
  });

  it('stores nothing that could become another address', () => {
    const bad = (more: object) => ({ ...story(), pictures: [{ ...made('a'), ...more }] }) as Cinematic;
    expect(isCinematic(bad({}))).toBe(true);
    expect(isCinematic(bad({ file: '../cinematics' }))).toBe(false);
    expect(isCinematic(bad({ small: 'https://elsewhere' }))).toBe(false);
    expect(isCinematic(bad({ size: -1 }))).toBe(false);
  });
});
