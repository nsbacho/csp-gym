import { type Difficulty, type ExerciseType, findItem, followUpOf, type Item, ITEMS, type PartName, PROGRAMS, type SectionId, SECTIONS, TYPES } from "./content";
import type { AiReply, Exchange } from "./feedback";
import { type Answer, mark, type Verdict } from "./marking";
import type { Assessment } from "./analytics";
import { isAboutOldWording, isOut, type Opinion, opinionOf } from "./opinions";

/** Who decided a rating. The learner can overrule the AI. */
export type RatedBy = "app" | "self" | "ai";
export interface Rating { verdict: Verdict; by: RatedBy; at: string }

/**
 * The ways to practice. A sprint is quick and stays easy. A strength session has a few hard questions, and asks for the
 * thinking behind each answer. An endurance session is long, keeps to the exam's pace, and gives all of its feedback at the end.
 */
export const MODES = {
  sprint: { name: "Sprint", size: 5, difficulties: ["easy", "medium"], about: "5 easy to medium questions, about 5 minutes" },
  strength: { name: "Strength", size: 3, difficulties: ["hard"], about: "Up to 3 hard questions, no hurry" },
  endurance: { name: "Endurance", size: 20, difficulties: ["easy", "medium"], about: "Easy to medium questions at exam pace, with feedback at the end" },
} as const satisfies Record<string, { name: string; size: number; difficulties: Difficulty[]; about: string }>;
export type Mode = keyof typeof MODES;

/** The exam gives 120 minutes for 70 questions. */
export const EXAM_SECONDS = 120 * 60 / 70;
const LONGEST_ENDURANCE = 35;
/** It gives 60 minutes for four written responses. */
const PROMPT_SECONDS = 60 * 60 / 4;
export const examSeconds = (places: { item: Item }[]) => places.reduce((sum, { item }) => sum + (item.program ? PROMPT_SECONDS : EXAM_SECONDS), 0);

/** Each endurance session of full length that was completed makes the next one 5 questions longer. */
function sizeOf(progress: Progress, mode: Mode): number {
  const { size } = MODES[mode];
  if (mode !== "endurance") return size;
  const answered = new Map<string, number>();
  for (const { session } of progress.attempts) if (session?.mode === mode) answered.set(session.id, (answered.get(session.id) ?? 0) + 1);
  let next: number = size;
  for (const count of answered.values()) if (count >= next) next += 5;
  return Math.min(next, LONGEST_ENDURANCE);
}

/** A set of questions chosen when the learner started it. It stays on the device where it was started. */
export interface Session { id: string; mode: Mode; startedAt: string; items: { key: string; review?: true }[] }

/** One submitted item. Answers are kept in full so that they can be reviewed again later. */
export interface Attempt {
  id: string;
  /** The id of the item. */
  exerciseId: string;
  part: PartName;
  submittedAt: string;
  /** True when it was opened as a review. Without this, a first try at a "Go deeper" question looks the same either way. */
  review?: true;
  /** The session it was answered in. */
  session?: Pick<Session, "id" | "mode" | "startedAt">;
  /** True when it was opened from "Questions to rate". The learner was checking the question, so it doesn't count in the stats. */
  checking?: true;
  /** How long the question was on the screen before it was answered. Until January 2027, only endurance sessions kept it. */
  seconds?: number;
  answers: Record<string, Answer>;
  ratings: Record<string, Rating>;
  /** How the learner got an answer that the app marks, if they said. */
  thinking?: Record<string, string>;
  /** What the AI said about a written answer, or about the thinking behind another answer. */
  ai?: Record<string, AiReply>;
  /** Questions asked about the code after the feedback. */
  asked?: Record<string, Exchange[]>;
}

export interface Flag { id: string; exerciseId: string; part: PartName; note: string; at: string }

