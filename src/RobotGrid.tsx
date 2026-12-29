import { type Grid, gridText } from "./content";

const TURN = { right: 0, down: 90, left: 180, up: 270 };

/** Drawn like the grids on the exam: white squares are open, and a triangle shows the robot and the way it faces. */
export function RobotGrid({ grid }: { grid: Grid }) {
  const { rows, start: [row, column], facing } = grid;
  return (
    <svg className="robot-grid" role="img" aria-label={gridText(grid)} viewBox={`-.5 -.5 ${rows[0]!.length * 10 + 1} ${rows.length * 10 + 1}`} style={{ maxWidth: `${rows[0]!.length * 3.5}rem` }}>
      {rows.flatMap((squares, r) => [...squares].map((square, c) => (
        <rect key={`${r}-${c}`} className={square === "#" ? "wall" : square === "G" ? "goal" : "open"} x={c * 10} y={r * 10} width="10" height="10" />
      )))}
      <path className="robot" d="M-2.8 -3L3.4 0L-2.8 3Z" transform={`translate(${column * 10 - 5} ${row * 10 - 5}) rotate(${TURN[facing]})`} />
    </svg>
  );
}
