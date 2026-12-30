import { type Flowchart, flowchartText, type SHAPES } from "./content";

const [COLUMN, ROW, WIDTH] = [176, 90, 142];
const HEIGHTS = { oval: 34, io: 52, decision: 72, result: 52 };
/** How many characters fit on one line of a block. A decision gets narrower toward its top and bottom. */
export const FITS = { oval: 20, io: 18, decision: 15, result: 21 };
export const MOST_LINES = 3;

export function wrapped(text: string, most: number): string[] {
  const lines = [""];
  for (const word of text.split(" ")) {
    const last = lines.at(-1)!;
    if (last !== "" && last.length + 1 + word.length > most) lines.push(word);
    else lines[lines.length - 1] = last === "" ? word : `${last} ${word}`;
  }
  return lines;
}

function Shape({ kind, x, y, w, h }: { kind: keyof typeof SHAPES; x: number; y: number; w: number; h: number }) {
  const [l, r, t, b] = [x - w / 2, x + w / 2, y - h / 2, y + h / 2];
  if (kind === "oval") return <ellipse cx={x} cy={y} rx={w / 3} ry={h / 2} />;
  if (kind === "io") return <polygon points={`${l + 14},${t} ${r},${t} ${r - 14},${b} ${l},${b}`} />;
  if (kind === "decision") return <polygon points={`${x},${t} ${r},${y} ${x},${b} ${l},${y}`} />;
  return <rect x={l} y={t} width={w} height={h} />;
}

/** Drawn with the same kinds of blocks as the flowcharts on the exam. */
export function FlowchartDrawing({ chart }: { chart: Flowchart }) {
  const { title, blocks, arrows } = chart;
  const all = Object.values(blocks);
  const [columns, rows] = [2, 3].map((i) => Math.max(...all.map((b) => b[i] as number))) as [number, number];
  const at = (id: string) => { const [kind, , column, row] = blocks[id]!; return { kind, column, row, x: (column - .5) * COLUMN, y: (row - .5) * ROW, h: HEIGHTS[kind] }; };
  return (
    <figure className="flowchart">
      <figcaption>{title}</figcaption>
      <svg role="img" aria-label={flowchartText(chart)} viewBox={`${(COLUMN - WIDTH) / 2 - 1} 26 ${(columns - 1) * COLUMN + WIDTH + 2} ${rows * ROW - 42}`} style={{ maxWidth: `${columns * 13}rem` }}>
        {arrows.map(([from, to, label]) => {
          const [a, b] = [at(from), at(to)];
          const side = Math.sign(b.x - a.x);
          const down = b.y > a.y ? 1 : -1;
          // Straight down, straight across, or out of the side and then down.
          const points = side === 0 ? [[a.x, a.y + a.h / 2], [b.x, b.y - b.h / 2]]
            : a.row === b.row ? [[a.x + side * WIDTH / 2, a.y], [b.x - side * (WIDTH / 2 - (b.kind === "io" ? 7 : 0)), b.y]]
            : [[a.x + side * WIDTH / 2, a.y], [b.x, a.y], [b.x, b.y - down * b.h / 2]];
          const [[x1, y1], [x2, y2]] = points as [[number, number], [number, number]];
          const [end, before] = [points.at(-1)!, points.at(-2)!] as [[number, number], [number, number]];
          const [dx, dy] = [Math.sign(end[0] - before[0]), Math.sign(end[1] - before[1])];
          return (
            <g key={from + to}>
              <polyline points={points.join(" ")} />
              <polygon className="tip-of-arrow" points={`${end} ${end[0] - dx * 7 - dy * 4},${end[1] - dy * 7 - dx * 4} ${end[0] - dx * 7 + dy * 4},${end[1] - dy * 7 + dx * 4}`} />
              {label && (y1 === y2 ? <text x={x1 + side * 2} y={y1 - 9} style={{ textAnchor: side > 0 ? "start" : "end" }}>{label}</text>
                : <text x={(x1 + x2) / 2 + 5} y={(y1 + y2) / 2 - 1} style={{ textAnchor: "start" }}>{label}</text>)}
            </g>
          );
        })}
        {Object.entries(blocks).map(([id, [kind, text]]) => {
          const { x, y, h } = at(id);
          const lines = wrapped(text, FITS[kind]);
          return (
            <g key={id} className={`block-${kind}`}>
              <Shape kind={kind} x={x} y={y} w={WIDTH} h={h} />
              {lines.map((line, i) => <text key={i} x={x} y={y + (i - (lines.length - 1) / 2) * 14}>{line}</text>)}
            </g>
          );
        })}
      </svg>
    </figure>
  );
}

const KEY: [keyof typeof SHAPES, string][] = [["oval", "The start"], ["io", "An input or output step"], ["decision", "A decision. Follow Yes or No"], ["result", "The result"]];
export const FlowchartKey = () => (
  <ul className="flowchart-key">{KEY.map(([kind, meaning]) => (
    <li key={kind}><svg viewBox="0 0 44 26" aria-hidden="true"><Shape kind={kind} x={22} y={13} w={kind === "oval" ? 60 : 42} h={kind === "oval" ? 18 : kind === "decision" ? 24 : 18} /></svg>{meaning}</li>
  ))}</ul>
);
