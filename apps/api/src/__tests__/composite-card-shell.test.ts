/**
 * createCompositeCardShell Regression Tests
 *
 * Pins the M30 fix: the function used to mutate the shell's card_id via a type cast
 * after creation. It now accepts an optional `cardId` parameter so the orchestrator
 * can pre-generate the id without the hack.
 */

import { describe, it, expect } from 'vitest';
import { createCompositeCardShell } from '../modules/chat/card-entity.js';

describe('createCompositeCardShell', () => {
  it('generates a card_id when none is provided', () => {
    const shell = createCompositeCardShell('comparison', [], 'Test');
    expect(typeof shell.card_id).toBe('string');
    expect(shell.card_id.length).toBeGreaterThan(0);
  });

  it('uses the provided cardId verbatim (M30: no post-creation mutation)', () => {
    const myId = 'comp-fixed-id-12345';
    const shell = createCompositeCardShell('dashboard', [], 'Test', myId);
    expect(shell.card_id).toBe(myId);
  });

  it('produces different ids on consecutive auto-generation calls', () => {
    const a = createCompositeCardShell('comparison', [], 'A');
    const b = createCompositeCardShell('comparison', [], 'B');
    expect(a.card_id).not.toBe(b.card_id);
  });

  it('always returns shell-status with card_type=composite', () => {
    const shell = createCompositeCardShell('drill_down', [], 'Detail');
    expect(shell.status).toBe('shell');
    expect(shell.card_type).toBe('composite');
  });

  it('preserves the provided layout and title', () => {
    const shell = createCompositeCardShell('timeline', [], 'My Timeline');
    expect(shell.layout).toBe('timeline');
    expect(shell.title).toBe('My Timeline');
  });

  it('initializes shell_data and expected_fields to empty', () => {
    const shell = createCompositeCardShell('comparison', [], 'X');
    expect(shell.shell_data).toEqual({});
    expect(shell.expected_fields).toEqual([]);
  });
});
