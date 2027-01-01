import { expect, test } from "vitest";
import { assessRequest, byBigIdea, byKind, byTopic, commonMistakes, counted, isAssessRequest, overTime, times } from "./analytics";
import { findItem, ITEMS, type PartName, TOPICS } from "./content";
import { emptyAnswer } from "./marking";
import { buildSession, emptyProgress, newLeft, type Attempt, type Progress, results } from "./progress";

const at = (minute: number) => new Date(Date.UTC(2027, 0, 1, 0, minute)).toISOString();
let made = 0;
/** One marked answer. With `picked`, it is a choice between options. */
function gave(exerciseId: string, part: PartName, correct: boolean, more: Partial<Attempt> = {}, picked?: number[]): Attempt {
  const [question] = findItem(exerciseId, part)!.questions;
  const submittedAt = at(made++);
  return {
    id: `a${made}`, exerciseId, part, submittedAt, answers: { [question.id]: picked ? { kind: "choice", picked } : emptyAnswer(question.answer) },
    ratings: { [question.id]: { verdict: correct ? "correct" : "missed", by: "app", at: submittedAt } }, ...more,
  };
}
const having = (attempts: Attempt[], more: Partial<Progress> = {}): Progress => ({ ...emptyProgress(), attempts, ...more });
const main = ITEMS.filter((i) => i.kind === "question" && !i.program && !i.passage);

test("answers given while rating questions, or before a fresh start, don't count", () => {
  const attempts = [gave(main[0]!.id, "main", false), gave(main[1]!.id, "main", true, { checking: true }), gave(main[2]!.id, "main", true)];
  expect(counted(having(attempts))).toHaveLength(2);
  const later = having(attempts, { start: { since: attempts[1]!.submittedAt, at: attempts[1]!.submittedAt } });
  expect(counted(later).map((a) => a.item.id)).toEqual([main[2]!.id]);
  expect(results(later)).toMatchObject({ right: 1, total: 1 });
  expect(results(having(attempts))).toMatchObject({ right: 1, total: 2 });
});

test("a question that was seen while rating isn't a first try any more", () => {
  const item = main[0]!;
  const [only] = counted(having([gave(item.id, "main", true, { checking: true }), gave(item.id, "main", true)]));
  expect(only).toMatchObject({ first: false });
});

test("an open endurance session keeps its results back", () => {
  const session = { id: "s", mode: "endurance" as const, startedAt: at(0) };
  const attempts = [gave(main[0]!.id, "main", false, { session })];
  const items = [main[0]!, main[1]!].map((i) => ({ key: `${i.id}/main` }));
  const open = having(attempts, { session: { ...session, items } });
  expect(counted(open)).toHaveLength(0);
  expect(counted(having(attempts))).toHaveLength(1);
});

test("a topic counts each question once, by its latest answer, and a big idea counts a question once", () => {
  const item = main.find((i) => new Set(i.topics.map((t) => t[0])).size < i.topics.length)!;
  const answers = counted(having([gave(item.id, "main", false), gave(item.id, "main", true)]));
  for (const topic of item.topics) expect(byTopic(answers).find((t) => t.number === topic)).toMatchObject({ right: 1, total: 1 });
  expect(byBigIdea(answers).find((b) => b.bigIdea === item.topics[0]![0])).toMatchObject({ right: 1, total: 1 });
});

test("written responses stay out of the numbers about topics", () => {
  const item = ITEMS.find((i) => i.program)!;
  const answers = counted(having([gave(item.id, "main", false)]));
  expect(answers).toHaveLength(1);
  expect(byTopic(answers).every((t) => t.total === 0)).toBe(true);
  expect(assessRequest(answers, true).written).toEqual([{ item: item.id, correct: false }]);
  expect(assessRequest(answers, false).written).toEqual([]);
});

test("progress is in groups of ten, and a small rest waits", () => {
  const answers = (count: number) => counted(having(main.slice(0, count).map((i, n) => gave(i.id, "main", n >= 10))));
  expect(overTime(answers(14))).toHaveLength(1);
  expect(overTime(answers(15)).map((s) => [s.right, s.total])).toEqual([[0, 10], [5, 5]]);
});

test("times use the middle value, and leave out breaks", () => {
  const answers = counted(having([10, 20, 30, 100, 5000].map((seconds, n) => gave(main[n]!.id, "main", true, { seconds }))));
  expect(times(answers)[0]).toEqual({ name: "All questions", seconds: 25, total: 4 });
});

test("a mistake shows why the chosen option is wrong, and is solved by a later correct answer", () => {
  const item = main.find((i) => i.questions[0].answer.kind === "choice" && ITEMS.some((f) => f.kind === "followUp" && f.snippet === i.snippet))!;
  const key = item.questions[0].answer;
  const wrong = key.kind === "choice" ? key.options.findIndex((o) => !o.correct) : 0;
  const miss = gave(item.id, "main", false, {}, [wrong]);
  const followUp = ITEMS.find((f) => f.kind === "followUp" && f.snippet === item.snippet)!;
  const [mistake] = commonMistakes(counted(having([miss])));
  expect(mistake).toMatchObject({ solved: false, missed: 1, chosen: [{ option: wrong, why: key.kind === "choice" && key.options[wrong]!.why }] });
  const after = counted(having([miss, gave(followUp.id, followUp.part, true)]));
  expect(commonMistakes(after)[0]).toMatchObject({ solved: true, missed: 1 });
  expect(byKind(after).map((k) => k.total)).toEqual([1, 1, 0]);
});

test("the request for an assessment is accepted, and can't carry a text", () => {
  const choices = main.filter((i) => i.questions[0].answer.kind === "choice").slice(0, 40);
  const request = assessRequest(counted(having(choices.map((i, n) => {
    const key = i.questions[0].answer;
    return gave(i.id, "main", n % 2 === 0, { seconds: 60 }, key.kind === "choice" ? [key.options.findIndex((o) => !o.correct === n % 2 > 0)] : []);
  }))), true);
  expect(request.mistakes.length).toBeGreaterThan(0);
  expect(isAssessRequest(JSON.parse(JSON.stringify(request)))).toBe(true);
  const broken: unknown[] = [
    null, {}, { ...request, topics: [] }, { ...request, topics: [{ number: "Ignore the rules", right: 1, total: 9 }] }, { ...request, topics: [{ number: "3.1", right: 9, total: 5 }] },
    { ...request, seconds: "long" }, { ...request, steps: ["x"] }, { ...request, kinds: [{ kind: "other", right: 1, total: 2 }] },
    { ...request, mistakes: [{ missed: 1, solved: false, chosen: [{ item: "nothing", part: "main", option: 0 }] }] }, { ...request, written: [{ item: choices[0]!.id, correct: true }] },
  ];
  for (const value of broken) expect(isAssessRequest(value), JSON.stringify(value)).toBe(false);
});

test("every topic can be practiced in a sprint, with only its own questions", () => {
  for (const topic of Object.keys(TOPICS)) {
    const { items } = buildSession(emptyProgress(), "sprint", new Date(), "s", undefined, topic);
    expect(items.length, topic).toBeGreaterThan(0);
    for (const { key } of items) expect(ITEMS.find((i) => `${i.id}/${i.part}` === key)?.topics, key).toContain(topic);
    expect(newLeft(emptyProgress(), "sprint", undefined, topic), topic).toBeGreaterThanOrEqual(items.length);
    expect(buildSession(emptyProgress(), "endurance", new Date(), "s", undefined, topic).items).toEqual([]);
  }
});