export interface Progress {
  version: 1;
  /** The latest session, finished or not. */
  session?: Session;
  /** The section chosen for practice on this device. Missing for a mix of all of them. */
  section?: SectionId;
  attempts: Attempt[];
  /** Answers typed but not submitted yet, by "item/part". */
  drafts: Record<string, Record<string, Answer>>;
  /** Thinking typed but not submitted yet, by "item/part". */
  thoughts?: Record<string, Record<string, string>>;
  flags: Flag[];
  /** The ids of flags that were removed, so that other devices remove them too. */
  removedFlags?: string[];
  /** What the learner thinks of the questions, one per question. */
  opinions?: Opinion[];
  /** The stats only count answers from `since` on. Without it, they count all. `at` is when the learner chose this. */
  start?: { since?: string; at: string };
  assessments?: Assessment[];
  /** The topic chosen for practice on this device, in place of a section. */
  topic?: string;
  /** What the server had at the last sync. Missing until this device has synced. `format` is the SYNC_FORMAT it was synced in. */
  sync?: { person: string; rev: number; at: string; confirmed: Record<string, string>; format?: number };
}

export const emptyProgress = (): Progress => ({ version: 1, attempts: [], drafts: {}, flags: [] });

export const draftKey = (item: Item) => `${item.id}/${item.part}`;
export const itemOf = (attempt: Attempt) => findItem(attempt.exerciseId, attempt.part);

export function submit(item: Item, answers: Record<string, Answer>, now: Date, id: string, thoughts: Record<string, string> = {}, review = false, session?: Session): Attempt {
  const at = now.toISOString();
  const ratings: Attempt["ratings"] = {};
  for (const q of item.questions) {
    const { verdict } = mark(q.answer, answers[q.id]!);
    if (verdict) ratings[q.id] = { verdict, by: "app", at };
  }
  const thinking = Object.fromEntries(Object.entries(thoughts).filter(([, text]) => text.trim() !== ""));
  return { id, exerciseId: item.id, part: item.part, submittedAt: at, ...(review && { review: true as const }), ...(session && { session: { id: session.id, mode: session.mode, startedAt: session.startedAt } }), answers, ratings, ...(Object.keys(thinking).length > 0 && { thinking }) };
}

export const isRated = (attempt: Attempt, item: Item) => item.questions.every((q) => attempt.ratings[q.id]);

export function overall(attempt: Attempt): Verdict {
  const verdicts = Object.values(attempt.ratings).map((r) => r.verdict);
  if (verdicts.every((v) => v === "correct")) return "correct";
  return verdicts.every((v) => v === "missed") ? "missed" : "partly";
}

/** How long after the last answer about a snippet its review comes up, and how many reviews one day offers. */
export const REVIEW_AFTER_DAYS = 7;
export const REVIEWS_PER_DAY = 3;

export interface Mistake { snippet: string; followUp: Item; dueOn: Date }

const daysAfter = (at: string | Date, days: number) => {
  const day = new Date(at);
  return new Date(day.getFullYear(), day.getMonth(), day.getDate() + days);
};

export const isFollowUp = (item: Item) => item.kind === "followUp";

interface Standing {
  /** When a question about the snippet was last answered. */
  lastAt: string;
  /** False until an answer about the snippet has been rated. */
  known: boolean;
  /** When it was last missed, unless its follow-up has been answered correctly since. */
  missedAt?: string;
  /** The items about the snippet that have been answered, by draftKey. */
  answered: Map<string, { lastAt: string; reviewed: boolean }>;
}

/** True when the answer was given before the question was reworded. The question then counts as new. */
const isStale = (attempt: Attempt) => isAboutOldWording(`${attempt.exerciseId}/${attempt.part}`, attempt.submittedAt);

/**
 * Answering an item is a review when its snippet has no open mistake, and the item is a follow-up, was answered before,
 * or was opened as a review.
 */
const countsAsReview = (standing: Standing | undefined, item: Item, asReview = false) =>
  standing !== undefined && standing.known && !standing.missedAt && (asReview || isFollowUp(item) || standing.answered.has(draftKey(item)));

/**
 * Goes through the answers in order to see where each snippet stands. "Go deeper" questions are extra, so they only
 * count as a miss when they come back as a review.
 */
