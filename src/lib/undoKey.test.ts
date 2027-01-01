import { describe, expect, it } from 'vitest';

import { Typing, isUndoKey } from './undoKey';

const press = (key: string, held: Partial<Parameters<typeof isUndoKey>[0]> = {}) =>
  isUndoKey({ key, ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, ...held });

describe('the keys for Undo', () => {
  it('are Ctrl+Z and Cmd+Z, also with Caps Lock on', () => {
    expect(press('z', { ctrlKey: true })).toBe(true);
    expect(press('Z', { ctrlKey: true })).toBe(true);
    expect(press('z', { metaKey: true })).toBe(true);
  });

  it('are not a plain z or a combination that means something else', () => {
    expect(press('z')).toBe(false);
    expect(press('y', { ctrlKey: true })).toBe(false);
    expect(press('Z', { ctrlKey: true, shiftKey: true })).toBe(false);
    expect(press('z', { ctrlKey: true, altKey: true })).toBe(false);
  });
});

describe('whose Undo it is in a field', () => {
  it('is the cinematic’s in a field nobody wrote in, like the title of a shot just added', () => {
    expect(new Typing().isIn('')).toBe(false);
  });

  it('is the field’s while something is typed, and the cinematic’s once that is taken back', () => {
    const typing = new Typing();
    typing.write('');
    typing.write('L');
    expect(typing.isIn('La')).toBe(true);
    expect(typing.isIn('')).toBe(false);
  });

  it('is the cinematic’s after what was typed is accepted', () => {
    const typing = new Typing();
    typing.write('3');
    typing.settle();
    expect(typing.isIn('4')).toBe(false);
  });

  it('is the cinematic’s outside a field', () => {
    const typing = new Typing();
    typing.write('3');
    expect(typing.isIn(undefined)).toBe(false);
  });
});
