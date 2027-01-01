// The numbers behind the Analytics tab and the AI assessment. Nothing here draws or sends anything.
import { findItem, findSnippet, type Item, ITEMS, type PartName, type SectionId, SECTIONS, TOPICS } from "./content";
import { type Attempt, counts, EXAM_SECONDS, isRated, itemOf, openSession, overall, type Progress, reviewIds } from "./progress";

/** With fewer questions than this, a topic gets no percentage, because one lucky or unlucky answer would change it too much. */
export const ENOUGH = 4;
/** An AI assessment needs at least this many answers. */
export const ENOUGH_TO_ASSESS = 10;
/** Longer than this, the learner has most likely taken a break. */
const LONGEST = 15 * 60;

export interface Tally { right: number; total: number }
export interface Counted { attempt: Attempt; item: Item; correct: boolean; /** The first answer ever to a main question. */ first: boolean; kind: "first" | "followUp" | "review" | "other" }

const tally = (answers: Counted[]): Tally => ({ right: answers.filter((a) => a.correct).length, total: answers.length });
export const percent = ({ right, total }: Tally) => Math.round((right / total) * 100);

/** Every rated answer that counts, oldest first. Those in an open endurance session wait for its end, like their feedback. */
export function counted(progress: Progress): Counted[] {
  const reviewed = reviewIds(progress);
  const open = openSession(progress)?.session;
  const seen = new Set<string>();
  return progress.attempts.flatMap((attempt) => {
    const item = itemOf(attempt);
    if (!item) return [];
    const key = `${item.id}/${item.part}`;
    const first = item.kind === "question" && !seen.has(key);
    seen.add(key);
    if (!counts(progress, attempt) || !isRated(attempt, item) || (open?.mode === "endurance" && attempt.session?.id === open.id)) return [];
    const kind = reviewed.has(attempt.id) ? "review" : first ? "first" : item.kind === "followUp" ? "followUp" : "other";
    return [{ attempt, item, correct: overall(attempt) === "correct", first, kind } satisfies Counted];
  });
}

/** The latest answer to each question, so that repeating one doesn't count twice. */
const newest = (answers: Counted[]) => [...new Map(answers.map((a) => [`${a.item.id}/${a.item.part}`, a])).values()];
/** Written responses are scored by other rules, so they stay out of the numbers about topics. */
const aboutTopics = (answers: Counted[]) => answers.filter((a) => !a.item.program);

export interface TopicResult extends Tally { number: string; name: string; bigIdea: string; /** How many questions the app has about it, with follow-ups. */ questions: number }
export function byTopic(answers: Counted[]): TopicResult[] {
  const latest = newest(aboutTopics(answers));
  return Object.entries(TOPICS).map(([number, { name }]) => ({
    number, name, bigIdea: number[0]!, ...tally(latest.filter((a) => a.item.topics.includes(number))),
    questions: ITEMS.filter((item) => !item.program && item.topics.includes(number)).length,
  }));
}

/** A question about two big ideas counts for both. */
export function byBigIdea(answers: Counted[]): (Tally & { bigIdea: string })[] {
  const latest = newest(aboutTopics(answers));
  return ["1", "2", "3", "4", "5"].map((bigIdea) => ({ bigIdea, ...tally(latest.filter((a) => a.item.topics.some((t) => t.startsWith(`${bigIdea}.`)))) }));
}

export const KINDS = { first: "First tries", followUp: "Follow-ups after a miss", review: "Reviews" } as const;
export const byKind = (answers: Counted[]) =>
  (Object.keys(KINDS) as (keyof typeof KINDS)[]).map((kind) => ({ kind, name: KINDS[kind], ...tally(aboutTopics(answers).filter((a) => a.kind === kind)) }));

