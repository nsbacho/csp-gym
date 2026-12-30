import { createContext, useContext, useEffect, useRef, useState } from "react";
import { Blocks } from "./Blocks";
import { type Item, type Passage, partOf, type Program } from "./content";
import { FlowchartDrawing, FlowchartKey } from "./FlowchartDrawing";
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

/** True inside a question that shows its code, and the code in its options, as blocks. */
export const InBlocks = createContext(false);

export const Lines = ({ lines, label }: { lines: string[]; label: string }) => (useContext(InBlocks) ? <Blocks lines={lines} label={label} /> : (
  <pre className="code" tabIndex={0} aria-label={label}><code>{lines.map((l, i) => <Line key={i} text={l} />)}</code></pre>
));

function DataTable({ rows: [head, ...rows] }: { rows: string[][] }) {
  return (
    <table className="data">
      <thead><tr>{head!.map((cell) => <th key={cell} scope="col">{cell}</th>)}</tr></thead>
      <tbody>{rows.map((row) => <tr key={row.join()}>{row.map((cell, i) => <td key={i}>{cell}</td>)}</tr>)}</tbody>
    </table>
  );
}

const PassageText = ({ passage: { title, text, charts } }: { passage: Passage }) => (
  <div className="passage">
    <h2>{title}</h2>
    {text.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
    {charts && <><FlowchartKey />{charts.map((chart) => <FlowchartDrawing key={chart.title} chart={chart} />)}</>}
  </div>
);

/** Laid out like the Personalized Project Reference that students have on the exam. */
const ProjectReference = ({ program }: { program: Program }) => (
  <div className="passage">
    <h2>{program.title}</h2>
    {program.about.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
    <h3>Procedure</h3>
    <p className="part">i. The procedure</p><Lines lines={partOf(program, "procedure")} label="The procedure" />
    <p className="part">ii. Where it is called</p><Lines lines={partOf(program, "call")} label="Where the procedure is called" />
    <h3>List</h3>
    <p className="part">i. How data is stored in the list</p><Lines lines={partOf(program, "store")} label="How data is stored in the list" />
    <p className="part">ii. How the data in the list is used</p><Lines lines={partOf(program, "use")} label="How the data in the list is used" />
  </div>
);

function Listing({ item }: { item: Item }) {
  return (
    <>
      {item.passage && <PassageText passage={item.passage} />}
      {item.program && <ProjectReference program={item.program} />}
      {item.grid && <RobotGrid grid={item.grid} />}
      {item.network && <NetworkDrawing network={item.network} />}
      {item.table && <DataTable rows={item.table} />}
      {item.code.length > 0 && <Lines lines={item.code} label="Pseudocode" />}
    </>
  );
}

/**
 * The code for an exercise. Once most of it scrolls away, a button brings it back over the page. On a phone, a passage or a
 * project reference that the learner has already `read` starts closed, so that the question comes first.
 */
export function CodePanel({ item, read }: { item: Item; read?: boolean }) {
  const [closed, setClosed] = useState(() => read === true && (item.passage ?? item.program) !== undefined && !matchMedia("(min-width: 56rem)").matches);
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
  const what = item.passage ? "passage" : item.program || item.code.length > 0 ? "code" : item.grid ? "grid" : item.network ? "network" : "table";
  return (
    <>
      <div className="code-panel" ref={panel}>{closed ? <button type="button" className="open-passage" onClick={() => setClosed(false)}>{item.program ? "Show the project reference" : "Show the passage"}</button> : <Listing item={item} />}</div>
      {(what === "code" || what === "grid") && <p className="sheet"><a href={SHEET} target="_blank" rel="noreferrer">Exam reference sheet</a></p>}
      {away && <IconButton icon="code" label={what === "code" ? "Show code" : `Show the ${what}`} className="show-code" onClick={() => dialog.current!.showModal()} />}
      <dialog ref={dialog} className="code-dialog" aria-label={{ passage: "Passage", code: "Code", grid: "Grid", table: "Table", network: "Network" }[what]} onClick={(e) => e.target === dialog.current && dialog.current!.close()}>
        <div>
          <IconButton icon="cross" label="Back to the question" onClick={() => dialog.current!.close()} />
          <Listing item={item} />
        </div>
      </dialog>
    </>
  );
}
