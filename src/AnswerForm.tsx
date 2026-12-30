import type { ReactNode } from "react";
import { Lines, Prose } from "./Code";
import { CodeBox } from "./CodeBox";
import { type AnswerKey, LETTERS, type Option } from "./content";
import { MAX_ANSWER } from "./feedback";
import { IconButton } from "./Icon";
import type { Answer } from "./marking";
import { plain } from "./plain";

/** `extra` goes inside the answer box, for the kinds of answer that isOneLine names. */
interface Props { answerKey: AnswerKey; answer: Answer; labelledBy: string; extra?: ReactNode; onChange: (answer: Answer) => void }

/** These answers fit in one box, with the check button beside it. */
export const isOneLine = (key: AnswerKey) => key.kind === "value" || key.kind === "output";

/** What an option shows after its letter. */
export const OptionBody = ({ option: { text, code, call }, letter }: { option: Option; letter: string }) =>
  code ? <Lines lines={code} label={`Option ${letter}`} /> : <span><Prose>{text ?? `\`${call}\``}</Prose></span>;

export function AnswerForm({ answerKey: key, answer, labelledBy, extra, onChange }: Props) {
  if (key.kind === "choice" && answer.kind === "choice") {
    const { pick = 1, options } = key;
    const choose = (i: number) => onChange({
      kind: "choice",
      picked: pick === 1 ? [i] : answer.picked.includes(i) ? answer.picked.filter((p) => p !== i) : [...answer.picked, i].sort((a, b) => a - b),
    });
    return (
      <div className="options" role={pick === 1 ? "radiogroup" : "group"} aria-labelledby={labelledBy}>
        {options.map((option, i) => {
          const picked = answer.picked.includes(i);
          return (
            <label key={i} className={picked ? "option picked" : "option"}>
              <input type={pick === 1 ? "radio" : "checkbox"} name={labelledBy} checked={picked} disabled={pick > 1 && !picked && answer.picked.length === pick} onChange={() => choose(i)} />
              <strong>{LETTERS[i]}</strong>
              <OptionBody option={option} letter={LETTERS[i]!} />
            </label>
          );
        })}
      </div>
    );
  }
  if (key.kind === "value" && answer.kind === "value") {
    return (
      <span className="field">
        <input {...plain} className="mono" aria-labelledby={labelledBy} disabled={answer.error}
          value={answer.error ? "" : answer.text} placeholder={answer.error ? "causes an error" : ""}
          onChange={(e) => onChange({ ...answer, text: e.target.value })} />
        {key.canError && <IconButton icon="error" label="It causes an error" aria-pressed={answer.error} onClick={() => onChange({ ...answer, error: !answer.error })} />}
        {extra}
      </span>
    );
  }
  if (key.kind === "trace" && answer.kind === "trace") {
    const setCell = (r: number, c: number, value: string) =>
      onChange({ kind: "trace", rows: answer.rows.map((row, i) => (i === r ? row.map((cell, j) => (j === c ? value : cell)) : row)) });
    const add = () => onChange({ kind: "trace", rows: [...answer.rows, key.columns.map(() => "")] });
    return (
      <div className="trace">
        <table>
          <thead><tr>{key.columns.map((c) => <th key={c} scope="col"><code>{c}</code></th>)}<td /></tr></thead>
          <tbody>
            {answer.rows.map((row, r) => (
              <tr key={r}>
                {row.map((cell, c) => (
                  <td key={c}><input {...plain} className="mono" aria-label={`${key.columns[c]}, row ${r + 1}`} value={cell}
                    onChange={(e) => setCell(r, c, e.target.value)} /></td>
                ))}
                <td><IconButton icon="cross" label={`Remove row ${r + 1}`} disabled={answer.rows.length === 1}
                  onClick={() => onChange({ kind: "trace", rows: answer.rows.filter((_, i) => i !== r) })} /></td>
              </tr>
            ))}
          </tbody>
        </table>
        <IconButton icon="plus" label="Add row" onClick={add} />
      </div>
    );
  }
  if (answer.kind !== "output" && answer.kind !== "explain") return null;
  if (key.kind === "explain" && key.code) {
    return <CodeBox value={answer.text} labelledBy={labelledBy} onChange={(text) => onChange({ kind: "explain", text })} />;
  }
  const code = answer.kind === "output";
  const box = (
    <textarea autoCapitalize="none" {...(code ? plain : {})} className={code ? "mono" : undefined} rows={code ? 1 : key.kind === "explain" && key.point ? 9 : 3} maxLength={code ? undefined : MAX_ANSWER} aria-labelledby={labelledBy}
      value={answer.text} onChange={(e) => onChange({ kind: answer.kind, text: e.target.value })} />
  );
  return code ? <span className="field">{box}{extra}</span> : box;
}