function standings(progress: Progress) {
  const snippets = new Map<string, Standing>();
  const reviews: Attempt[] = [];
  for (const attempt of progress.attempts) {
    const item = itemOf(attempt);
    // Written responses have no follow-ups or reviews. Another prompt of the same kind comes up in their place.
    if (!item || item.program) continue;
    const now: Standing = snippets.get(item.snippet) ?? { lastAt: "", known: false, answered: new Map() };
    const review = attempt.review ?? countsAsReview(now, item);
    if (review) reviews.push(attempt);
    now.lastAt = attempt.submittedAt;
    if (!isStale(attempt)) now.answered.set(draftKey(item), { lastAt: attempt.submittedAt, reviewed: review || (now.answered.get(draftKey(item))?.reviewed ?? false) });
    if (isRated(attempt, item) && (item.kind !== "deeper" || review)) {
      now.known = true;
      if (overall(attempt) !== "correct") now.missedAt = attempt.submittedAt;
      else if (isFollowUp(item)) delete now.missedAt;
    }
    snippets.set(item.snippet, now);
  }
  // Without its follow-up, a mistake can't be cleared, so the snippet comes back for review instead.
  for (const [snippet, standing] of snippets) if (isOut(progress, followUpOf(snippet))) delete standing.missedAt;
  return { snippets, reviews };
}

/**
 * A snippet joins the list when a question about it wasn't fully correct, and leaves it when its follow-up is.
 * The follow-up is due from the day after the latest miss.
 */
export function mistakes(progress: Progress): Mistake[] {
  return [...standings(progress).snippets]
    .flatMap(([snippet, { missedAt }]) => (missedAt ? [{ snippet, followUp: followUpOf(snippet), dueOn: daysAfter(missedAt, 1) }] : []))
    .sort((a, b) => a.dueOn.getTime() - b.dueOn.getTime());
}

export interface Review { snippet: string; item: Item; dueOn: Date }

/**
 * The question to review next about a snippet: its follow-up if that is still new, then the "Go deeper" questions that
 * are still new and whose main question has been answered, then whatever hasn't been reviewed yet, then the one reviewed
 * longest ago. Questions that the learner rated unclear or dropped don't come back, so there may be nothing left to review.
 */
function nextForm(progress: Progress, snippet: string, { answered }: Standing): { item: Item; again: boolean } | undefined {
  const items = ITEMS.filter((item) => item.snippet === snippet && !isOut(progress, item));
  const followUp = items.find((item) => item.kind === "followUp");
  if (followUp && !answered.has(draftKey(followUp))) return { item: followUp, again: false };
  const newDeeper = items.find((item) => item.kind === "deeper" && !answered.has(draftKey(item)) && answered.has(draftKey(findItem(item.id, "main")!)));
  if (newDeeper) return { item: newDeeper, again: false };
  const forms = items.filter((item) => answered.has(draftKey(item)))
    .map((item) => ({ item, again: answered.get(draftKey(item))!.reviewed, lastAt: answered.get(draftKey(item))!.lastAt }));
  return forms.sort((a, b) => Number(a.again) - Number(b.again) || Date.parse(a.lastAt) - Date.parse(b.lastAt))[0];
}

/** What to review about each snippet without an open mistake, however long it has been. Questions that have been reviewed before come last. */
function reviewQueue(progress: Progress, snippets: Map<string, Standing>): Review[] {
  return [...snippets]
    .filter(([, s]) => s.known && !s.missedAt)
    .flatMap(([snippet, s]) => {
      const form = nextForm(progress, snippet, s);
      return form ? [{ ...form, snippet, lastAt: Date.parse(s.lastAt), dueOn: daysAfter(s.lastAt, REVIEW_AFTER_DAYS) }] : [];
    })
    .sort((a, b) => Number(a.again) - Number(b.again) || a.lastAt - b.lastAt)
    .map(({ snippet, item, dueOn }) => ({ snippet, item, dueOn }));
}

/**
 * Snippets without an open mistake come back for review, one question about each at a time, the longest unseen first.
 * Questions that have been reviewed before wait until every other one has been, and then all of them come around again.
 * `ready` keeps to the wait and the daily limit, and is empty while a follow-up is due. `next` ignores all three.
 * `nextOn` is the day of the next review when none is ready.
 */
export function reviews(progress: Progress, now: Date): { ready: Review[]; next?: Review; nextOn?: Date } {
  const { snippets, reviews: done } = standings(progress);
  const today = daysAfter(now, 0);
  const queue = reviewQueue(progress, snippets);
  const next = queue[0];
  if (!next) return { ready: [] };
  const left = REVIEWS_PER_DAY - done.filter((a) => daysAfter(a.submittedAt, 0).getTime() === today.getTime()).length;
  const blocked = left <= 0 || mistakes(progress).some((m) => m.dueOn <= now);
  const ready = blocked ? [] : queue.filter((r) => r.dueOn <= now).slice(0, left);
  if (ready.length > 0) return { ready, next };
  const dueOn = new Date(Math.min(...queue.map((r) => r.dueOn.getTime())));
  return { ready, next, nextOn: dueOn <= now ? daysAfter(now, 1) : dueOn };
}

