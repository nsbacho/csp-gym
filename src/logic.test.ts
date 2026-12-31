import { setOpinion } from "./opinions";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, test } from "vitest";
import { chatText } from "./chat";
import { assessed, findItem, findSnippet, followUpOf, type Item, ITEMS, PASSAGES, PROGRAMS, type Question, SNIPPETS } from "./content";
import { FITS, MOST_LINES, wrapped } from "./FlowchartDrawing";
import { Blocks } from "./Blocks";
import { type Answer, CAPITAL_NOTE, emptyAnswer, isIncomplete, mark, sameValue, valueIsRight } from "./marking";
import { examSeconds,
  answeredSoFar, type Attempt, breakdown, buildSession, draftKey, emptyProgress, isRated, mistakes, MODES, newLeft, openSession, type Progress, results, reviewIds, reviews, sessionPlaces, sessionResult, submit, toRate, unfinished,
} from "./progress";

const perfect = (q: Question): Answer => {
  const key = q.answer;
  switch (key.kind) {
    case "explain": return { kind: "explain", text: key.model };
    case "output": return { kind: "output", text: key.expected };
    case "value": return { kind: "value", text: key.expected ?? "", error: key.throws !== undefined };
    case "choice": return { kind: "choice", picked: key.options.flatMap((o, i) => (o.correct ? [i] : [])) };
    case "trace": return { kind: "trace", rows: key.rows };
  }
};

function attempt(item: Item, day: number, good: boolean, more: Partial<Attempt> = {}): Attempt {
  const answers = Object.fromEntries(item.questions.map((q) => [q.id, good ? perfect(q) : emptyAnswer(q.answer)]));
  const at = new Date(2027, 0, day, 21, 30);
  const result = submit(item, answers, at, `${item.id}-${item.part}-${day}`);
  for (const q of item.questions) result.ratings[q.id] ??= { verdict: good ? "correct" : "missed", by: "self", at: at.toISOString() };
  return { ...result, ...more };
}
const withAttempts = (...attempts: Attempt[]): Progress => ({ ...emptyProgress(), attempts });
const main = ITEMS.filter((item) => item.kind === "question" && !item.program);
const first = main[0]!;
const followUp = followUpOf(first.snippet);

describe("the built-in questions", () => {
  test("come from every file in content/pseudocode", () => {
    const files = Object.values(import.meta.glob<{ snippets: { id: string }[] }>("../content/pseudocode/*.json", { eager: true, import: "default" }));
    expect(files.flatMap((file) => file.snippets.map((s) => s.id)).sort()).toEqual(SNIPPETS.map((s) => s.id).sort());
  });
  test.each(ITEMS)("$id $part marks its own answer key as correct and an empty form as wrong", ({ questions: [q] }) => {
    expect(isIncomplete(q.answer, emptyAnswer(q.answer))).toBe(true);
    expect(isIncomplete(q.answer, perfect(q))).toBe(false);
    if (q.answer.kind === "explain") expect(mark(q.answer, perfect(q))).toEqual({});
    else {
      expect(mark(q.answer, perfect(q)).verdict).toBe("correct");
      expect(mark(q.answer, emptyAnswer(q.answer)).verdict).toBe("missed");
    }
  });
  test.each(ITEMS)("$id $part explains every wrong answer it lists", ({ questions: [{ answer }] }) => {
    if (answer.kind === "output") for (const w of answer.commonWrong) expect(mark(answer, { kind: "output", text: w.text })).toEqual({ verdict: "missed", note: w.why });
    if (answer.kind === "value") for (const w of answer.commonWrong) expect(mark(answer, { kind: "value", text: w.text ?? "", error: w.error ?? false })).toEqual({ verdict: "missed", note: w.why });
    if (answer.kind === "trace") for (const w of answer.commonWrong) expect(mark(answer, { kind: "trace", rows: w.rows })).toEqual({ verdict: "partly", note: w.why });
  });
  test("change the code only where a question says so", () => {
    for (const s of SNIPPETS) for (const q of s.questions) {
      expect(findItem(`${s.id}.${q.id}`, "main")!.code.join("\n") !== s.code.join("\n")).toBe(q.change !== undefined);
    }
  });
});

