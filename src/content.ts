// The exercise format, as described in docs/exercise-format.md, and the exercises built into the app.
import writtenPack from "../content/pseudocode/written.json";
import passagePack from "../content/pseudocode/passages.json";
import algorithms from "../content/pseudocode/algorithms.json";
import impact from "../content/pseudocode/impact.json";
import networks from "../content/pseudocode/networks.json";
import algorithms2 from "../content/pseudocode/algorithms-2.json";
import creative from "../content/pseudocode/creative.json";
import data from "../content/pseudocode/data.json";
import topicList from "../content/topics.json";

export interface Slip { says: string; why: string }
export interface WrongValue { text?: string; error?: boolean; why: string }
/** One choice of a multiple choice question. It shows exactly one of text, code and call. */
export interface Option { text?: string; code?: string[]; call?: string; correct?: boolean; why: string }

export type AnswerKey =
  /** With `point`, it is scored like a written response on the exam: one point, and only for a complete answer. */
  | { kind: "explain"; code?: boolean; point?: boolean; model: string; lookFor: string[]; slips: Slip[] }
  | { kind: "value"; expected?: string; throws?: string; canError?: boolean; commonWrong: WrongValue[] }
  | { kind: "output"; expected: string; commonWrong: { text: string; why: string }[] }
  | { kind: "trace"; columns: string[]; rows: string[][]; commonWrong: { rows: string[][]; why: string }[] }
  /** `pick` is how many options are correct, when that isn't one. */
  | { kind: "choice"; pick?: number; options: Option[] };

export interface Question { id: string; prompt: string; input?: string; explanation?: string; answer: AnswerKey }

/** A grid for the robot. In `rows`, # is a black square, . is an open one and G is the goal. Rows and columns count from 1. */
export interface Grid { rows: string[]; start: [row: number, column: number]; facing: "up" | "right" | "down" | "left" }

/** A drawing of connected devices. `devices` gives each one a column and a row, and each link names its two ends. */
export interface Network { devices: Record<string, [column: number, row: number]>; links: [from: string, to: string][] }

export const SHAPES = { oval: "Start", io: "Input or output", decision: "Decision", result: "Result" } as const;
/** Each block has its kind, its text, and a column and a row. An arrow can have a label, for the way out of a decision. */
export interface Flowchart { title: string; blocks: Record<string, [kind: keyof typeof SHAPES, text: string, column: number, row: number]>; arrows: [from: string, to: string, label?: string][] }
/** A text about a computing innovation, with five questions, like the one on the exam. */
export interface Passage { id: string; title: string; text: string[]; charts?: Flowchart[] }

/** The first and the last line of some code, counted from 1. */
type Span = [from: number, to: number];
/** A program that stands in for the learner's own one in written responses. `reference` marks the parts of a Personalized Project Reference. */
export interface Program { id: string; title: string; about: string[]; code: string[]; reference: { procedure: Span; call: Span; store: Span; use: Span } }

export type Change = [from: string, to: string][];
interface SnippetQuestion extends Question {
  type: ExerciseType;
  intro?: string;
  change?: Change;
  picture?: string[];
  deeper?: Omit<Question, "id"> & { topics?: string[] };
}
/** The parts of the exam. More are added here as their exercises are written. */
export const SECTIONS = {
  creative: "Creative Development",
  data: "Data",
  algorithms: "Algorithms and Programming",
  networks: "Computer Systems and Networks",
  impact: "Impact of Computing",
  passages: "Reading passages",
  written: "Written responses",
} as const;
export type SectionId = keyof typeof SECTIONS;

export const DIFFICULTIES = ["easy", "medium", "hard"] as const;
export type Difficulty = typeof DIFFICULTIES[number];

/** Some code, or a situation, that can come back later with a different question. */
export interface Snippet {
  id: string;
  section: SectionId;
  difficulty: Difficulty;
  title: string;
  /** The id of the passage that the questions are about. The follow-up stands alone. */
  passage?: string;
  /** The id of the program that the prompts are about. They have no follow-ups. */
  program?: string;
  intro?: string;
  grid?: Grid;
  table?: string[][];
  network?: Network;
  code: string[];
  /** Numbers of topics in the course description. A question, a "Go deeper" question or a follow-up can have its own. */
  topics: string[];
  /** Shows the code in the block form of the exam. */
  blocks?: boolean;
  takeaway: string;
  questions: SnippetQuestion[];
  followUp?: { intro?: string; grid?: Grid; table?: string[][]; network?: Network; code: string[]; blocks?: boolean; topics?: string[]; question: Question & { type: ExerciseType } };
}

