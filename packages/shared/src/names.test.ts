import { describe, expect, it } from 'vitest';
import { lineNameHint } from './names';

describe('lineNameHint', () => {
  it('shows the LINE name when it differs', () => {
    expect(lineNameHint('ต้น', 'Ton Sirichai')).toBe('Ton Sirichai');
  });
  it('hides it when it is the same name (ignoring case and spaces)', () => {
    expect(lineNameHint('Ton  ', 'ton')).toBeNull();
  });
  it('hides it for guests and missing names', () => {
    expect(lineNameHint('เพื่อนต้น', 'เพื่อนต้น x', true)).toBeNull();
    expect(lineNameHint('ต้น', '')).toBeNull();
    expect(lineNameHint('ต้น', null)).toBeNull();
  });
});