describe("marking", () => {
  test.each([
    ["6", "6.0"], [" TRUE ", "true"], ["{4, 7}", "[4, 7]"], ["star", "star"], ["“ell”", '"ell"'], ["ell", '"ell"'], ["–3", "-3"], ["“”", '""'], ["empty string", '""'], ["[a, x, c]", '["a", "x", "c"]'],
  ])("%s matches %s", (entered, expected) => expect(sameValue(entered, expected)).toBe(true));
  test.each([["", '""'], ["5", "6"], ["Ell", '"ell"'], ["", "0"], ["[1, 2]", "[12]"], ["4", "4.5"]])(
    "%s does not match %s", (entered, expected) => expect(sameValue(entered, expected)).toBe(false));
  test("an expected error accepts the button or the word", () => {
    const row = { throws: "The index is too large" };
    expect(valueIsRight(row, { text: "", error: true })).toBe(true);
    expect(valueIsRight(row, { text: "error", error: false })).toBe(true);
    expect(valueIsRight(row, { text: "0", error: false })).toBe(false);
    expect(valueIsRight({ expected: "0" }, { text: "0", error: true })).toBe(false);
  });
  test("an added first capital counts as correct, with a note, unless it is a listed mistake", () => {
    const right = { verdict: "correct", note: CAPITAL_NOTE };
    const value = { kind: "value" as const, expected: '"ell"', commonWrong: [{ text: "hell", why: "Too long." }] };
    const say = (text: string) => mark(value, { kind: "value", text, error: false });
    expect(say("Ell")).toEqual(right);
    expect(say("ell")).toEqual({ verdict: "correct" });
    expect(say("ELL").verdict).toBe("missed");
    expect(say("Hell")).toEqual({ verdict: "missed", note: "Too long." });
    expect(mark({ kind: "output", expected: "cat dog", commonWrong: [] }, { kind: "output", text: "Cat dog" })).toEqual(right);
    const key = { kind: "value" as const, expected: "cat", commonWrong: [{ text: "Cat", why: "It stays lowercase." }] };
    expect(mark(key, { kind: "value", text: "Cat", error: false })).toEqual({ verdict: "missed", note: "It stays lowercase." });
  });
  test("output is one line with spaces, and missing spaces or added commas are partly right", () => {
    const say = (text: string) => mark({ kind: "output", expected: "3 4", commonWrong: [] }, { kind: "output", text }).verdict;
    for (const text of ["3 4", "3 4 ", " 3  4", "3\n4"]) expect(say(text)).toBe("correct");
    for (const text of ["34", "3, 4"]) expect(say(text)).toBe("partly");
    for (const text of ["4 3", "", ","]) expect(say(text)).toBe("missed");
  });
  test("a choice of two is right only with both", () => {
    const { answer } = findItem("not-or.same", "main")!.questions[0];
    expect(isIncomplete(answer, { kind: "choice", picked: [0] })).toBe(true);
    for (const picked of [[0], [0, 1], [1, 2], [0, 1, 3]]) expect(mark(answer, { kind: "choice", picked }).verdict).toBe("missed");
    expect(mark(answer, { kind: "choice", picked: [0, 3] }).verdict).toBe("correct");
  });
});

describe("progress", () => {
  test("a miss comes back the next day and leaves when the follow-up is right", () => {
    const missed = attempt(first, 4, false);
    expect(mistakes(withAttempts(missed))).toEqual([{ snippet: first.snippet, followUp, dueOn: new Date(2027, 0, 5) }]);
    const again = attempt(followUp, 5, false);
    expect(mistakes(withAttempts(missed, again))[0]!.dueOn).toEqual(new Date(2027, 0, 6));
    expect(mistakes(withAttempts(missed, again, attempt(followUp, 6, true)))).toEqual([]);
  });
  test("answering the original correctly does not clear a mistake", () => {
    expect(mistakes(withAttempts(attempt(first, 4, false), attempt(first, 5, true)))).toHaveLength(1);
  });
  test("a missed Go deeper question is not a mistake", () => {
    expect(mistakes(withAttempts(attempt(ITEMS.find((i) => i.kind === "deeper")!, 4, false)))).toEqual([]);
  });
  test("a written answer waits until it is rated", () => {
    const item = ITEMS.find((i) => i.questions[0].answer.kind === "explain")!;
    const answers = { [item.questions[0].id]: perfect(item.questions[0]) };
    const open = submit(item, answers, new Date(), "x");
    expect(isRated(open, item)).toBe(false);
    expect(unfinished(withAttempts(open))).toBe(open);
    expect(open.answers).toEqual(answers);
  });
  test("the total counts each question once", () => {
    const progress = withAttempts(attempt(first, 4, true), attempt(followUp, 5, true), attempt(first, 6, false));
    expect(answeredSoFar(progress)).toEqual({ done: 1, total: main.length });
  });
});

