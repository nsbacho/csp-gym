// Runs AP CSP pseudocode the way College Board's exam reference sheet describes it.
// Anything the sheet leaves open, such as dividing by zero or joining strings, is refused, so that no exercise relies on it.

/** The program itself goes wrong, in a way that the reference sheet describes. */
export class ProgramError extends Error {}
/** The code isn't valid pseudocode, or its meaning isn't settled by the reference sheet. */
export class Unclear extends Error {}
class Endless extends Error {}
class Returned { constructor(value) { this.value = value; } }

/** Procedures that aren't on the reference sheet. As on the exam, a question that uses one has to describe it. */
export const DESCRIBED = ["concat", "substring"];

const WORDS = new Set(["IF", "ELSE", "REPEAT", "TIMES", "UNTIL", "FOR", "EACH", "IN", "PROCEDURE", "RETURN", "NOT", "AND", "OR", "MOD", "true", "false"]);
const TOKEN = /\s*(?:("[^"\n]*")|(\d+(?:\.\d+)?)|([A-Za-z_]\w*)|(←|≠|≥|≤|[-+*/=<>(){}[\],]))/y;

function tokens(code) {
  const list = [];
  const end = code.trimEnd().length;
  TOKEN.lastIndex = 0;
  while (TOKEN.lastIndex < end) {
    const at = TOKEN.lastIndex;
    const match = TOKEN.exec(code);
    if (!match) throw new Unclear(`can't read ${JSON.stringify(code.slice(at).trim().slice(0, 12))}`);
    const [, text, number, word, sign] = match;
    const line = code.slice(0, TOKEN.lastIndex).split("\n").length;
    if (text !== undefined) list.push({ kind: "text", value: text.slice(1, -1), line });
    else if (number !== undefined) list.push({ kind: "number", value: Number(number), line });
    else if (word !== undefined) list.push({ kind: WORDS.has(word) ? word : "name", value: word, line });
    else list.push({ kind: sign, value: sign, line });
  }
  return list;
}

const LEVELS = [["OR"], ["AND"], ["NOT"], ["=", "≠", ">", "<", "≥", "≤"], ["+", "-"], ["*", "/", "MOD"]];

/** Turns code into a list of statements. */
export function parse(code) {
  const list = tokens(code);
  let at = 0;
  const peek = (ahead = 0) => list[at + ahead]?.kind;
  const take = (kind) => {
    const token = list[at];
    if (token?.kind !== kind) throw new Unclear(`line ${token?.line ?? "after the end"}: expected ${kind}, found ${token?.value ?? "nothing"}`);
    at++;
    return token;
  };
  const listOf = (close, item) => {
    const items = [];
    while (peek() !== close) {
      if (items.length > 0) take(",");
      items.push(item());
    }
    take(close);
    return items;
  };

  function expression(level = 0) {
    if (level === LEVELS.length) return unary();
    if (LEVELS[level][0] === "NOT") {
      if (peek() !== "NOT") return expression(level + 1);
      take("NOT");
      return { is: "not", value: expression(level) };
    }
    let left = expression(level + 1);
    while (LEVELS[level].includes(peek())) {
      const op = take(peek()).kind;
      left = { is: "op", op, left, right: expression(level + 1) };
      if (level === 3 && LEVELS[3].includes(peek())) throw new Unclear("two comparisons in a row");
    }
    return left;
  }
  function unary() {
    if (peek() !== "-") return primary();
    take("-");
    return { is: "minus", value: unary() };
  }
  function primary() {
    const kind = peek();
    if (kind === "number" || kind === "text") return { is: "value", value: take(kind).value };
    if (kind === "true" || kind === "false") return { is: "value", value: take(kind).kind === "true" };
    if (kind === "[") { take("["); return { is: "list", items: listOf("]", expression) }; }
    if (kind === "(") {
      take("(");
      const inside = expression();
      take(")");
      return inside;
    }
    const name = take("name").value;
    if (peek() === "(") { take("("); return { is: "call", name, args: listOf(")", expression) }; }
    if (peek() === "[") {
      take("[");
      const index = expression();
      take("]");
      return { is: "item", name, index };
    }
    return { is: "name", name };
  }
  function block() {
    take("{");
    const body = [];
    while (peek() !== "}") body.push(statement());
    take("}");
    return body;
  }
  const condition = () => {
    take("(");
    const value = expression();
    take(")");
    return value;
  };
  function statement() {
    const { line } = list[at] ?? {};
    return { ...bare(), line };
  }
  function bare() {
    switch (peek()) {
      case "IF": {
        take("IF");
        const test = condition();
        const then = block();
        if (peek() !== "ELSE") return { is: "if", test, then, otherwise: [] };
        take("ELSE");
        return { is: "if", test, then, otherwise: block() };
      }
      case "REPEAT": {
        take("REPEAT");
        if (peek() === "UNTIL") { take("UNTIL"); return { is: "until", test: condition(), body: block() }; }
        const times = expression();
        take("TIMES");
        return { is: "times", times, body: block() };
      }
      case "FOR": {
        take("FOR"); take("EACH");
        const name = take("name").value;
        take("IN");
        return { is: "each", name, list: take("name").value, body: block() };
      }
      case "PROCEDURE": {
        take("PROCEDURE");
        const name = take("name").value;
        take("(");
        return { is: "procedure", name, parameters: listOf(")", () => take("name").value), body: block() };
      }
      case "RETURN": take("RETURN"); return { is: "return", value: condition() };
    }
    const name = take("name").value;
    if (peek() === "(") { take("("); return { is: "do", call: { is: "call", name, args: listOf(")", expression) } }; }
    if (peek() === "[") {
      take("[");
      const index = expression();
      take("]"); take("←");
      return { is: "setItem", name, index, value: expression() };
    }
    take("←");
    return { is: "set", name, value: expression() };
  }
  const program = [];
  while (at < list.length) program.push(statement());
  return program;
}

/** A value as the app writes it in an answer. */
export const show = (value) => (Array.isArray(value) ? `[${value.map((v) => (typeof v === "string" ? `"${v}"` : show(v))).join(", ")}]` : String(value));

const TURNS = ["up", "right", "down", "left"];
const STEPS = { up: [-1, 0], right: [0, 1], down: [1, 0], left: [0, -1] };
const RELATIVE = { forward: 0, right: 1, backward: 2, left: 3 };

/**
 * Runs code once. `grid` places a robot, `record` notes the values of some names each time a line has run, and
 * `random` picks each random number. `value` is an expression to work out at the end.
 */
function runOnce(code, { grid, record, value, random, steps = 100_000 } = {}) {
  const program = parse(code);
  const procedures = new Map();
  const output = [];
  const rows = [];
  const robot = grid && { row: grid.start[0], col: grid.start[1], facing: grid.facing };
  const watched = record && code.split("\n").findIndex((line) => line.trim() === record.after) + 1;
  if (record && watched === 0) throw new Unclear(`no line reads ${JSON.stringify(record.after)}`);
  const looping = new Set();
  let left = steps;
  const step = () => { if (--left < 0) throw new Endless(); };

  const typed = (v, type) => {
    if (typeof v !== type) throw new Unclear(`${show(v)} is used as a ${type}`);
    return v;
  };
  const open = (row, col) => ![undefined, "#"].includes(grid.rows[row - 1]?.[col - 1]);
  const ahead = (direction) => {
    const turn = RELATIVE[direction];
    if (turn === undefined) throw new Unclear(`${direction} isn't a direction`);
    const [down, across] = STEPS[TURNS[(TURNS.indexOf(robot.facing) + turn) % 4]];
    return [robot.row + down, robot.col + across];
  };
  const turn = (by) => { robot.facing = TURNS[(TURNS.indexOf(robot.facing) + by) % 4]; };
  const position = (list, index, what) => {
    if (!Number.isInteger(typed(index, "number"))) throw new Unclear("a list index isn't a whole number");
    if (index < 1 || index > list.length) throw new ProgramError(`${what} index ${index} is outside the list`);
    return index - 1;
  };

  function scope(parameters) {
    const names = new Map(parameters);
    const given = new Set(parameters.filter(([, v]) => Array.isArray(v)).map(([name]) => name));
    const read = (name) => {
      if (!names.has(name)) throw new Unclear(`${name} has no value here`);
      return names.get(name);
    };
    const listAt = (name, change) => {
      const list = read(name);
      if (!Array.isArray(list)) throw new Unclear(`${name} isn't a list`);
      if (change && given.has(name)) throw new Unclear(`a procedure changes its list parameter ${name}`);
      if (change && looping.has(list)) throw new Unclear(`${name} changes during FOR EACH`);
      return list;
    };
    const set = (name, v) => { names.set(name, Array.isArray(v) ? [...v] : v); given.delete(name); };

    function call({ name, args }) {
      const listName = () => {
        if (args[0]?.is !== "name") throw new Unclear(`${name} needs the name of a list`);
        return args[0].name;
      };
      const need = (count) => { if (args.length !== count) throw new Unclear(`${name} takes ${count} arguments`); };
      if (procedures.has(name)) {
        const { parameters: wanted, body } = procedures.get(name);
        need(wanted.length);
        const inner = scope(args.map((arg, i) => [wanted[i], evaluate(arg)]));
        try {
          inner.run(body);
        } catch (thrown) {
          if (thrown instanceof Returned) return thrown.value;
          throw thrown;
        }
        return undefined;
      }
      switch (name) {
        case "DISPLAY": {
          need(1);
          const v = evaluate(args[0]);
          if (v === undefined || Array.isArray(v)) throw new Unclear("DISPLAY shows something that isn't a single value");
          output.push(String(v));
          return undefined;
        }
        case "RANDOM": {
          need(2);
          const [low, high] = args.map((a) => typed(evaluate(a), "number"));
          if (!Number.isInteger(low) || !Number.isInteger(high) || low > high) throw new Unclear("RANDOM needs two whole numbers in order");
          return low + random(high - low + 1);
        }
        case "concat": need(2); return args.map((a) => typed(evaluate(a), "string")).join("");
        case "substring": {
          need(3);
          const [text, start, length] = args.map(evaluate);
          typed(text, "string");
          if (!Number.isInteger(start) || !Number.isInteger(length) || start < 1 || length < 1 || start + length - 1 > text.length) throw new Unclear("substring goes outside the text");
          return text.slice(start - 1, start - 1 + length);
        }
        case "LENGTH": need(1); return (args[0].is === "name" ? listAt(listName()) : evaluate(args[0])).length;
        case "APPEND": need(2); listAt(listName(), true).push(evaluate(args[1])); return undefined;
        case "INSERT": {
          need(3);
          const list = listAt(listName(), true);
          list.splice(position(list, evaluate(args[1]), "INSERT"), 0, evaluate(args[2]));
          return undefined;
        }
        case "REMOVE": {
          need(2);
          const list = listAt(listName(), true);
          list.splice(position(list, evaluate(args[1]), "REMOVE"), 1);
          return undefined;
        }
      }
      if (robot) {
        switch (name) {
          case "MOVE_FORWARD": {
            need(0);
            const [row, col] = ahead("forward");
            if (!open(row, col)) throw new ProgramError("the robot can't move there");
            Object.assign(robot, { row, col });
            return undefined;
          }
          case "ROTATE_RIGHT": need(0); turn(1); return undefined;
          case "ROTATE_LEFT": need(0); turn(3); return undefined;
          case "CAN_MOVE": need(1); return open(...ahead(args[0].name));
        }
      }
      throw new Unclear(`${name} isn't on the reference sheet or in the code`);
    }

    function evaluate(e) {
      switch (e.is) {
        case "value": return e.value;
        case "name": return read(e.name);
        case "list": return e.items.map(evaluate);
        case "item": {
          const list = listAt(e.name);
          return list[position(list, evaluate(e.index), "the")];
        }
        case "minus": return -typed(evaluate(e.value), "number");
        case "not": return !typed(evaluate(e.value), "boolean");
        case "call": {
          const result = call(e);
          if (result === undefined) throw new Unclear(`${e.name} doesn't return a value`);
          return result;
        }
      }
      const a = evaluate(e.left);
      const b = evaluate(e.right);
      if (e.op === "AND" || e.op === "OR") {
        typed(a, "boolean"); typed(b, "boolean");
        return e.op === "AND" ? a && b : a || b;
      }
      if (e.op === "=" || e.op === "≠") {
        if (typeof a !== typeof b || typeof a === "object") throw new Unclear(`${show(a)} is compared with ${show(b)}`);
        return (a === b) === (e.op === "=");
      }
      typed(a, "number"); typed(b, "number");
      switch (e.op) {
        case ">": return a > b;
        case "<": return a < b;
        case "≥": return a >= b;
        case "≤": return a <= b;
        case "+": return a + b;
        case "-": return a - b;
        case "*": return a * b;
        case "/": if (b === 0) throw new Unclear("division by zero"); return a / b;
        default:
          if (!Number.isInteger(a) || !Number.isInteger(b) || a < 0 || b <= 0) throw new Unclear("MOD needs whole numbers, with nothing negative and no zero on the right");
          return a % b;
      }
    }

    function run(body) {
      for (const s of body) {
        step();
        switch (s.is) {
          case "procedure": break;
          case "set": set(s.name, evaluate(s.value)); break;
          case "setItem": {
            const list = listAt(s.name, true);
            list[position(list, evaluate(s.index), "the")] = evaluate(s.value);
            break;
          }
          case "do": call(s.call); break;
          case "return": throw new Returned(evaluate(s.value));
          case "if": run(typed(evaluate(s.test), "boolean") ? s.then : s.otherwise); break;
          case "until": while (!typed(evaluate(s.test), "boolean")) { step(); run(s.body); } break;
          case "times": {
            const times = evaluate(s.times);
            if (!Number.isInteger(times) || times < 0) throw new Unclear("REPEAT needs a whole number of times");
            for (let i = 0; i < times; i++) { step(); run(s.body); }
            break;
          }
          case "each": {
            const list = listAt(s.list);
            const nested = looping.has(list);
            looping.add(list);
            try {
              for (const v of list) { step(); names.set(s.name, v); run(s.body); }
            } finally {
              if (!nested) looping.delete(list);
            }
            break;
          }
        }
        if (s.line === watched) rows.push(record.columns.map((column) => show(evaluate(parse(`x ← ${column}`)[0].value))));
      }
    }
    return { run, evaluate };
  }

  (function collect(body) { for (const s of body) if (s.is === "procedure") procedures.set(s.name, s); })(program);
  const outside = scope([]);
  const result = (end, detail) => ({
    end, detail, output: output.join(" "), rows, ...(robot && { robot, atGoal: grid.rows[robot.row - 1][robot.col - 1] === "G" }),
  });
  try {
    outside.run(program);
    return { ...result("done"), ...(value !== undefined && { value: show(outside.evaluate(parse(`x ← ${value}`)[0].value)) }) };
  } catch (thrown) {
    if (thrown instanceof ProgramError) return result("error", thrown.message);
    if (thrown instanceof Endless) return result("endless");
    if (thrown instanceof Returned) throw new Unclear("RETURN outside a procedure");
    throw thrown;
  }
}

const noRandom = () => { throw new Unclear("the result is random, so it needs a question about what is possible"); };
export const run = (code, options = {}) => runOnce(code, { random: noRandom, ...options });

/** Runs code once for every way that its random numbers can come out. `chance` is how likely that way is. */
export function runAll(code, options = {}, most = 20_000) {
  const results = [];
  const picks = [];
  do {
    let at = 0;
    const random = (count) => {
      if (at === picks.length) picks.push({ now: 0, count });
      return picks[at++].now;
    };
    const result = runOnce(code, { ...options, random });
    results.push({ ...result, chance: picks.reduce((chance, { count }) => chance / count, 1) });
    if (results.length > most) throw new Unclear("there are too many random results to try");
    while (picks.length > 0 && picks.at(-1).now === picks.at(-1).count - 1) picks.pop();
    if (picks.length > 0) picks.at(-1).now++;
  } while (picks.length > 0);
  return results;
}

/** What a run shows, in the words that answers use. */
export const seen = ({ end, output, value, atGoal }) =>
  end === "error" ? "error" : end === "endless" ? "never ends" : value !== undefined ? value : atGoal !== undefined ? (atGoal ? "goal" : "not the goal") : output;
