import type { ReactNode } from "react";

// Draws pseudocode as nested blocks, like the "Block" entries on the exam reference sheet. The blocks are made from the
// text form, which stays the only version that is written down and checked.

interface Statement { head: string; body?: Statement[]; otherwise?: Statement[] }

/** Reads code with one statement or brace on each line, as every exercise has it. */
export function statements(lines: string[]): Statement[] {
  const rest = lines.map((line) => line.trim()).filter((line) => line !== "");
  const block = (): Statement[] => {
    const list: Statement[] = [];
    while (rest.length > 0 && rest[0] !== "}") {
      const statement: Statement = { head: rest.shift()! };
      if (rest[0] === "{") statement.body = braces();
      if (statement.head === "ELSE") list.at(-1)!.otherwise = statement.body!;
      else list.push(statement);
    }
    return list;
  };
  const braces = () => { rest.shift(); const body = block(); rest.shift(); return body; };
  return block();
}

const TOKENS = /"[^"]*"|[A-Za-z_]\w*|\d+(?:\.\d+)?|\S/g;
const CLOSING: Record<string, string> = { "(": ")", "[": "]" };

/** Where the bracket that opens at `from` closes. */
function closes(tokens: string[], from: number): number {
  let depth = 0;
  for (let i = from; i < tokens.length; i++) {
    if (tokens[i]! in CLOSING) depth++;
    else if (tokens[i] === ")" || tokens[i] === "]") depth--;
    if (depth === 0) return i;
  }
  return tokens.length - 1;
}

const Box = ({ tokens }: { tokens: string[] }) => <span className="b-box">{tokens.length > 0 ? <Expression tokens={tokens} /> : "\u00a0"}</span>;
/** A condition is rounded. The parentheses around it aren't needed any more. */
const Condition = ({ tokens }: { tokens: string[] }): ReactNode =>
  tokens[0] === "(" && closes(tokens, 0) === tokens.length - 1 ? <Condition tokens={tokens.slice(1, -1)} /> : <span className="b-condition"><Expression tokens={tokens} /></span>;

function Expression({ tokens }: { tokens: string[] }): ReactNode {
  for (const word of ["OR", "AND"]) {
    for (let i = 0; i < tokens.length; i++) {
      if (tokens[i]! in CLOSING) i = closes(tokens, i);
      else if (tokens[i] === word) return <><Condition tokens={tokens.slice(0, i)} /> {word} <Condition tokens={tokens.slice(i + 1)} /></>;
    }
  }
  if (tokens[0] === "NOT") return <>NOT <Condition tokens={tokens.slice(1)} /></>;
  const parts: ReactNode[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i]!;
    if (token in CLOSING) {
      const end = closes(tokens, i);
      const inside = tokens.slice(i + 1, end);
      const afterName = i > 0 && /^[A-Za-z_]/.test(tokens[i - 1]!) && tokens[i - 1] !== "MOD";
      if (token === "[") parts.push(<Box key={i} tokens={inside} />);
      else if (!afterName) parts.push(<span key={i}>{i > 0 && " "}(<Expression tokens={inside} />)</span>);
      // A procedure without arguments, such as MOVE_FORWARD, has no box.
      else if (inside.length > 0) parts.push(<Box key={i} tokens={inside} />);
      i = end;
    } else {
      const space = i > 0 && token !== "," ? " " : "";
      parts.push(<span key={i}>{space}{token}</span>);
    }
  }
  return parts;
}

function Head({ text }: { text: string }) {
  const [, word, rest] = /^(IF|REPEAT UNTIL|RETURN)?(.*)$/.exec(text)!;
  const tokens: string[] = rest!.match(TOKENS) ?? [];
  if (word === "IF" || word === "REPEAT UNTIL") return <>{word} <Condition tokens={tokens} /></>;
  const arrow = tokens.indexOf("←");
  if (arrow !== -1) return <><Expression tokens={tokens.slice(0, arrow)} /> ← <Expression tokens={tokens.slice(arrow + 1)} /></>;
  return <Expression tokens={word ? [word, ...tokens] : tokens} />;
}

const Block = ({ statement: { head, body, otherwise } }: { statement: Statement }) => (
  <div className={body ? "b-outer" : "b-statement"}>
    <div className="b-head"><Head text={head} /></div>
    {body && <Stack list={body} />}
    {otherwise && <><div className="b-head">ELSE</div><Stack list={otherwise} /></>}
  </div>
);
const Stack = ({ list }: { list: Statement[] }) => <div className="b-inner">{list.map((s, i) => <Block key={i} statement={s} />)}</div>;

export const Blocks = ({ lines, label }: { lines: string[]; label: string }) => (
  <div className="blocks" role="img" tabIndex={0} aria-label={`${label}, in block form:\n${lines.join("\n")}`}>
    <div className="b-program">{statements(lines).map((s, i) => <Block key={i} statement={s} />)}</div>
  </div>
);