export interface Step extends Tally { from: string; to: string }
export const STEP = 10;
/** The share of correct answers in groups of ten, so that each point has equal weight. A last, smaller group shows once it has five. */
export function overTime(answers: Counted[]): Step[] {
  const all = aboutTopics(answers);
  const steps: Step[] = [];
  for (let i = 0; i < all.length; i += STEP) {
    const group = all.slice(i, i + STEP);
    if (group.length >= STEP / 2) steps.push({ ...tally(group), from: group[0]!.attempt.submittedAt, to: group.at(-1)!.attempt.submittedAt });
  }
  return steps;
}

const median = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = sorted.length >> 1;
  return sorted.length % 2 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2;
};
export const PACE = Math.round(EXAM_SECONDS);
export interface Time { name: string; seconds: number; total: number }
/** The middle time for a question, by section and by how it went. Groups that are too small are left out. */
export function times(answers: Counted[]): Time[] {
  const timed = aboutTopics(answers).filter((a) => a.attempt.seconds !== undefined && a.attempt.seconds > 0 && a.attempt.seconds <= LONGEST);
  const row = (name: string, list: Counted[]) => (list.length >= ENOUGH ? [{ name, seconds: Math.round(median(list.map((a) => a.attempt.seconds!))), total: list.length }] : []);
  return [
    ...row("All questions", timed),
    ...row("Answered correctly", timed.filter((a) => a.correct)),
    ...row("Missed", timed.filter((a) => !a.correct)),
    ...(Object.keys(SECTIONS) as SectionId[]).flatMap((section) => row(SECTIONS[section], timed.filter((a) => a.item.section === section))),
  ];
}

export interface Chosen { item: string; part: PartName; option: number }
export interface Mistake {
  snippet: string; title: string; topics: string[];
  missed: number;
  /** True when a later question about the same idea was answered correctly. */
  solved: boolean;
  lastAt: string;
  /** The wrong options that the learner chose, with what is wrong about them, newest first. */
  chosen: (Chosen & { why: string })[];
}
/** The ideas behind missed questions: open ones first, then the ones that were missed most often. */
export function commonMistakes(answers: Counted[]): Mistake[] {
  const found = new Map<string, Mistake>();
  for (const { attempt, item, correct } of aboutTopics(answers)) {
    const known = found.get(item.snippet);
    if (correct) { if (known) known.solved = true; continue; }
    const [question] = item.questions;
    const answer = attempt.answers[question.id];
    const options = question.answer.kind === "choice" ? question.answer.options : [];
    const chosen = answer?.kind === "choice" ? answer.picked.flatMap((option) => (options[option] && !options[option].correct ? [{ item: item.id, part: item.part, option, why: options[option].why }] : [])) : [];
    const mistake = known ?? { snippet: item.snippet, title: findSnippet(item.snippet)!.title, topics: item.topics, missed: 0, solved: false, lastAt: "", chosen: [] };
    mistake.missed++;
    mistake.solved = false;
    mistake.lastAt = attempt.submittedAt;
    mistake.chosen = [...chosen, ...mistake.chosen.filter((old) => !chosen.some((c) => c.why === old.why))];
    found.set(item.snippet, mistake);
  }
  return [...found.values()].sort((a, b) => Number(a.solved) - Number(b.solved) || b.missed - a.missed || b.lastAt.localeCompare(a.lastAt));
}

/** What the app sends for an assessment: numbers and the choices behind mistakes, and nothing that the learner wrote. */
export interface AssessRequest {
  topics: { number: string; right: number; total: number }[];
  kinds: { kind: keyof typeof KINDS; right: number; total: number }[];
  /** The share of correct answers over time, oldest first, in percent. */
  steps: number[];
  /** The middle time for a question, in seconds. */
  seconds?: number;
  mistakes: { missed: number; solved: boolean; chosen: Chosen[] }[];
  written: { item: string; correct: boolean }[];
}
export interface Priority { topic: string; finding: string; action: string }
export interface AssessReply { summary: string; strength: string; priorities: Priority[] }
/** A saved assessment, with the numbers that it was based on. */
export interface Assessment { id: string; at: string; reply: AssessReply; answers: number; topics: Record<string, Tally> }

