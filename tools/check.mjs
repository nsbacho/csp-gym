// Checks packs of exercises: their structure, AP CSP limits, and every answer that running the pseudocode can prove.
// Usage: node tools/check.mjs pack.json [more.json]
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import topicList from "../content/topics.json" with { type: "json" };
import { DESCRIBED, parse, run, runAll, seen, Unclear } from "./pseudocode.mjs";

export const TYPES = ["output-prediction", "code-tracing", "algorithm-recognition", "logical-error", "comparing-solutions", "completing-code", "summarizing", "key-ideas", "written-1", "written-2a", "written-2b", "written-2c"];
const DIFFICULTIES = ["easy", "medium", "hard"];

// What each object may contain. A trailing "?" marks an optional field.
const SHAPES = {
  pack: { format: "string", packId: "string", title: "string", language: "string", section: "string", "passages?": "object", "programs?": "object", snippets: "list" },
  program: { title: "string", about: "strings", inputs: "strings", code: "lines", reference: "object" },
  passage: { title: "string", text: "strings", "charts?": "list" },
  chart: { title: "string", blocks: "object", arrows: "list" },
  snippet: {
    id: "string", status: "string", difficulty: "string", title: "string", topics: "strings", trap: "string", "intro?": "string", "passage?": "string", "program?": "string",
    "grid?": "object", "table?": "table", "network?": "network", code: "lines", "blocks?": "boolean", takeaway: "string", questions: "list", "followUp?": "object",
  },
  followUp: { "intro?": "string", "grid?": "object", "table?": "table", "network?": "network", code: "lines", "blocks?": "boolean", "topics?": "strings", question: "object" },
  question: {
    id: "string", type: "string", "intro?": "string", "change?": "list", prompt: "string", "input?": "string", answer: "object",
    "explanation?": "string", "picture?": "lines", "tests?": "list", "deeper?": "object",
  },
  deeper: { "topics?": "strings", prompt: "string", "input?": "string", answer: "object", "explanation?": "string", "tests?": "list" },
  grid: { rows: "strings", start: "list", facing: "string" },
  test: { "before?": "lines", "replace?": "list", "after?": "lines", "value?": "string", "expected?": "string", "inputs?": "strings" },
  explain: { kind: "string", "code?": "boolean", "point?": "boolean", model: "string", lookFor: "strings", slips: "list" },
  slip: { says: "string", why: "string" },
  value: { kind: "string", "expected?": "string", "throws?": "string", "canError?": "boolean", commonWrong: "list" },
  wrongValue: { "text?": "string", "error?": "boolean", why: "string" },
  output: { kind: "string", expected: "string", commonWrong: "list" },
  wrongOutput: { text: "string", why: "string" },
  trace: { kind: "string", after: "string", columns: "strings", rows: "list", commonWrong: "list" },
  wrongTrace: { rows: "list", why: "string" },
  choice: { kind: "string", "pick?": "number", "random?": "string", options: "list" },
  option: { "text?": "string", "code?": "lines", "call?": "string", "should?": "string", "predicts?": "texts", "correct?": "boolean", why: "string" },
};

const isText = (v) => typeof v === "string" && v.trim() !== "";
// The longest line that an iPhone shows without sideways scrolling.
const WIDEST = 44;
const LONGEST = 20;
const TESTS = {
  string: isText,
  number: Number.isInteger,
  boolean: (v) => typeof v === "boolean",
  object: (v) => v !== null && typeof v === "object" && !Array.isArray(v),
  list: Array.isArray,
  strings: (v) => Array.isArray(v) && v.length > 0 && v.every(isText),
  table: (v) => Array.isArray(v) && v.length > 1 && v.every((row) => TESTS.strings(row) && row.length === v[0].length),
  network: (v) => TESTS.object(v) && TESTS.object(v.devices) && Object.values(v.devices).every((p) => p.length === 2 && p.every((n) => n > 0))
    && Array.isArray(v.links) && v.links.length > 0 && v.links.every((l) => l.length === 2 && l[0] !== l[1] && l.every((name) => name in v.devices)),
  texts: (v) => Array.isArray(v) && v.length > 0 && v.every((t) => typeof t === "string"),
  lines: (v) => Array.isArray(v) && v.every((l) => typeof l === "string" && !l.includes("\n")),
};

const quoted = (value) => (value === undefined ? "nothing" : JSON.stringify(value));
const tidy = (text) => text.replace(/\s+/g, "").toLowerCase();

