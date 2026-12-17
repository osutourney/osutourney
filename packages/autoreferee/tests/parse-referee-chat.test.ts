import { describe, expect, it } from 'vitest';
import { parseRefereeChat } from '../src/referee/chat.js';

describe('parseRefereeChat', () => {
  it('parses lag abort command', () => {
    expect(parseRefereeChat('!abort')).toEqual({ kind: 'abort' });
    expect(parseRefereeChat('abort')).toEqual({ kind: 'abort' });
  });

  it('still parses yes/no used during abort votes', () => {
    expect(parseRefereeChat('!yes')).toEqual({ kind: 'si' });
    expect(parseRefereeChat('!no')).toEqual({ kind: 'no' });
  });

  it('parses match timeout and undo/repick', () => {
    expect(parseRefereeChat('!timeout')).toEqual({ kind: 'timeout' });
    expect(parseRefereeChat('!undo')).toEqual({ kind: 'undo' });
    expect(parseRefereeChat('!repick')).toEqual({ kind: 'undo' });
  });
});
