import { Mark } from "../brand/lockup";

/** Where the two arcs of letters are drawn from: below the board, so both bow upwards. */
const CENTER = { x: 240, y: 520 };

/** Letters evenly along an arc, each turned to stand on it. */
function arc(letters: string, radius: number, spread: number) {
  return Array.from(letters).map((letter, index) => {
    const angle = ((index / (letters.length - 1)) * 2 - 1) * spread;
    const radians = (angle * Math.PI) / 180;
    const x = CENTER.x + Math.sin(radians) * radius;
    const y = CENTER.y - Math.cos(radians) * radius;
    return { letter, transform: `translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${angle.toFixed(1)})` };
  });
}

const LETTERS = [...arc("ABCDEFGHIJKLM", 372, 32), ...arc("NOPQRSTUVWXYZ", 306, 36)];

/**
 * A letterboard with the mark lying on it as the pointer it is drawn from: a message arrives one letter at a time, and
 * nobody admits to pushing. docs/guidelines/brand.md#the-idea has the rest.
 */
export function LetterBoard() {
  return (
    <div className="letter-board" aria-hidden="true">
      <svg viewBox="0 0 480 400">
        <rect className="board-edge" x="1" y="1" width="478" height="398" rx="28" />
        <rect className="board-line" x="12" y="12" width="456" height="376" rx="19" />
        <text className="board-word" x="62" y="66">
          Yes
        </text>
        <text className="board-word" x="418" y="66">
          No
        </text>
        {LETTERS.map(({ letter, transform }) => (
          <text key={letter} className="board-letter" transform={transform}>
            {letter}
          </text>
        ))}
        {Array.from("1234567890").map((digit, index) => (
          <text key={digit} className="board-digit" x={123 + index * 26} y="314">
            {digit}
          </text>
        ))}
        <text className="board-word" x="240" y="358">
          Goodbye
        </text>
      </svg>
      <Mark className="board-pointer" />
    </div>
  );
}