test("block form shows every part of the code, in order", () => {
  const parts = (text: string) => text.replace(/[(){}[\]\s\u00a0]/g, "");
  const all = ITEMS.flatMap((item) => [item.code, ...item.questions.flatMap((q) => (q.answer.kind === "choice" ? q.answer.options.flatMap((o) => (o.code ? [o.code] : [])) : []))]).filter((code) => code.length > 0);
  expect(all.length).toBeGreaterThan(80);
  for (const code of all) {
    const shown = renderToStaticMarkup(createElement(Blocks, { lines: code, label: "" })).replace(/^<div[^>]*>/, "").replace(/<[^>]*>/g, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#x27;/g, "'");
    expect(parts(shown)).toBe(parts(code.join("\n")));
  }
});

describe("sessions", () => {
  const on = (day: number, hour = 22) => new Date(2027, 0, day, hour);
  const section = "algorithms";
  const itemsOf = (progress: Progress, mode: "sprint" | "strength", day: number) =>
    sessionPlaces(progress, buildSession(progress, mode, on(day), "s", section)).map((p) => p.item);
  const inSection = main.filter((i) => i.section === section);
  const easier = inSection.filter((i) => i.difficulty !== "hard");
  const hard = inSection.filter((i) => i.difficulty === "hard");

  test("a new sprint has five new questions that aren't hard, and a strength session has only hard ones", () => {
    expect(itemsOf(emptyProgress(), "sprint", 4)).toEqual(easier.slice(0, 5));
    expect(itemsOf(emptyProgress(), "strength", 4)).toEqual(hard.slice(0, 3));
  });
  test("a due follow-up comes first, and code that was missed today waits", () => {
    const progress = withAttempts(attempt(easier[0]!, 3, false), attempt(easier[1]!, 4, false));
    const items = itemsOf(progress, "sprint", 4);
    expect(items[0]).toBe(followUpOf(easier[0]!.snippet));
    expect(items.map((i) => i.snippet)).not.toContain(easier[1]!.snippet);
    expect(items).toHaveLength(5);
    // The other mode doesn't get it.
    expect(itemsOf(progress, "strength", 4)).toEqual(hard.slice(0, 3));
  });
  test("when nothing is new, what was seen longest ago fills the session as reviews", () => {
    const progress = withAttempts(...easier.map((item) => attempt(item, 4, true)));
    const session = buildSession(progress, "sprint", on(5), "s", section);
    expect(session.items).toHaveLength(5);
    expect(session.items.every((i) => i.review)).toBe(true);
    expect(new Set(sessionPlaces(progress, session).map((p) => p.item.snippet)).size).toBe(5);
  });
  test("there is nothing to do when everything was missed today", () => {
    expect(itemsOf(withAttempts(...hard.map((item) => attempt(item, 4, false))), "strength", 4)).toEqual([]);
  });
  test("a session goes on until each question is answered, and keeps its result after the next one starts", () => {
    const session = buildSession(emptyProgress(), "strength", new Date(2027, 0, 4, 21), "one", section);
    let progress: Progress = { ...emptyProgress(), session };
    expect(openSession(progress)!.next.item).toBe(hard[0]);
    const tag = { session: { id: "one", mode: "strength" as const, startedAt: session.startedAt } };
    progress = { ...progress, attempts: [...progress.attempts, attempt(hard[0]!, 4, true, tag), attempt(hard[1]!, 4, false, tag)] };
    expect(openSession(progress)!.next.item).toBe(hard[2]);
    expect(sessionResult(progress, "one")).toMatchObject({ mode: "strength", right: 1, seconds: 1800 });
    progress = { ...progress, attempts: [...progress.attempts, attempt(hard[2]!, 4, true, tag)] };
    expect(openSession(progress)).toBeUndefined();
    const { session: _over, ...later } = progress;
    expect(sessionResult(later, "one")).toMatchObject({ right: 2, places: [{ item: hard[0] }, { item: hard[1] }, { item: hard[2] }] });
    expect(sessionResult(later, "other")).toBeUndefined();
    expect(results(later).modes).toEqual([{ mode: "strength", right: 2, total: 3 }]);
  });
  test("a new question that turns out to be answered on another device isn't asked again, but a review is", () => {
    const session = { ...buildSession(emptyProgress(), "strength", on(4), "one"), items: [{ key: draftKey(hard[0]!) }, { key: draftKey(hard[1]!), review: true as const }] };
    expect(openSession({ ...withAttempts(attempt(hard[0]!, 3, true), attempt(hard[1]!, 3, true)), session })!.next.item).toBe(hard[1]);
  });
  test("submitting keeps only what identifies the session", () => {
    const session = buildSession(emptyProgress(), "sprint", on(4), "one");
    const saved = submit(first, { [first.questions[0].id]: perfect(first.questions[0]) }, on(4), "x", {}, false, session);
    expect(saved.session).toEqual({ id: "one", mode: "sprint", startedAt: on(4).toISOString() });
  });
  test("without a section, a session mixes them, and results are kept for each", () => {
    const session = buildSession(emptyProgress(), "sprint", on(4), "s");
    expect(new Set(sessionPlaces(emptyProgress(), session).map((p) => p.item.section)).size).toBeGreaterThan(1);
    const creative = main.find((i) => i.section === "creative")!;
    const progress = withAttempts(attempt(creative, 4, true), attempt(easier[0]!, 4, false));
    expect(results(progress).sections).toEqual([{ section: "creative", right: 1, total: 1 }, { section: "algorithms", right: 0, total: 1 }]);
    expect(answeredSoFar(progress, section)).toEqual({ done: 1, total: inSection.length });
  });
  test("an endurance session starts at 20 questions and grows by 5 up to 35, but only when completed", () => {
    const size = (...done: number[]) => {
      const attempts = done.flatMap((count, n) => main.slice(0, count).map((item) => attempt(item, 1, true, { id: `${n}-${item.id}`, session: { id: `e${n}`, mode: "endurance", startedAt: on(1).toISOString() } })));
      return buildSession(withAttempts(...attempts), "endurance", on(20), "s").items.length;
    };
    expect([size(), size(20), size(20, 24), size(20, 25), size(20, 25, 30), size(20, 25, 30, 35, 35)]).toEqual([20, 25, 25, 30, 35, 35]);
  });
  test("an endurance session has no hard questions and none to rate, and counts only the time on the questions", () => {
    const session = buildSession(emptyProgress(), "endurance", on(4), "e");
    const items = sessionPlaces(emptyProgress(), session).map((p) => p.item);
    expect(items.every((i) => i.difficulty !== "hard" && i.questions[0].answer.kind !== "explain")).toBe(true);
    expect(new Set(items.map((i) => i.section)).size).toBe(6);
    expect(new Set(items.slice(-5).map((i) => i.passage?.id))).toEqual(new Set([PASSAGES[0]!.id]));
    expect(items.slice(0, -5).some((i) => i.passage)).toBe(false);
    const tag = { session: { id: "e", mode: "endurance" as const, startedAt: session.startedAt } };
    const progress = { ...withAttempts(attempt(items[0]!, 5, true, { ...tag, seconds: 60 }), attempt(items[1]!, 5, true, { ...tag, seconds: 30 }), attempt(items[2]!, 6, false, { ...tag, seconds: 45 })), session };
    const result = sessionResult(progress, "e")!;
    expect(result.seconds).toBe(135);
    expect(breakdown(result.places).halves).toEqual([{ right: 2, total: 2 }, { right: 0, total: 1 }]);
  });
  test("every question says what it assesses", () => {
    for (const item of ITEMS) {
      const topics = assessed(item.topics).flatMap((idea) => idea.topics);
      expect(topics.map((t) => t.number).sort()).toEqual([...item.topics].sort());
      for (const t of topics) expect(t.name && t.about).toBeTruthy();
    }
    expect(assessed(findItem("positive-average.follow-up", "main")!.topics).map((i) => i.bigIdea)).toEqual(["Big idea 3: Algorithms and Programming"]);
    expect(assessed(["3.10", "1.4"]).map((i) => i.bigIdea)).toEqual(["Big idea 1: Creative Development", "Big idea 3: Algorithms and Programming"]);
  });
  test("a mode says how many new questions it has left, and only repeats once there are none", () => {
    expect(newLeft(emptyProgress(), "sprint")).toBe(81);
    expect(newLeft(emptyProgress(), "strength")).toBe(19);
    expect(newLeft(emptyProgress(), "sprint", "written")).toBe(24);
    const easier = ITEMS.filter((i) => i.kind === "question" && i.section === "creative" && i.difficulty !== "hard");
    expect(newLeft(emptyProgress(), "sprint", "creative")).toBe(easier.length);
    const one = withAttempts(...easier.slice(1).map((item) => attempt(item, 4, true)));
    expect(newLeft(one, "sprint", "creative")).toBe(1);
    const none = withAttempts(...easier.map((item) => attempt(item, 4, true)));
    expect(newLeft(none, "sprint", "creative")).toBe(0);
    expect(buildSession(none, "sprint", on(4), "s", "creative").items.every((i) => i.review)).toBe(true);
    expect(newLeft(none, "strength", "creative")).toBe(2);
  });
  test("the list of questions to rate leaves out what is rated, and what waits for the end of an endurance session", () => {
    expect(toRate(emptyProgress())).toEqual(ITEMS);
    const rated = setOpinion(emptyProgress(), ITEMS[0]!, "good", "", on(4));
    expect(toRate(rated)).toEqual(ITEMS.slice(1));
    const session = buildSession(emptyProgress(), "endurance", on(4), "s");
    const [first] = sessionPlaces(emptyProgress(), session);
    const waiting = { ...withAttempts({ ...attempt(first!.item, 4, true), session }), session };
    expect(toRate(waiting)).not.toContain(first!.item);
    expect(toRate({ ...waiting, session: undefined })).toContain(first!.item);
  });
  describe("written responses", () => {
    const pick = (progress: Progress, mode: "sprint" | "strength" | "endurance", day = 4) => sessionPlaces(progress, buildSession(progress, mode, on(day), "s", "written")).map((p) => p.item);
    const all = ITEMS.filter((item) => item.program);
    const about = (n: number) => all.filter((item) => item.program === PROGRAMS[n]);
    test("strength is one prompt, endurance is all four about one program, and other sections leave them out", () => {
      expect(pick(emptyProgress(), "sprint")).toEqual([]);
      expect(pick(emptyProgress(), "strength")).toEqual([all[0]]);
      expect(pick(emptyProgress(), "endurance").map((i) => i.type)).toEqual(["written-1", "written-2a", "written-2b", "written-2c"]);
      expect(pick(emptyProgress(), "endurance")).toEqual(about(5));
      expect(pick(withAttempts(attempt(about(5)[0]!, 3, true)), "endurance")).toEqual(about(4));
      for (const mode of ["sprint", "strength", "endurance"] as const) expect(sessionPlaces(emptyProgress(), buildSession(emptyProgress(), mode, on(4), "s")).some((p) => p.item.program)).toBe(false);
      expect(examSeconds(about(0).map((item) => ({ item })))).toBe(3600);
    });
    test("the answers in an open endurance session wait for its end to be rated", () => {
      const session = buildSession(emptyProgress(), "endurance", on(4), "s", "written");
      const waiting = { ...attempt(about(5)[0]!, 4, true), ratings: {}, session };
      expect(unfinished({ ...withAttempts(waiting), session })).toBeUndefined();
      expect(unfinished(withAttempts(waiting))).toBe(waiting);
    });
    test("a missed kind of prompt comes first from the next day, about something new, and never as a follow-up", () => {
      const [one, twoA] = about(0) as [Item, Item];
      const progress = withAttempts(attempt(one, 4, false));
      expect(mistakes(progress)).toEqual([]);
      expect(pick(progress, "strength", 4)).toEqual([twoA]);
      expect(pick(progress, "strength", 5)).toEqual([about(1)[0]]);
      expect(pick(withAttempts(attempt(one, 4, false), attempt(about(1)[0]!, 5, true)), "strength", 6)).toEqual([twoA]);
    });
    test("when everything has been answered, the longest unseen comes back", () => {
      const done = withAttempts(...all.map((item, i) => attempt(item, 1 + i, true)));
      expect(pick(done, "strength", 28)).toEqual([all[0]]);
      expect(pick(done, "endurance", 28)).toEqual(about(0));
    });
  });
  test("a sprint on passages is one whole passage, and only then the next", () => {
    const about = (progress: Progress) => sessionPlaces(progress, buildSession(progress, "sprint", on(4), "s", "passages")).map((p) => p.item);
    const first = about(emptyProgress());
    expect(first.map((i) => i.passage)).toEqual(Array(5).fill(PASSAGES[0]));
    expect(about(withAttempts(...first.slice(0, 2).map((i) => attempt(i, 4, true)))).map((i) => i.id)).toEqual(first.slice(2).map((i) => i.id));
    expect(about(withAttempts(...first.map((i) => attempt(i, 4, true)))).map((i) => i.passage)).toEqual(Array(5).fill(PASSAGES[1]));
    expect(sessionPlaces(emptyProgress(), buildSession(emptyProgress(), "sprint", on(4), "s")).some((p) => p.item.passage)).toBe(false);
  });
  test("an endurance session on passages keeps each passage together", () => {
    const items = sessionPlaces(emptyProgress(), buildSession(emptyProgress(), "endurance", on(4), "e", "passages")).map((p) => p.item.passage!.id);
    expect(items).toEqual(PASSAGES.flatMap((p) => Array(5).fill(p.id)));
  });
  test("the text of every flowchart block fits into its shape", () => {
    for (const { charts = [] } of PASSAGES) for (const { blocks } of charts) for (const [kind, text] of Object.values(blocks)) {
      const lines = wrapped(text, FITS[kind]);
      expect(lines.length, text).toBeLessThanOrEqual(MOST_LINES);
      expect(Math.max(...lines.map((l) => l.length)), text).toBeLessThanOrEqual(FITS[kind]);
    }
  });
  test("every mode has enough questions to start with", () => {
    for (const { size, difficulties } of Object.values(MODES)) expect(main.filter((i) => (difficulties as readonly string[]).includes(i.difficulty)).length).toBeGreaterThanOrEqual(size);
  });
});

describe("reviews", () => {
  // The first two have a Go deeper question.
  const items = [...main].sort((a, b) => Number(!findItem(b.id, "deeper")) * -1 - Number(!findItem(a.id, "deeper")) * -1);
  const [one] = items as [Item];
  const on = (day: number) => new Date(2027, 0, day, 8);
  const ready = (progress: Progress, day: number) => reviews(progress, on(day)).ready.map((r) => r.snippet);
  const right = (index: number, day: number) => attempt(items[index]!, day, true);
  const reviewed = (index: number, day: number, good = true) => attempt(followUpOf(items[index]!.snippet), day, good);
  const names = (...indexes: number[]) => indexes.map((i) => items[i]!.snippet);
  const deeper = (index: number) => findItem(items[index]!.id, "deeper")!;

  test("start seven days after the last answer about the snippet, with its follow-up question", () => {
    const progress = withAttempts(right(0, 4));
    const next = { snippet: one.snippet, item: followUpOf(one.snippet), dueOn: new Date(2027, 0, 11) };
    expect(reviews(progress, on(10))).toEqual({ ready: [], next, nextOn: new Date(2027, 0, 11) });
    expect(reviews(progress, on(11))).toEqual({ ready: [next], next });
    expect(reviews(emptyProgress(), on(4))).toEqual({ ready: [] });
  });
  test("come three a day, the longest unseen first", () => {
    const seen = [right(3, 1), right(0, 2), right(1, 2), right(2, 3), right(4, 4)];
    expect(ready(withAttempts(...seen), 20)).toEqual(names(3, 0, 1));
    expect(ready(withAttempts(...seen, reviewed(3, 20)), 20)).toEqual(names(0, 1));
    const three = withAttempts(...seen, reviewed(3, 20), reviewed(0, 20), reviewed(1, 20, false));
    expect(reviews(three, on(20))).toMatchObject({ ready: [], nextOn: new Date(2027, 0, 21) });
  });
  test("wait while a follow-up is due, and return once it is done", () => {
    const seen = [right(0, 1), attempt(items[1]!, 12, false)];
    expect(ready(withAttempts(...seen), 12)).toEqual(names(0));
    expect(ready(withAttempts(...seen), 13)).toEqual([]);
    expect(ready(withAttempts(...seen, reviewed(1, 13)), 13)).toEqual(names(0));
  });
  test("a missed review becomes a follow-up, and a correct one goes to the back of the line", () => {
    const missed = withAttempts(right(0, 1), right(1, 2), reviewed(0, 10, false));
    expect(mistakes(missed).map((m) => [m.snippet, m.dueOn])).toEqual([[one.snippet, new Date(2027, 0, 11)]]);
    expect(ready(withAttempts(right(0, 1), right(1, 2), reviewed(0, 10)), 20)).toEqual(names(1, 0));
  });
  test("can be brought up early, and start over once every answered question has been reviewed", () => {
    let progress = withAttempts(right(0, 1), right(1, 2), attempt(deeper(1), 2, true), attempt(items[2]!, 3, false));
    const seen: string[] = [];
    for (let i = 0; i < 8; i++) {
      const { ready: none, next } = reviews(progress, on(4));
      expect(none).toEqual([]);
      seen.push(draftKey(next!.item));
      progress = withAttempts(...progress.attempts, attempt(next!.item, 4, true, { review: true, id: `review-${i}`, submittedAt: new Date(2027, 0, 4, 9, i).toISOString() }));
    }
    const [a, b] = [0, 1].map((i) => ({ main: draftKey(items[i]!), deeper: draftKey(deeper(i)), followUp: draftKey(followUpOf(items[i]!.snippet)) }));
    expect(seen).toEqual([a!.followUp, b!.followUp, a!.deeper, b!.main, a!.main, b!.deeper, a!.followUp, b!.followUp]);
    expect(reviewIds(progress).size).toBe(8);
  });
  test("include a new Go deeper question only once its main question is answered, and count a miss there", () => {
    const before = [right(0, 1), reviewed(0, 10)];
    expect(reviews(withAttempts(...before), on(11)).next!.item).toBe(deeper(0));
    expect(mistakes(withAttempts(...before, attempt(deeper(0), 11, false, { review: true })))).toHaveLength(1);
    expect(mistakes(withAttempts(...before, attempt(deeper(0), 11, false)))).toEqual([]);
    expect(reviews(withAttempts(...before, attempt(deeper(0), 11, true, { review: true })), on(12)).next!.item).toBe(one);
  });
  test("of any question count when missed, but don't change the stats", () => {
    const before = withAttempts(right(0, 1), attempt(deeper(0), 1, false), reviewed(0, 10));
    expect(mistakes(before)).toEqual([]);
    expect(mistakes(withAttempts(...before.attempts, attempt(deeper(0), 20, false)))[0]!.dueOn).toEqual(new Date(2027, 0, 21));
    const missedAgain = withAttempts(...before.attempts, attempt(one, 20, false));
    expect(mistakes(missedAgain)).toHaveLength(1);
    expect(results(missedAgain)).toMatchObject({ right: 1, total: 1 });
  });
  test("are told apart from follow-ups", () => {
    const progress = withAttempts(right(0, 1), reviewed(0, 10, false), reviewed(0, 11), reviewed(0, 20));
    expect([...reviewIds(progress)]).toEqual([10, 20].map((d) => `${followUpOf(one.snippet).id}-main-${d}`));
  });
});

test("the chat text holds the code, the options, my answer, the key and who rated it", () => {
  const item = findItem("count-until.numbers", "main")!;
  const text = chatText(item, attempt(item, 4, true));
  for (const piece of [item.code[1]!, item.questions[0].prompt, "A. `1 2 3 4 5`", "**My answer:**\n\nB. `1 2 3 4`", "(marked by the app)"]) expect(text).toContain(piece);
  const robot = findItem(`robot-stairs.${findSnippet("robot-stairs")!.questions[0]!.id}`, "main")!;
  expect(chatText(robot, attempt(robot, 4, false))).toContain("The robot faces right.");
});

test("thinking is kept with the answer only when there is some", () => {
  const item = findItem("three-ifs.shown", "main")!;
  const answers = { shown: perfect(item.questions[0]) };
  expect(submit(item, answers, new Date(), "x", { shown: " " }).thinking).toBeUndefined();
  const saved = submit(item, answers, new Date(), "x", { shown: "every IF is checked" });
  expect(saved.thinking).toEqual({ shown: "every IF is checked" });
  expect(saved.ratings.shown).toMatchObject({ verdict: "correct", by: "app" });
  expect(chatText(item, saved)).toContain("every IF is checked");
});