/** The ids of the answers that were given as reviews. */
export const reviewIds = (progress: Progress) => new Set(standings(progress).reviews.map((a) => a.id));

/** True when answering this item now would be a review. */
export const wouldBeReview = (progress: Progress, item: Item, asReview: boolean) =>
  countsAsReview(standings(progress).snippets.get(item.snippet), item, asReview);

/** An attempt that was submitted but still has written answers to rate. Those in an open endurance session wait for its end. */
export function unfinished(progress: Progress): Attempt | undefined {
  const open = openSession(progress)?.session;
  return progress.attempts.findLast((a) => {
    const item = itemOf(a);
    return item !== undefined && !isRated(a, item) && !(open?.mode === "endurance" && a.session?.id === open.id);
  });
}

export const latest = (progress: Progress, item: Item) =>
  progress.attempts.findLast((a) => a.exerciseId === item.id && a.part === item.part);

/** True when the question still has to be asked: it has no answer in its current wording, and wasn't rated unclear or dropped. */
export const isOpen = (progress: Progress, item: Item) =>
  !isOut(progress, item) && !progress.attempts.some((a) => a.exerciseId === item.id && a.part === item.part && !isStale(a));

/** Every practice question. The sections are mixed so that each one is spread evenly, and keeps its own order. */
const MIXED = (Object.keys(SECTIONS) as SectionId[])
  .flatMap((section) => ITEMS.filter((item) => item.kind === "question" && item.section === section).map((item, i, all) => ({ item, at: (i + .5) / all.length })))
  .sort((a, b) => a.at - b.at).map(({ item }) => item);

/**
 * Written responses, in the order of the programs. A strength session is one prompt. A kind of prompt that was missed before
 * today comes first. An endurance session is all four prompts about one program. It takes the last program that is still new,
 * so that the two modes don't use up the same ones.
 */
function writtenItems(progress: Progress, mode: Mode, now: Date): Item[] {
  if (mode === "sprint") return [];
  const all = ITEMS.filter((item) => item.program && !isOut(progress, item));
  const lastAt = (item: Item) => latest(progress, item)?.submittedAt ?? "";
  const oldest = (list: Item[]) => [...list].sort((a, b) => lastAt(a).localeCompare(lastAt(b)));
  if (mode === "endurance") {
    const sets = PROGRAMS.map(({ id }) => all.filter((item) => item.program!.id === id)).filter((set) => set.length > 0);
    const whole = sets.findLast((set) => set.every((item) => isOpen(progress, item)));
    return whole ?? sets.sort((a, b) => lastAt(oldest(a).at(-1)!).localeCompare(lastAt(oldest(b).at(-1)!)))[0] ?? [];
  }
  const missed = (type: ExerciseType) => {
    const last = progress.attempts.findLast((a) => itemOf(a)?.type === type);
    const item = last && itemOf(last);
    return item && isRated(last, item) && overall(last) !== "correct" && daysAfter(last.submittedAt, 1) <= now;
  };
  const open = all.filter((item) => isOpen(progress, item));
  const next = open.find((item) => missed(item.type)) ?? open[0] ?? oldest(all)[0];
  return next ? [next] : [];
}

const isNew = (progress: Progress, missed: Mistake[]) => (item: Item) => isOpen(progress, item) && !missed.some((m) => m.snippet === item.snippet);
/** Nothing in an endurance session can wait for the learner to rate it, apart from written responses. */
const fits = (mode: Mode) => (item: Item) =>
  (MODES[mode].difficulties as readonly Difficulty[]).includes(item.difficulty) && !(mode === "endurance" && item.questions[0].answer.kind === "explain");

/** With a topic, a sprint takes hard questions too, because most topics have only a few questions. */
const inFocus = (mode: Mode, topic?: string) => (item: Item) => (topic ? item.topics.includes(topic) && (mode === "sprint" || fits(mode)(item)) : fits(mode)(item));

