import { useState } from 'react';
import { useSide } from '../shared/side.tsx';
import type { Choice, Work } from '../shared/types.ts';
import { measure } from '../shared/words.ts';
import { Pick } from '../ui/index.tsx';

type Piece = 'sofa' | 'bed' | 'desk';
/** Real furniture, in centimeters. `over` is where the wall above it begins. */
const PIECES: Record<Piece, { name: string; words: string; wide: number; over: number }> = {
  sofa: { name: 'Sofa', words: 'a sofa 7 ft wide', wide: 213, over: 82 },
  bed: { name: 'Bed', words: 'a queen bed', wide: 160, over: 110 },
  desk: { name: 'Desk', words: 'a desk 4½ ft wide', wide: 137, over: 74 },
};
const WALLS: [string, string][] = [['244', '8 ft'], ['305', '10 ft'], ['396', '13 ft'], ['488', '16 ft']];
const CEILING = 260, FLOOR = 22, EYE = 150;

/** Drawn from the floor up: x from the middle of the piece, y above the floor. Every number is a centimeter. */
function Furniture({ piece }: { piece: Piece }) {
  const box = (x: number, y: number, w: number, h: number, r = 3) => <rect key={`${x} ${y} ${w}`} x={x} y={-y - h} width={w} height={h} rx={r} />;
  if (piece === 'sofa') return <>{[box(-90, 30, 180, 52, 9), box(-88, 26, 88, 22, 5), box(0, 26, 88, 22, 5), box(-106.5, 12, 22, 50, 9), box(84.5, 12, 22, 50, 9), box(-88, 12, 176, 15, 3), box(-98, 0, 5, 12, 1), box(93, 0, 5, 12, 1)]}</>;
  if (piece === 'bed') return <>{[box(-80, 20, 160, 90, 7), box(-68, 50, 62, 26, 10), box(6, 50, 62, 26, 10), box(-80, 8, 160, 50, 9), box(-76, 0, 6, 8, 1), box(70, 0, 6, 8, 1)]}</>;
  return <>{[box(-68.5, 71, 137, 3.5, 1), box(-65, 0, 4, 71, 1), box(61, 0, 4, 71, 1), box(20, 52, 41, 19, 2), box(-56, 74.5, 16, 2, 1), box(-49, 76, 2, 34, 1), box(-58, 108, 20, 11, 5), box(-24, 0, 4, 42, 1), box(8, 0, 4, 42, 1), box(-27, 40, 42, 6, 3), box(-24, 46, 36, 44, 6)]}</>;
}

/** The work on a wall, drawn in centimeters, so what looks big here is big at home. */
export function Room({ work, choice }: { work: Work; choice: Choice }) {
  const { picture } = useSide(), [piece, setPiece] = useState<Piece>('sofa'), [wall, setWall] = useState('305');
  const across = Number(wall), w = choice.width / 10, h = choice.height / 10, middle = across / 2, { over, words } = PIECES[piece];
  // Galleries hang the middle at eye level. Above furniture it needs a hand's width of air, and a ceiling is a ceiling.
  const center = Math.min(Math.max(EYE, over + 18 + h / 2), CEILING - 8 - h / 2);
  const feet = WALLS.find(([v]) => v === wall)![1], fits = w <= across - 10 && h <= CEILING - 16;
  return (
    <section className="tile room" aria-labelledby="room">
      <div>
        <h2 id="room">On your wall</h2>
        <p className="soft">{`${measure(choice.width, choice.height)}, drawn to scale.`}</p>
        <Pick label="Above" options={(Object.keys(PIECES) as Piece[]).map(p => [p, PIECES[p].name])} value={[piece]} onChange={([p]) => p && setPiece(p)} />
        <Pick label="Your wall is" options={WALLS} value={[wall]} onChange={([v]) => v && setWall(v)} />
        {!fits && <p>This work is too large for that wall.</p>}
      </div>
      <svg role="img" aria-label={`${work.title}, ${measure(choice.width, choice.height)}, above ${words} on a wall ${feet} wide.`} viewBox={`0 0 ${across} ${CEILING + FLOOR}`}>
        <rect className="paint" width={across} height={CEILING} />
        <rect className="floor" y={CEILING} width={across} height={FLOOR} />
        <g transform={`translate(${middle - w / 2} ${CEILING - center - h / 2})`}>
          <rect className="shade" x={-0.6} y={0.6} width={w + 1.2} height={h + 1.4} rx={0.6} />
          <image href={picture(work.image)} width={w} height={h} preserveAspectRatio="xMidYMid slice" />
        </g>
        <g className="furniture" transform={`translate(${middle} ${CEILING})`}><Furniture piece={piece} /></g>
      </svg>
    </section>
  );
}