export type PartName = "main" | "deeper";

/** What one screen shows: some code and one question about it. */
export interface Item {
  id: string;
  part: PartName;
  kind: "question" | "deeper" | "followUp";
  /** The snippet it belongs to. A missed question brings back this snippet's follow-up. */
  snippet: string;
  section: SectionId;
  type: ExerciseType;
  /** What it assesses, as numbers of topics in the course description. */
  topics: string[];
  difficulty: Difficulty;
  title: string;
  intro?: string;
  grid?: Grid;
  /** Rows of cells. The first row is the heading. */
  table?: string[][];
  network?: Network;
  passage?: Passage;
  program?: Program;
  /** Empty when the question is about a grid, a table or only an idea. */
  code: string[];
  /** True when the code is shown in block form. */
  blocks?: boolean;
  /** True when the code differs from the snippet's own version. */
  changed: boolean;
  questions: [Question];
  picture?: string[];
  takeaway: string;
}

export const TYPES = {
  "output-prediction": "Predicting output",
  "code-tracing": "Tracing code",
  "algorithm-recognition": "What the code does",
  "logical-error": "Finding errors",
  "comparing-solutions": "Comparing code",
  "completing-code": "Completing code",
  summarizing: "Summarizing code",
  "key-ideas": "Key ideas",
  "written-1": "Written response 1",
  "written-2a": "Written response 2(a)",
  "written-2b": "Written response 2(b)",
  "written-2c": "Written response 2(c)",
} as const;
export type ExerciseType = keyof typeof TYPES;

export const TOPICS: Record<string, { name: string; about: string }> = topicList.topics;
export const BIG_IDEAS: Record<string, string> = topicList.bigIdeas;
/** How much of the multiple-choice section each big idea is, in percent. From the course description. */
export const WEIGHTS: Record<string, string> = { 1: "10–13%", 2: "17–22%", 3: "30–35%", 4: "11–15%", 5: "21–26%" };

/** The big ideas and topics that some questions assess, in the order of the course description. */
export function assessed(numbers: string[]): { bigIdea: string; topics: { number: string; name: string; about: string }[] }[] {
  return Object.entries(topicList.bigIdeas).flatMap(([n, name]) => {
    const topics = numbers.filter((t) => t.startsWith(`${n}.`)).map((number) => ({ number, ...topicList.topics[number as keyof typeof topicList.topics] }));
    return topics.length > 0 ? [{ bigIdea: `Big idea ${n}: ${name}`, topics }] : [];
  });
}

/** Applies a question's changes to the snippet's code. The checker makes sure each old text appears once. */
export const changedCode = (code: string[], change: Change = []) =>
  change.reduce((text, [from, to]) => text.replace(from, () => to), code.join("\n")).split("\n");

export const PASSAGES: Passage[] = Object.entries(passagePack.passages).map(([id, passage]) => ({ id, ...passage as unknown as Omit<Passage, "id"> }));
export const PROGRAMS: Program[] = Object.entries(writtenPack.programs).map(([id, { title, about, code, reference }]) => ({ id, title, about, code, reference: reference as unknown as Program["reference"] }));

/** One part of a program, moved to the left edge. */
export function partOf({ code, reference }: Program, part: keyof Program["reference"]): string[] {
  const [from, to] = reference[part];
  const lines = code.slice(from - 1, to);
  const pad = lines[0]!.search(/\S/);
  return lines.map((line) => line.slice(pad));
}