/** How many questions a mode can still ask for the first time, in one section or in all. Once there are none, it only repeats. */
export function newLeft(progress: Progress, mode: Mode, section?: SectionId, topic?: string): number {
  if (section === "written") return ITEMS.filter((item) => item.program && isOpen(progress, item)).length;
  return MIXED.filter((item) => !item.program && (section ? item.section === section : mode === "endurance" || !item.passage))
    .filter(inFocus(mode, topic)).filter(isNew(progress, mistakes(progress))).length;
}

/** The questions that the learner hasn't said anything about yet: each main question, its "Go deeper" question and its follow-up. */
export function toRate(progress: Progress): Item[] {
  // The answers in an open endurance session have no feedback yet, and a question is rated after its feedback.
  const open = openSession(progress)?.session;
  return ITEMS.filter((item) => !opinionOf(progress, item)
    && !(open?.mode === "endurance" && latest(progress, item)?.session?.id === open.id));
}

/**
 * Chooses the questions of a new session, from one section or from all: follow-ups that are due, then reviews that are ready, then new questions, and then
 * whatever was seen longest ago. The questions about a passage stay together: a sprint on passages is one passage, and a mixed
 * endurance session ends with one, much as the exam does. No two are about the same code. Code that was missed today waits for its follow-up, so there
 * may be fewer questions than the mode has room for, or none.
 */
export function buildSession(progress: Progress, mode: Mode, now: Date, id: string, section?: SectionId, topic?: string): Session {
  if (topic && mode === "endurance") return { id, mode, startedAt: now.toISOString(), items: [] };
  if (section === "written") return { id, mode, startedAt: now.toISOString(), items: writtenItems(progress, mode, now).map((item) => ({ key: draftKey(item) })) };
  const size = sizeOf(progress, mode);
  const missed = mistakes(progress);
  const unseen = isNew(progress, missed);
  // The next passage with new questions. Only the new ones are asked.
  const nextPassage = MIXED.find((item) => item.passage && unseen(item))?.passage;
  const set = MIXED.filter((item) => item.passage && item.passage === nextPassage && unseen(item));
  if (mode === "sprint" && section === "passages" && set.length > 0) return { id, mode, startedAt: now.toISOString(), items: set.map((item) => ({ key: draftKey(item) })) };
  const last = mode === "endurance" && !section ? set : [];
  const matches = inFocus(mode, topic);
  const candidates = [
    ...missed.filter((m) => m.dueOn <= now).map((m) => ({ item: m.followUp, review: false })),
    ...reviews(progress, now).ready.map((r) => ({ item: r.item, review: true })),
    ...MIXED.filter((item) => unseen(item) && !item.program && (section === "passages" || !item.passage)).map((item) => ({ item, review: false })),
    ...reviewQueue(progress, standings(progress).snippets).map((r) => ({ item: r.item, review: true })),
  ];
  const chosen = new Map<string, Session["items"][number]>();
  for (const { item, review } of candidates) {
    if (chosen.size === size - last.length) break;
    if (section && item.section !== section) continue;
    if (chosen.has(item.snippet) || last.some((l) => l.snippet === item.snippet) || !matches(item)) continue;
    chosen.set(item.snippet, { key: draftKey(item), ...(review && { review: true as const }) });
  }
  return { id, mode, startedAt: now.toISOString(), items: [...chosen.values(), ...last.map((item) => ({ key: draftKey(item) }))] };
}

export interface SessionPlace { item: Item; review: boolean; attempt?: Attempt }

/**
 * The questions of a session with their answers. An answer from another device counts too if it was given since the session
 * started, and at any time for a question that was new, so that nothing new is asked twice.
 */
export function sessionPlaces(progress: Progress, session: Session): SessionPlace[] {
  return session.items.flatMap(({ key, review }) => {
    const [id, part] = key.split("/") as [string, PartName];
    const item = findItem(id, part);
    const attempt = progress.attempts.find((a) => a.exerciseId === id && a.part === part
      && (a.submittedAt >= session.startedAt || (item?.kind === "question" && !review && !isStale(a))));
    return item ? [{ item, review: review === true, ...(attempt && { attempt }) }] : [];
  });
}

