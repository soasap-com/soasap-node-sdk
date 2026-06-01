import { describe, expect, it } from 'vitest';
import { parseFlagSnapshot } from '../src/internal/flag-snapshot.js';

describe('parseFlagSnapshot', () => {
  it('parses flat object', () => {
    const snap = parseFlagSnapshot('{"a":true,"b":42,"c":"x"}');
    expect(snap).not.toBeNull();
    expect(snap!.flags.a).toBe(true);
    expect(snap!.flags.b).toBe(42);
    expect(snap!.flags.c).toBe('x');
  });

  it('rejects array root', () => {
    expect(parseFlagSnapshot('[1,2]')).toBeNull();
  });

  it('rejects scalar root', () => {
    expect(parseFlagSnapshot('"hi"')).toBeNull();
    expect(parseFlagSnapshot('42')).toBeNull();
    expect(parseFlagSnapshot('null')).toBeNull();
  });

  it('rejects invalid JSON', () => {
    expect(parseFlagSnapshot('{bad')).toBeNull();
  });

  it('rejects empty input', () => {
    expect(parseFlagSnapshot('')).toBeNull();
    expect(parseFlagSnapshot('   ')).toBeNull();
  });
});