/** Two lists read with the same index. College Board leaves this out of the exam. */
function readsListsTogether(code) {
  let found = false;
  const look = (node, loop) => {
    if (node === null || typeof node !== "object") return;
    const inside = ["until", "times", "each"].includes(node.is) ? new Map() : loop;
    if (inside && ["item", "setItem"].includes(node.is) && node.index.is === "name") {
      const lists = inside.get(node.index.name) ?? new Set();
      inside.set(node.index.name, lists.add(node.name));
      if (lists.size > 1) found = true;
    }
    for (const part of Object.values(node)) look(part, inside);
  };
  look(parse(code), undefined);
  return found;
}

/** Checks a parsed pack. Returns its problems and how many answers were proved by running code. `unproved` counts the ones about ideas. */
export function checkPack(pack) {
  const problems = [];
  let ran = 0;
  let unproved = 0;
  const say = (where, message) => problems.push(`${where}: ${message}`);

  function shape(value, name, where) {
    if (!TESTS.object(value)) {
      say(where, "should be an object");
      return false;
    }
    let ok = true;
    const allowed = new Map(Object.entries(SHAPES[name]).map(([k, t]) => [k.replace("?", ""), [t, k.endsWith("?")]]));
    for (const key of Object.keys(value)) if (!allowed.has(key)) { say(where, `has an unknown field "${key}"`); ok = false; }
    for (const [key, [type, optional]] of allowed) {
      if (value[key] === undefined) {
        if (!optional) { say(where, `is missing "${key}"`); ok = false; }
      } else if (!TESTS[type](value[key])) { say(where, `"${key}" is not a valid ${type}`); ok = false; }
    }
    return ok;
  }

  function swap(code, pairs = [], where) {
    for (const pair of pairs) {
      if (!Array.isArray(pair) || pair.length !== 2 || !pair.every((p) => typeof p === "string") || pair[0] === "") {
        say(where, "each replacement needs the old text and the new text");
        return null;
      }
      const found = code.split(pair[0]).length - 1;
      if (found !== 1) {
        say(where, `replacement text ${quoted(pair[0])} appears ${found} times, not once`);
        return null;
      }
      code = code.replace(pair[0], () => pair[1]);
    }
    return code;
  }

  /** Runs something that may turn out not to be valid pseudocode. */
  function attempt(where, work) {
    try {
      return work();
    } catch (error) {
      if (!(error instanceof Unclear)) throw error;
      say(where, error.message);
      return undefined;
    }
  }

  function codeLimits(lines, where, intro = "", longest = LONGEST) {
    for (const name of DESCRIBED) if (lines.join("\n").includes(`${name}(`) && !intro.includes(`${name}(`)) say(where, `the intro has to describe ${name}`);
    if (lines.length > longest) say(where, `the code has ${lines.length} lines, more than ${longest}`);
    for (const line of lines) if (line.length > WIDEST) say(where, `a line has ${line.length} characters, more than ${WIDEST}: ${line}`);
    const code = lines.join("\n");
    attempt(where, () => { if (readsListsTogether(code)) say(where, "goes through two lists with the same index, which is outside AP CSP"); });
  }

  function gridIsFine(grid, where) {
    if (grid === undefined) return true;
    if (!shape(grid, "grid", where)) return false;
    const { rows, start, facing } = grid;
    if (!rows.every((r) => /^[.#G]+$/.test(r) && r.length === rows[0].length)) say(where, "grid rows need the same length, and only . # and G");
    else if (rows.join("").split("G").length !== 2) say(where, "the grid needs exactly one G");
    else if (!["up", "right", "down", "left"].includes(facing)) say(where, "the robot faces an unknown direction");
    else if (rows[start[0] - 1]?.[start[1] - 1] !== ".") say(where, "the robot doesn't start on an open square");
    else return true;
    return false;
  }

  function checkChart({ blocks, arrows }, where) {
    const places = new Set();
    for (const [id, [kind, text, column, row]] of Object.entries(blocks)) {
      const out = arrows.filter((a) => a[0] === id);
      if (!["oval", "io", "decision", "result"].includes(kind) || !isText(text) || !(column >= 1 && column <= 2) || !(row >= 1)) say(where, `block "${id}" is not valid`);
      if (places.has(`${column},${row}`)) say(where, `block "${id}" is on top of another one`);
      places.add(`${column},${row}`);
      if (kind === "decision" ? out.map((a) => a[2]).sort().join() !== "No,Yes" : out.length !== (kind === "result" ? 0 : 1)) say(where, `block "${id}" has the wrong ways out`);
      if (kind !== "oval" && !arrows.some((a) => a[1] === id)) say(where, `nothing leads to block "${id}"`);
    }
    for (const [from, to] of arrows) if (!blocks[from] || !blocks[to]) say(where, `an arrow from "${from}" to "${to}" has no block`);
  }

  function blocksAreFine({ blocks, code, question }, questions, where) {
    if (blocks && code.length === 0 && ![question ?? questions].flat().some((q) => q?.answer?.options?.some((o) => o.code))) say(where, "has no code to show in blocks");
  }

  const wrongs = (list, name, where) => list.forEach((w, i) => shape(w, name, `${where} / commonWrong ${i + 1}`));
  const distinct = (texts, where) => {
    const all = texts.filter((t) => t !== undefined).map(tidy);
    if (new Set(all).size !== all.length) say(where, "two answers are the same");
  };

  function checkChoice(q, code, grid, where) {
    const { options, pick = 1, random } = q.answer;
    if (!options.every((o, i) => shape(o, "option", `${where} / option ${i + 1}`))) return;
    if (options.length !== 4) say(where, "needs four options, like the exam");
    if (![1, 2].includes(pick)) say(where, '"pick" should be 1 or 2');
    if (options.filter((o) => o.correct).length !== pick) say(where, `needs exactly ${pick} correct`);
    if (pick === 2 && !/\btwo\b/.test(q.prompt)) say(where, "the prompt should say that there are two answers");
    distinct(options.map((o) => o.text ?? o.call ?? o.code?.join("\n")), where);
    // With no code and no grid, there is nothing to run. A person has to check these.
    if (code === "" && !grid && options.every((o) => o.text !== undefined)) {
      if (random || q.tests || options.some((o) => o.predicts)) say(where, "has tests or predictions, but no code to run");
      unproved++;
      return;
    }
    const tests = q.tests ?? [{}];
    options.forEach((option, i) => {
      const at = `${where} / option ${"ABCD"[i]}`;
      if ([option.text, option.code, option.call].filter((x) => x !== undefined).length !== 1) return say(at, "needs exactly one of text, code and call");
      if (option.code) for (const line of option.code) if (line.length > WIDEST) say(at, `a line has more than ${WIDEST} characters: ${line}`);
      let right;
      if (option.call) {
        if (option.should === undefined) return say(at, 'a call needs "should", the value it is meant to return');
        const actual = attempt(at, () => seen(run(code, { grid, value: option.call })));
        if (actual === undefined) return;
        // These questions ask which calls go wrong.
        right = actual !== option.should;
      } else if (random === "chance") {
        const results = attempt(at, () => runAll(code, { grid, value: tests[0].value }));
        if (!results) return;
        if (option.predicts?.length !== 1 || tests[0].expected === undefined) return say(at, 'needs one percentage in "predicts", and a test with the "expected" result');
        const chance = results.filter((r) => seen(r) === tests[0].expected).reduce((sum, r) => sum + r.chance, 0);
        right = Math.abs(chance * 100 - Number(option.predicts[0])) < 1e-9;
      } else if (random) {
        const possible = attempt(at, () => new Set(runAll(code, { grid, value: tests[0].value }).map(seen)));
        if (!possible) return;
        if (option.predicts?.length !== 1) return say(at, 'needs one text in "predicts"');
        right = possible.has(option.predicts[0]) === (random === "possible");
      } else {
        if (!option.code && option.predicts?.length !== tests.length) return say(at, `"predicts" needs one text for each test`);
        const results = tests.map((t, n) => {
          const spot = `${at} / test ${n + 1}`;
          const original = swap(code, t.replace, spot);
          if (original === null) return undefined;
          const whole = (middle) => [...(t.before ?? []), middle, ...(t.after ?? [])].join("\n");
          const go = (middle) => attempt(spot, () => seen(run(whole(middle), { grid, value: t.value })));
          // An option with code either completes the task or does the same as the code on the page.
          if (option.code) {
            const mine = go(option.code.join("\n"));
            const wanted = t.expected ?? go(original);
            return mine === undefined || wanted === undefined ? undefined : mine === wanted;
          }
          const actual = go(original);
          return actual === undefined ? undefined : actual === option.predicts[n];
        });
        if (results.includes(undefined)) return;
        right = results.every(Boolean);
      }
      ran++;
      if (right !== (option.correct === true)) say(at, right ? "is marked wrong, but running the code shows that it is right" : "is marked correct, but running the code shows that it is wrong");
    });
  }

  /** Runs a sample program with the given inputs, and compares the result with what a model answer says. */
  function prove(program, code, test, where) {
    const changed = swap(code, test.replace, where);
    if (changed === null) return;
    const inputs = test.inputs ?? program.inputs;
    let n = 0;
    // A loop with five inputs gets them from a list, because the text has only one INPUT.
    const filled = inputs.length > 1 ? `inputs ← [${inputs.join(", ")}]\nturn ← 0\n${changed.replace(/( *)(\w+) ← INPUT\(\)/, "$1turn ← turn + 1\n$1$2 ← inputs[turn]")}`
      : changed.replace(/INPUT\(\)/g, () => inputs[n++] ?? "INPUT()");
    const actual = attempt(where, () => seen(run([filled, ...(test.after ?? [])].join("\n"), { value: test.value })));
    if (actual === undefined || test.expected === undefined) return;
    ran++;
    if (actual.trim() !== test.expected.trim()) say(where, `a model answer says ${quoted(test.expected)}, but the program gives ${quoted(actual)}`);
  }

  function ask(q, name, code, grid, where) {
    if (!shape(q, name, where)) return;
    const key = q.answer;
    if (!["explain", "value", "output", "trace", "choice"].includes(key.kind)) return say(where, `unknown kind of answer ${quoted(key.kind)}`);
    if (!shape(key, key.kind, `${where} / answer`)) return;
    if (key.kind !== "explain" && !q.explanation) say(where, 'is missing "explanation"');
    for (const [i, t] of (q.tests ?? []).entries()) if (!shape(t, "test", `${where} / test ${i + 1}`)) return;
    if (key.kind === "explain") { key.slips.forEach((s, i) => shape(s, "slip", `${where} / slip ${i + 1}`)); return; }
    if (key.kind === "choice") return checkChoice(q, code, grid, where);
    const [t = {}] = q.tests ?? [];
    const tested = swap(code, t.replace, where);
    if (tested === null) return;
    const whole = [...(t.before ?? []), tested, ...(t.after ?? [])].join("\n");
    if (key.kind === "trace") {
      wrongs(key.commonWrong, "wrongTrace", where);
      const result = attempt(where, () => run(whole, { grid, record: { after: key.after, columns: key.columns } }));
      if (!result) return;
      ran++;
      if (JSON.stringify(result.rows) !== JSON.stringify(key.rows)) say(where, `the answer key says ${JSON.stringify(key.rows)}, but the code gives ${JSON.stringify(result.rows)}`);
      return;
    }
    wrongs(key.commonWrong, key.kind === "value" ? "wrongValue" : "wrongOutput", where);
    distinct([key.expected, ...key.commonWrong.map((w) => w.text)], where);
    const value = key.kind === "value" ? t.value ?? q.input : undefined;
    if (key.kind === "value" && value === undefined) return say(where, "needs a value to work out, in a test or as input");
    if (key.kind === "value" && (key.expected === undefined) === (key.throws === undefined)) return say(where, 'needs either "expected" or "throws"');
    const actual = attempt(where, () => seen(run(whole, { grid, value })));
    if (actual === undefined) return;
    ran++;
    const wanted = key.throws !== undefined ? "error" : key.expected;
    if (actual !== wanted) say(where, `the answer key says ${quoted(wanted)}, but the code gives ${quoted(actual)}`);
  }

  if (!shape(pack, "pack", "pack")) return { problems, ran, unproved };
  if (pack.language !== "pseudocode") say("pack", 'the language should be "pseudocode"');
  const passages = pack.passages ?? {};
  for (const [id, p] of Object.entries(passages)) {
    const where = `passage ${id}`;
    if (!shape(p, "passage", where)) continue;
    if (pack.snippets.filter((s) => s.passage === id).length !== 5) say(where, "needs five questions, like the exam");
    for (const chart of p.charts ?? []) if (shape(chart, "chart", where)) checkChart(chart, `${where} / ${chart.title}`);
  }
  const programs = pack.programs ?? {};
  for (const [id, p] of Object.entries(programs)) {
    const where = `program ${id}`;
    if (!shape(p, "program", where)) continue;
    codeLimits(p.code, where, "", 40);
    const kinds = pack.snippets.filter((s) => s.program === id).map((s) => s.questions[0]?.type).join();
    if (kinds !== "written-1,written-2a,written-2b,written-2c") say(where, "needs the four written responses, in order");
    for (const part of ["procedure", "call", "store", "use"]) {
      const [from, to] = p.reference[part] ?? [];
      if (!(from >= 1 && from <= to && to <= p.code.length)) say(where, `the reference has no valid lines for "${part}"`);
    }
    const [from, to] = p.reference.procedure ?? [];
    const procedure = p.code.slice(from - 1, to).join("\n");
    if (!/^PROCEDURE \w+\(\w/.test(procedure) || !/\bIF\(/.test(procedure) || !/\b(REPEAT|FOR EACH)\b/.test(procedure)) say(where, "the procedure needs a parameter, a selection and an iteration, like the exam asks for");
    prove(p, p.code.join("\n"), {}, where);
  }
  const ids = new Set();
  for (const s of pack.snippets) {
    const where = s?.id ?? "exercise with no id";
    if (ids.has(s?.id)) say(where, "this id is used twice");
    ids.add(s?.id);
    if (!shape(s, "snippet", where)) continue;
    if (!["draft", "ready"].includes(s.status)) say(where, 'status should be "draft" or "ready"');
    if (!DIFFICULTIES.includes(s.difficulty)) say(where, "difficulty should be easy, medium or hard");
    for (const t of [s, ...(s.questions ?? []).map((q) => q?.deeper), s.followUp].flatMap((part) => part?.topics ?? [])) if (!(t in topicList.topics)) say(where, `topic ${quoted(t)} is not in content/topics.json`);
    if (s.passage !== undefined && !passages[s.passage]) say(where, `the passage ${quoted(s.passage)} doesn't exist`);
    blocksAreFine(s, s.questions, where);
    if (s.program !== undefined && !programs[s.program]) say(where, `the program ${quoted(s.program)} doesn't exist`);
    if (!s.program && !s.followUp) say(where, 'is missing "followUp"');
    const asked = new Set();
    if (gridIsFine(s.grid, where)) for (const q of s.questions) {
      const at = `${where} / ${q?.id}`;
      if (asked.has(q?.id) || ["follow-up", "deeper"].includes(q?.id)) say(at, "this question id can't be used");
      asked.add(q?.id);
      const code = swap(s.code.join("\n"), q.change, at);
      if (code === null) continue;
      codeLimits(code.split("\n"), at, q.intro ?? s.intro);
      ask(q, "question", code, s.grid, at);
      if (!TYPES.includes(q.type)) say(at, `unknown type ${quoted(q.type)}`);
      if (programs[s.program]) (q.tests ?? []).forEach((t, i) => prove(programs[s.program], programs[s.program].code.join("\n"), t, `${at} / test ${i + 1}`));
      if (q.deeper) ask(q.deeper, "deeper", code, s.grid, `${at} / deeper`);
    }
    if (s.questions.length === 0) say(where, "needs a question");
    if (!s.followUp) continue;
    const at = `${where} / follow-up`;
    if (!shape(s.followUp, "followUp", at) || !gridIsFine(s.followUp.grid, at)) continue;
    blocksAreFine(s.followUp, [], at);
    codeLimits(s.followUp.code, at, s.followUp.intro);
    ask(s.followUp.question, "question", s.followUp.code.join("\n"), s.followUp.grid, at);
    if (!TYPES.includes(s.followUp.question.type)) say(at, `unknown type ${quoted(s.followUp.question.type)}`);
  }
  return { problems, ran, unproved };
}

async function main(files) {
  if (files.length === 0) {
    console.error("Usage: node tools/check.mjs pack.json [more.json]");
    return 2;
  }
  let failed = false;
  for (const file of files) {
    let pack;
    try {
      pack = JSON.parse(await readFile(file, "utf8"));
    } catch (error) {
      console.log(`${file}: can't be read as JSON. ${error.message}`);
      failed = true;
      continue;
    }
    const { problems, ran, unproved } = checkPack(pack);
    failed ||= problems.length > 0;
    console.log(problems.length === 0
      ? `${file}: ${pack.snippets.length} exercises OK, ${ran} answers and choices proved by running the code${unproved ? `, ${unproved} questions about ideas to check by hand` : ""}`
      : `${file}: ${problems.length} problem${problems.length === 1 ? "" : "s"}\n${problems.map((p) => `  - ${p}`).join("\n")}`);
  }
  return failed ? 1 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exitCode = await main(process.argv.slice(2));
