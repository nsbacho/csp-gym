import { type Network, networkText } from "./content";

/** Drawn like the networks on the exam: a circle for each device and a line for each direct connection. */
export function NetworkDrawing({ network }: { network: Network }) {
  const { devices, links } = network;
  const places = Object.values(devices);
  const [columns, rows] = [0, 1].map((i) => Math.max(...places.map((p) => p[i]!))) as [number, number];
  const at = (name: string) => devices[name]!.map((n) => n * 20 - 10) as [number, number];
  return (
    <svg className="network" role="img" aria-label={networkText(network)} viewBox={`0 0 ${columns * 20} ${rows * 20}`} style={{ maxWidth: `${columns * 5.5}rem` }}>
      {links.map(([a, b]) => { const [[x1, y1], [x2, y2]] = [at(a), at(b)]; return <line key={a + b} x1={x1} y1={y1} x2={x2} y2={y2} />; })}
      {Object.keys(devices).map((name) => { const [x, y] = at(name); return <g key={name}><circle cx={x} cy={y} r="4.5" /><text x={x} y={y}>{name}</text></g>; })}
    </svg>
  );
}
