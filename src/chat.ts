import { findItem, gridText, networkText, passageText, programText, tableText, type Item, LETTERS, optionText, type Question, TYPES } from "./content";
import { shortId } from "./flags";
import type { Answer } from "./marking";
import type { Attempt, Flag } from "./progress";

const VERDICTS = { correct: "Correct", partly: "Partly correct", missed: "Missed" };
const RATERS = { app: "marked by the app", self: "my own rating", ai: "marked by AI" };

/** The options of a multiple choice question that pass the test, one after the other. */
export const describeOptions = ({ answer }: Question, wanted: (i: number) => boolean = () => true) =>
  answer.kind === "choice" ? answer.options.flatMap((option, i) => (wanted(i) ? [`${LETTERS[i]}. ${optionText(option)}`] : [])).join("\n") : "";

export function describeAnswer(question: Question, answer: Answer | undefined): string {
  if (!answer) return "(no answer)";
  const key = question.answer;
  if (answer.kind === "choice") return describeOptions(question, (i) => answer.picked.includes(i)) || "(no answer)";
  if (answer.kind === "trace" && key.kind === "trace") {
    return [key.columns.join(" | "), ...answer.rows.map((r) => r.join(" | "))].join("\n");
  }
  if (answer.kind === "value" && answer.error) return "It causes an error.";
  return ("text" in answer && answer.text.trim()) || "(no answer)";
}

export function describeKey(question: Question): string {
  const key = question.answer;
  switch (key.kind) {
    case "explain": return key.model;
    case "output": return key.expected;
    case "value": return key.throws ?? key.expected!;
    case "choice": return describeOptions(question, (i) => key.options[i]!.correct === true);
    case "trace": return [key.columns.join(" | "), ...key.rows.map((r) => r.join(" | "))].join("\n");
  }
}

/** Everything a tutor needs to discuss one attempt, as text to paste into a chat. */
export function chatText(item: Item, attempt: Attempt): string {
  const questions = item.questions.map((q) => {
    const rating = attempt.ratings[q.id];
    return [
      "### Question", q.input && !q.prompt.includes(`\`${q.input}\``) ? `${q.prompt} \`${q.input}\`` : q.prompt,
      ...(q.answer.kind === "choice" ? [describeOptions(q)] : []),
      "**My answer:**", describeAnswer(q, attempt.answers[q.id]),
      ...(attempt.thinking?.[q.id] ? ["**My thinking:**", attempt.thinking[q.id]!] : []),
      "**Answer key:**", describeKey(q),
      ...(rating ? [`**Result:** ${VERDICTS[rating.verdict]} (${RATERS[rating.by]})`] : []),
    ].join("\n\n");
  });
  return [
    "Act as my AP Computer Science Principles coach. I just answered the question below, which uses the pseudocode from the exam reference sheet. Evaluate my reasoning, not only my final answer. "
      + "Point out any misconception I may not have noticed, with a counterexample if you can. Then ask me whether I want to discuss anything.",
    `## ${TYPES[item.type]}, ${item.difficulty}: ${item.title}`,
    ...(item.intro ? [item.intro] : []),
    ...(item.passage ? [passageText(item.passage)] : []),
    ...(item.program ? [programText(item.program)] : []),
    ...(item.grid ? [gridText(item.grid)] : []),
    ...(item.network ? [networkText(item.network)] : []),
    ...(item.table ? [tableText(item.table)] : []),
    ...(item.code.length > 0 ? [`\`\`\`\n${item.code.join("\n")}\n\`\`\``] : []),
    ...questions,
  ].join("\n\n");
}

export const flagsText = (flags: Flag[]) => [
  "Problems I flagged in CSP Gym:",
  ...flags.map((f) => `- ${findItem(f.exerciseId, f.part)?.title ?? f.exerciseId} (${f.exerciseId}${f.part === "main" ? "" : `, ${f.part}`}, #${shortId(f)}): ${f.note || "no note"}`),
].join("\n");
