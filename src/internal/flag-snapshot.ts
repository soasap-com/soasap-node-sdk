/** Immutable in-memory view of all flags for one environment. */
export interface FlagSnapshot {
  readonly flags: Readonly<Record<string, unknown>>;
}

const invalidPayloadError = new Error('Invalid flags payload: root must be a JSON object.');

export function getInvalidPayloadError(): Error {
  return invalidPayloadError;
}

/**
 * Parses JSON whose root must be a plain object (`{}`). Arrays and scalars are rejected.
 */
export function parseFlagSnapshot(json: string): FlagSnapshot | null {
  if (!json || !json.trim()) {
    return null;
  }

  try {
    const root: unknown = JSON.parse(json);
    if (root === null || typeof root !== 'object' || Array.isArray(root)) {
      return null;
    }

    const flags: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(root)) {
      flags[key] = value;
    }

    return { flags: Object.freeze(flags) };
  } catch {
    return null;
  }
}