function itemsOf(snippet: Snippet): Item[] {
  const { id, section, difficulty, takeaway, topics, grid, table, network, blocks } = snippet;
  const program = PROGRAMS.find((p) => p.id === snippet.program);
  const passage = PASSAGES.find((p) => p.id === snippet.passage);
  const shared = { snippet: id, section, difficulty, takeaway, topics };
  const mains = snippet.questions.flatMap((q): Item[] => {
      const main: Item = {
        ...shared, grid, table, network, blocks, ...(passage && { passage }), ...(program && { program }), code: snippet.code.length ? changedCode(snippet.code, q.change) : [], id: `${id}.${q.id}`, part: "main", kind: "question",
        type: q.type, title: snippet.title, intro: q.intro ?? snippet.intro, changed: q.change !== undefined, questions: [q], picture: q.picture,
      };
      return q.deeper ? [main, { ...main, part: "deeper", kind: "deeper", picture: undefined, topics: q.deeper.topics ?? topics, questions: [{ ...q.deeper, id: "deeper" }] }] : [main];
    });
  if (!snippet.followUp) return mains;
  const { question, ...followUpCode } = snippet.followUp;
  return [
    ...mains,
    {
      ...shared, ...followUpCode, id: `${id}.follow-up`, part: "main", kind: "followUp",
      type: question.type, title: followUpCode.code.length > 0 || followUpCode.grid ? "Same trap, different code" : "Same trap, different question", changed: false, questions: [question],
    },
  ];
}

// Listed by hand, because the server also uses this file and can't search folders.
const packs = [creative, data, algorithms, algorithms2, networks, impact, passagePack, writtenPack] as unknown as { section: SectionId; snippets: Omit<Snippet, "section">[] }[];
// Never remove a snippet or change an id, because saved progress refers to it.
export const SNIPPETS: Snippet[] = packs.flatMap(({ section, snippets }) => snippets.map((s) => ({ ...s, section })));

export const ITEMS: Item[] = SNIPPETS.flatMap(itemsOf);
const byKey = new Map(ITEMS.map((item) => [`${item.id}/${item.part}`, item]));

export const findItem = (id: string, part: PartName) => byKey.get(`${id}/${part}`);
export const followUpOf = (snippet: string) => findItem(`${snippet}.follow-up`, "main")!;
export const findSnippet = (id: string) => SNIPPETS.find((s) => s.id === id);

export const LETTERS = ["A", "B", "C", "D"];
/** What an option says, as plain text. */
export const optionText = ({ text, code, call }: Option) => text ?? (call !== undefined ? `\`${call}\`` : `\n${code!.join("\n")}`);

const SQUARES = { "#": "a black square", ".": "an open square", G: "the gray square" } as Record<string, string>;

/** The grid in words, for screen readers and for the AI. */
export function gridText({ rows, start, facing }: Grid): string {
  const lines = rows.map((row, r) => `Row ${r + 1} from the top: ${[...row].map((square, c) => (r + 1 === start[0] && c + 1 === start[1] ? "the robot" : SQUARES[square])).join(", ")}.`);
  return `A grid with ${rows.length} rows and ${rows[0]!.length} columns. The robot faces ${facing}.\n${lines.join("\n")}`;
}

/** The network in words, for screen readers and for the AI. */
export const networkText = ({ devices, links }: Network) =>
  `A network with the devices ${Object.keys(devices).join(", ")}. Direct connections: ${links.map(([a, b]) => `${a} and ${b}`).join("; ")}.`;

/** A flowchart in words, for screen readers and for the AI. */
export const flowchartText = ({ title, blocks, arrows }: Flowchart) => [`Flowchart: ${title}`, ...Object.entries(blocks).map(([id, [kind, text]]) => {
  const next = arrows.filter(([from]) => from === id).map(([, to, label]) => `${label ? `${label}: ` : ""}go to "${blocks[to]![1]}"`);
  return `- ${kind === "decision" ? "Decision: " : kind === "result" ? "Result: " : ""}${text}${next.length > 0 ? ` (${next.join("; ")})` : ""}`;
})].join("\n");

/** The passage with its flowcharts in words, for the AI. */
export const passageText = ({ title, text, charts = [] }: Passage) => [title, ...text, ...charts.map(flowchartText)].join("\n\n");

/** The program that written responses are about, for the AI. */
export const programText = ({ title, about, code }: Program) => [title, ...about, `The code of the program:\n${code.join("\n")}`].join("\n\n");

/** A table as plain text, one row per line. */
export const tableText = (rows: string[][]) => rows.map((row) => row.join(" | ")).join("\n");