export const MOST_MISTAKES = 12;
export const MOST_STEPS = 12;
/** True when a topic has enough answers to say something about it, and at least one of them was wrong. */
export const canImprove = ({ right, total }: Tally) => total >= ENOUGH && right < total;

export function assessRequest(answers: Counted[], withWritten: boolean): AssessRequest {
  const all = times(answers).find((t) => t.name === "All questions");
  return {
    topics: byTopic(answers).filter((t) => t.total > 0).map(({ number, right, total }) => ({ number, right, total })),
    kinds: byKind(answers).filter((k) => k.total > 0).map(({ kind, right, total }) => ({ kind, right, total })),
    steps: overTime(answers).slice(-MOST_STEPS).map(percent),
    ...(all && { seconds: all.seconds }),
    mistakes: commonMistakes(answers).filter((m) => m.chosen.length > 0).slice(0, MOST_MISTAKES).map(({ missed, solved, chosen }) => ({ missed, solved, chosen: chosen.slice(0, 2).map(({ item, part, option }) => ({ item, part, option })) })),
    written: withWritten ? newest(answers.filter((a) => a.item.program)).map((a) => ({ item: a.item.id, correct: a.correct })) : [],
  };
}

const isCount = (value: unknown, max = 100_000): value is number => Number.isInteger(value) && (value as number) >= 0 && (value as number) <= max;
const isTally = (value: unknown): value is Tally => { const t = value as Tally | null; return !!t && isCount(t.total) && t.total > 0 && isCount(t.right, t.total); };
const isList = (value: unknown, max: number, test: (entry: never) => boolean) => Array.isArray(value) && value.length <= max && value.every((entry) => entry !== null && typeof entry === "object" && test(entry as never));

/** Lets only numbers and known questions through, so that the request can't carry a text to the AI. */
export function isAssessRequest(value: unknown): value is AssessRequest {
  const r = value as AssessRequest | null;
  return !!r && typeof r === "object"
    && isList(r.topics, 35, (t: AssessRequest["topics"][number]) => Object.hasOwn(TOPICS, t.number) && isTally(t)) && r.topics.some(canImprove)
    && isList(r.kinds, 3, (k: AssessRequest["kinds"][number]) => Object.hasOwn(KINDS, k.kind) && isTally(k))
    && Array.isArray(r.steps) && r.steps.length <= MOST_STEPS && r.steps.every((s) => isCount(s, 100))
    && (r.seconds === undefined || isCount(r.seconds, LONGEST))
    && isList(r.mistakes, MOST_MISTAKES, (m: AssessRequest["mistakes"][number]) => isCount(m.missed) && typeof m.solved === "boolean"
      && isList(m.chosen, 2, (c: Chosen) => wrongOption(c) !== undefined))
    && isList(r.written, 24, (w: AssessRequest["written"][number]) => typeof w.correct === "boolean" && findItem(w.item, "main")?.program !== undefined);
}

/** The question and the wrong option that the learner chose, if there is such an option. */
export function wrongOption({ item: id, part, option }: Chosen) {
  const item = typeof id === "string" ? findItem(id, part) : undefined;
  const answer = item?.questions[0].answer;
  const chosen = answer?.kind === "choice" ? answer.options[option] : undefined;
  return item && chosen && !chosen.correct ? { item, chosen } : undefined;
}

const isShort = (value: unknown): value is string => typeof value === "string" && value.length <= 2000;
export function isAssessReply(value: unknown): value is AssessReply {
  const r = value as AssessReply | null;
  return !!r && typeof r === "object" && isShort(r.summary) && r.summary.trim() !== "" && isShort(r.strength) && Array.isArray(r.priorities) && r.priorities.length <= 3
    && r.priorities.every((p) => p && typeof p === "object" && Object.hasOwn(TOPICS, p.topic) && isShort(p.finding) && isShort(p.action));
}
