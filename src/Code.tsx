import { useEffect, useRef, useState } from "react";
import type { Item } from "./content";
import { IconButton } from "./Icon";
import { NetworkDrawing } from "./NetworkDrawing";
import { RobotGrid } from "./RobotGrid";

const TOKEN = /("[^"]*")|\b(IF|ELSE|REPEAT|TIMES|UNTIL|FOR|EACH|IN|PROCEDURE|RETURN|NOT|AND|OR|MOD|true|false)\b|\b([A-Z][A-Z_]+)\b|\b(\d+(?:\.\d+)?)\b/g;
const KINDS = ["string", "keyword", "type", "number"];
/** What students get with the exam. It explains every instruction that the pseudocode uses. */
const SHEET = "https://apcentral.collegeboard.org/media/pdf/ap-computer-science-principles-exam-reference-sheet.pdf";

function Line({ text }: { text: string }) {
  const pieces = [];
  let from = 0;
  for (const match of text.matchAll(TOKEN)) {
    if (match.index > from) pieces.push(text.slice(from, match.index));
    const kind = KINDS[match.slice(1).findIndex((group) => group !== undefined)];
    pieces.push(<span key={match.index} className={`t-${kind}`}>{match[0]}</span>);
    from = match.index + match[0].length;
  }
  pieces.push(text.slice(from));
  return <span className="line">{pieces}{"\n"}</span>;
}

/** Text with `code` in backticks. */
export const Prose = ({ children }: { children: string }) =>
  children.split("`").map((piece, i) => (i % 2 ? <code key={i}>{piece}</code> : piece));

export const Lines = ({ lines, label }: { lines: string[]; label: string }) => (
  <pre className="code" tabIndex={0} aria-label={label}><code>{lines.map((l, i) => <Line key={i} text={l} />)}</code></pre>
);

function DataTable({ rows: [head, ...rows] }: { rows: string[][] }) {
  return (
    <table className="data">
      <thead><tr>{head!.map((cell) => <th key={cell} scope="col">{cell}</th>)}</tr></thead>
      <tbody>{rows.map((row) => <tr key={row.join()}>{row.map((cell, i) => <td key={i}>{cell}</td>)}</tr>)}</tbody>
    </table>
  );
}

function Listing({ item }: { item: Item }) {
  return (
    <>
      {item.grid && <RobotGrid grid={item.grid} />}
      {item.network && <NetworkDrawing network={item.network} />}
      {item.table && <DataTable rows={item.table} />}
      {item.code.length > 0 && <Lines lines={item.code} label="Pseudocode" />}
    </>
  );
}

/** The code for an exercise. Once most of it scrolls away, a button brings it back over the page. */
export function CodePanel({ item }: { item: Item }) {
  const panel = useRef<HTMLDivElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const [away, setAway] = useState(false);
  useEffect(() => {
    const look = () => {
      const { top, bottom } = panel.current!.getBoundingClientRect();
      setAway(top < 0 && bottom < innerHeight / 2);
    };
    look();
    addEventListener("scroll", look, { passive: true });
    addEventListener("resize", look);
    return () => { removeEventListener("scroll", look); removeEventListener("resize", look); };
  }, []);
  const what = item.code.length > 0 ? "code" : item.grid ? "grid" : item.network ? "network" : "table";
  return (
    <>
      <div className="code-panel" ref={panel}><Listing item={item} /></div>
      {(what === "code" || what === "grid") && <p className="sheet"><a href={SHEET} target="_blank" rel="noreferrer">Exam reference sheet</a></p>}
      {away && <IconButton icon="code" label={what === "code" ? "Show code" : `Show the ${what}`} className="show-code" onClick={() => dialog.current!.showModal()} />}
      <dialog ref={dialog} className="code-dialog" aria-label={{ code: "Code", grid: "Grid", table: "Table", network: "Network" }[what]} onClick={(e) => e.target === dialog.current && dialog.current!.close()}>
        <div>
          <IconButton icon="cross" label="Back to the question" onClick={() => dialog.current!.close()} />
          <Listing item={item} />
        </div>
      </dialog>
    </>
  );
}