/** The session that still has questions to answer, if there is one. */
export function openSession(progress: Progress): { session: Session; places: SessionPlace[]; next: SessionPlace } | undefined {
  const { session } = progress;
  if (!session) return undefined;
  const places = sessionPlaces(progress, session);
  const next = places.find((p) => !p.attempt);
  return next && { session, places, next };
}

export interface SessionResult { mode: Mode; places: SessionPlace[]; right: number; /** Until the last answer. In an endurance session, only the time that questions were on the screen. */ seconds: number }

/** The result of a session, also one from another device. */
export function sessionResult(progress: Progress, id: string): SessionResult | undefined {
  const answered = progress.attempts.filter((a) => a.session?.id === id);
  const session = progress.session?.id === id ? progress.session : answered[0]?.session;
  if (!session) return undefined;
  const places = "items" in session ? sessionPlaces(progress, session as Session)
    : answered.flatMap((attempt) => { const item = itemOf(attempt); return item ? [{ item, review: attempt.review === true, attempt }] : []; });
  const last = places.flatMap((p) => (p.attempt ? [Date.parse(p.attempt.submittedAt)] : []));
  return {
    mode: session.mode, places,
    right: places.filter((p) => p.attempt && isRated(p.attempt, p.item) && overall(p.attempt) === "correct").length,
    seconds: session.mode === "endurance" ? places.reduce((sum, p) => sum + (p.attempt?.seconds ?? 0), 0) : last.length === 0 ? 0 : Math.round((Math.max(...last) - Date.parse(session.startedAt)) / 1000),
  };
}

/** The answered questions of a session in two halves, which shows whether the focus lasted, and by section. */
export function breakdown(places: SessionPlace[]) {
  const answered = places.filter((p) => p.attempt && isRated(p.attempt, p.item));
  const count = (list: SessionPlace[]) => ({ right: list.filter((p) => overall(p.attempt!) === "correct").length, total: list.length });
  const middle = Math.ceil(answered.length / 2);
  return {
    halves: [count(answered.slice(0, middle)), count(answered.slice(middle))] as const,
    sections: (Object.keys(SECTIONS) as SectionId[]).map((section) => ({ section, ...count(answered.filter((p) => p.item.section === section)) })).filter((s) => s.total > 0),
  };
}

/** How many of the practice questions have been answered. Reworded questions count as not answered yet, because they are asked again. */
export function answeredSoFar(progress: Progress, section?: SectionId, topic?: string) {
  const items = MIXED.filter((item) => (topic ? !item.program && !item.passage && item.topics.includes(topic) : section ? item.section === section : !item.program));
  return { done: items.filter((item) => !isOpen(progress, item)).length, total: items.length };
}

/** Answers that were given while checking the questions, or before the learner's fresh start, don't count. */
export const counts = (progress: Progress, attempt: Attempt) => !attempt.checking && !(progress.start?.since && attempt.submittedAt < progress.start.since);

/** How many practice questions were fully correct, in all, by section, by type and by mode. The latest answer to each question counts, except reviews. */
export function results(progress: Progress) {
  const answers = new Map<string, { section: SectionId; type: ExerciseType; mode?: Mode; correct: boolean }>();
  const reviewed = reviewIds(progress);
  for (const attempt of progress.attempts) {
    const item = itemOf(attempt);
    if (item?.kind === "question" && counts(progress, attempt) && !reviewed.has(attempt.id) && isRated(attempt, item)) answers.set(item.id, { section: item.section, type: item.type, mode: attempt.session?.mode, correct: overall(attempt) === "correct" });
  }
  const count = (list: { correct: boolean }[]) => ({ right: list.filter((a) => a.correct).length, total: list.length });
  const all = [...answers.values()];
  const sections = (Object.keys(SECTIONS) as SectionId[]).map((section) => ({ section, ...count(all.filter((a) => a.section === section)) }));
  const types = (Object.keys(TYPES) as ExerciseType[]).map((type) => ({ type, ...count(all.filter((a) => a.type === type)) }));
  const modes = (Object.keys(MODES) as Mode[]).map((mode) => ({ mode, ...count(all.filter((a) => a.mode === mode)) }));
  return { ...count(all), sections: sections.filter((s) => s.total > 0), types: types.filter((t) => t.total > 0), modes: modes.filter((m) => m.total > 0) };
}
