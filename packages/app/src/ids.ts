/**
 * Makes ids that sort, as text, in the order they were made, so a store's sorted keys list records in order.
 *
 * With `after`, the id also sorts after that one, which a clock that was ahead, as on another device, may have
 * made: a message must always sort after the one it follows.
 */
export type IdSource = (after?: string) => string;

const TIME_LENGTH = 10;
const RANDOM_LENGTH = 12;
// Crockford's base 32: digits and letters without I, L, O, and U, so ids sort as text in the order of their
// numbers and read without ambiguity.
const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const BASE = ALPHABET.length;
const ID_LENGTH = TIME_LENGTH + RANDOM_LENGTH;

export interface IdSourceOptions {
  /** Milliseconds since the epoch. */
  now: () => number;
  /** Fills the array with random bytes; `crypto.getRandomValues` in production. */
  fillRandom: (bytes: Uint8Array<ArrayBuffer>) => void;
}

function encodeTime(time: number): string {
  let rest = Math.floor(time);
  let encoded = "";
  for (let index = 0; index < TIME_LENGTH; index += 1) {
    encoded = ALPHABET.charAt(rest % BASE) + encoded;
    rest = Math.floor(rest / BASE);
  }
  return encoded;
}

function encodeRandom(bytes: Uint8Array): string {
  let encoded = "";
  for (const byte of bytes) {
    encoded += ALPHABET.charAt(byte % BASE);
  }
  return encoded;
}

/**
 * Creates a source of ids made of the time and random characters, 22 characters long.
 *
 * @remarks
 * Two ids made in the same millisecond, or after the clock went back, still sort in the order they were made:
 * the source then reuses the last time and increments the random part, as ULIDs do.
 */
export function createIdSource({ now, fillRandom }: IdSourceOptions): IdSource {
  let lastTime = -1;
  let lastRandom: number[] = [];

  const next = (earliest: number) => {
    const time = Math.max(now(), lastTime, earliest);
    if (time === lastTime) {
      lastRandom = increment(lastRandom);
    } else {
      const bytes = new Uint8Array(RANDOM_LENGTH);
      fillRandom(bytes);
      // Leave headroom in the first character so incrementing within one millisecond cannot overflow.
      lastRandom = [...encodeRandom(bytes)].map((char) => ALPHABET.indexOf(char));
      lastRandom[0] = (lastRandom[0] ?? 0) % (BASE / 2);
      lastTime = time;
    }
    return encodeTime(time) + lastRandom.map((digit) => ALPHABET.charAt(digit)).join("");
  };
  return (after = "") => {
    const id = next(0);
    if (id > after) {
      return id;
    }
    const time = decodeTime(after.slice(-ID_LENGTH));
    // One no source made cannot be followed by time, but whatever extends it sorts after it.
    return time === undefined ? `${after}${id}` : `${after.slice(0, -ID_LENGTH)}${next(time + 1)}`;
  };
}

/** The time an id was made at, or `undefined` for one no source made. */
function decodeTime(id: string): number | undefined {
  const digits = [...id].map((char) => ALPHABET.indexOf(char));
  if (digits.length !== ID_LENGTH || digits.includes(-1)) {
    return undefined;
  }
  const time = digits.slice(0, TIME_LENGTH).reduce((sum, digit) => sum * BASE + digit, 0);
  return time < BASE ** TIME_LENGTH - 1 ? time : undefined;
}

function increment(digits: number[]): number[] {
  const next = [...digits];
  for (let index = next.length - 1; index >= 0; index -= 1) {
    const digit = (next[index] ?? 0) + 1;
    if (digit < BASE) {
      next[index] = digit;
      return next;
    }
    next[index] = 0;
  }
  throw new RangeError("Too many ids were made in one millisecond");
}

/** The id source the browser and Node use: the real clock and the platform's secure random generator. */
export function createSystemIdSource(): IdSource {
  return createIdSource({
    now: () => Date.now(),
    fillRandom: (bytes) => {
      crypto.getRandomValues(bytes);
    },
  });
}
