// The Analytics tab of Stats: the same results in several charts, each also as a table, and an assessment by the AI.
import { type ReactNode, useEffect, useRef, useState } from "react";
import {
  assessRequest, type Assessment, byBigIdea, byKind, byTopic, canImprove, commonMistakes, type Counted, counted, ENOUGH, ENOUGH_TO_ASSESS, overTime, PACE, percent, STEP, type Tally, times, type TopicResult,
} from "./analytics";
import { InBlocks, Prose } from "./Code";
import { BIG_IDEAS, findItem, TOPICS, WEIGHTS } from "./content";
import { aiIsOn, askForAssessment, ownerSeesResults, peopleSharing, resultsOf, writtenAiIsOn } from "./feedback";
import { emptyProgress, type Progress } from "./progress";

type Update = (change: (progress: Progress) => Progress) => void;

const VIEWS = {
  time: "Progress over time", topics: "Topic map", ideas: "Big ideas", kinds: "First tries and reviews", mistakes: "Common mistakes", pace: "Time per question",
} as const;
type View = keyof typeof VIEWS;
const PERIODS = { all: "All time", 30: "Last 30 days", 7: "Last 7 days" } as const;

const day = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" });
const moment = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
const inMinutes = (seconds: number) => (seconds < 60 ? `${seconds} s` : `${Math.floor(seconds / 60)} min${seconds % 60 ? ` ${seconds % 60} s` : ""}`);
const answersIn = (count: number) => `${count} ${count === 1 ? "answer" : "answers"}`;
const outOf = ({ right, total }: Tally) => `${right} of ${total}`;
const enough = ({ total }: Tally) => total >= ENOUGH;
/** A percentage, or why there is none. */
const share = (t: Tally) => (enough(t) ? `${percent(t)}%` : "Not enough answers yet");

export function Analytics({ progress, update }: { progress: Progress; update: Update }) {
  const [view, setView] = useState<View>("time");
  const [period, setPeriod] = useState<keyof typeof PERIODS>("all");
  const [asTable, setAsTable] = useState(false);
  const [people, setPeople] = useState<string[]>([]);
  const [person, setPerson] = useState("");
  const [theirs, setTheirs] = useState<Progress>();
  const [problem, setProblem] = useState("");
  const isOwner = progress.sync?.person === "owner";
  useEffect(() => {
    // Without a connection, the owner simply sees their own results.
    if (isOwner) peopleSharing().then(setPeople, () => {});
  }, [isOwner]);
  useEffect(() => {
    setTheirs(undefined);
    setProblem("");
    if (!person) return;
    let wanted = true;
    resultsOf(person).then((attempts) => { if (wanted) setTheirs({ ...emptyProgress(), attempts }); }, (error: Error) => { if (wanted) setProblem(error.message); });
    return () => { wanted = false; };
  }, [person]);

  const practice = person ? undefined : (topic: string) => {
    update(({ section: _section, ...p }) => ({ ...p, topic }));
    location.hash = "/practice";
  };
  const shown = person ? theirs : progress;
  const all = shown ? counted(shown) : [];
  const from = period === "all" ? "" : new Date(Date.now() - Number(period) * 86_400_000).toISOString();
  const answers = all.filter((a) => a.attempt.submittedAt >= from);
  const Chart = CHARTS[view];
  return (
    <>
      {!person && ownerSeesResults() && <p className="note">The person who runs this app can see your results: which questions you answered, the options you chose, how they went and how long they took. They can't see anything you write.</p>}
      {!person && aiIsOn() && <Assess progress={progress} update={update} answers={all} practice={practice} />}
      <div className="filters">
        {people.length > 0 && (
          <label>Whose results<select value={person} onChange={(e) => setPerson(e.target.value)}>
            <option value="">Mine</option>
            {people.map((id) => <option key={id}>{id}</option>)}
          </select></label>
        )}
        <label>Show<select value={view} onChange={(e) => setView(e.target.value as View)}>{Object.entries(VIEWS).map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>
        <label>Period<select value={period} onChange={(e) => setPeriod(e.target.value as typeof period)}>{(["all", "30", "7"] as const).map((id) => <option key={id} value={id}>{PERIODS[id]}</option>)}</select></label>
      </div>
      <section className="analysis">
        <div className="analysis-head">
          <h2>{VIEWS[view]}</h2>
          {view !== "mistakes" && answers.length > 0 && (
            <div className="levels" role="group" aria-label="Show as">
              <button type="button" aria-pressed={!asTable} onClick={() => setAsTable(false)}>Chart</button>
              <button type="button" aria-pressed={asTable} onClick={() => setAsTable(true)}>Table</button>
            </div>
          )}
        </div>
        {problem ? <p role="alert">{problem}</p>
          : !shown ? <p role="status">Loading the results…</p>
          : answers.length === 0 ? <p>{all.length > 0 ? "No answers in this period." : "Results appear here after the first answer."}</p>
          : <Chart answers={answers} asTable={asTable} practice={practice} />}
      </section>
      {person ? <p className="state">You can look at these results but not change them. All of {person}'s answers count here, apart from those given while rating questions.</p> : <Start progress={progress} update={update} />}
    </>
  );
}

interface ChartProps { answers: Counted[]; asTable: boolean; /** Left out when looking at someone else's results. */ practice?: (topic: string) => void }

const Table = ({ head, rows }: { head: string[]; rows: ReactNode[][] }) => (
  <div className="numbers"><table>
    <thead><tr>{head.map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead>
    <tbody>{rows.map((row, i) => <tr key={i}>{row.map((cell, j) => (j === 0 ? <th key={j} scope="row">{cell}</th> : <td key={j}>{cell}</td>))}</tr>)}</tbody>
  </table></div>
);

interface Row { name: string; note: string; /** How long the bar is, from 0 to 1. Without it, there is only a label. */ value?: number; label: string }
/** Horizontal bars with their numbers written out. `line` marks a value to compare with. */
const Bars = ({ rows, line }: { rows: Row[]; line?: number }) => (
  <ul className="measure">{rows.map((row) => (
    <li key={row.name}>
      <span><strong>{row.name}</strong> <small>{row.note}</small></span>
      <span className={row.value === undefined ? "none" : "value"}>{row.label}</span>
      <div aria-hidden="true">
        {row.value !== undefined && <i style={{ width: `${row.value * 100}%` }} />}
        {line !== undefined && <b style={{ left: `${line * 100}%` }} />}
      </div>
    </li>
  ))}</ul>
);

function OverTime({ answers, asTable }: ChartProps) {
  const steps = overTime(answers);
  if (steps.length < 2) return <p>This chart starts after {STEP * 1.5} answers, because fewer would only show luck.</p>;
  const numbered = steps.map((s, i) => ({ ...s, name: `${i * STEP + 1}–${i * STEP + s.total}`, dates: day.format(new Date(s.from)) === day.format(new Date(s.to)) ? day.format(new Date(s.to)) : `${day.format(new Date(s.from))} to ${day.format(new Date(s.to))}` }));
  return (
    <>
      <p className="state">The share of correct answers in each group of {STEP}, oldest first. Small ups and downs are normal.</p>
      {asTable ? <Table head={["Answers", "Date", "Correct", "Share"]} rows={numbered.map((s) => [s.name, s.dates, outOf(s), `${percent(s)}%`])} /> : <Line points={numbered.map((s) => ({ value: percent(s), name: `Answers ${s.name}`, note: `${outOf(s)}, ${s.dates}`, tick: day.format(new Date(s.to)) }))} />}
    </>
  );
}

interface Point { value: number; name: string; note: string; tick: string }
const HEIGHT = 240, LEFT = 50, RIGHT = 20, TOP = 22, BOTTOM = 30;
/** One line from 0 to 100%. Pointing anywhere, or the arrow keys, picks the nearest point. */
function Line({ points }: { points: Point[] }) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(600);
  const [at, setAt] = useState<number>();
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(entry!.contentRect.width));
    observer.observe(box.current!);
    return () => observer.disconnect();
  }, []);
  const x = (i: number) => LEFT + (i / (points.length - 1)) * (width - LEFT - RIGHT);
  const y = (value: number) => TOP + (1 - value / 100) * (HEIGHT - TOP - BOTTOM);
  const nearest = (clientX: number) => {
    const inside = clientX - box.current!.getBoundingClientRect().left;
    setAt(Math.max(0, Math.min(points.length - 1, Math.round(((inside - LEFT) / (width - LEFT - RIGHT)) * (points.length - 1)))));
  };
  const last = points.length - 1;
  const picked = at !== undefined ? points[Math.min(at, last)] : undefined;
  const place = Math.min(at ?? 0, last);
  return (
    <div ref={box} className="line-chart" role="slider" tabIndex={0} aria-label="Share of correct answers over time" aria-valuemin={1} aria-valuemax={points.length} aria-valuenow={(at === undefined ? last : place) + 1}
      aria-valuetext={`${(picked ?? points[last]!).name}: ${(picked ?? points[last]!).value}%, ${(picked ?? points[last]!).note}`}
      onPointerMove={(e) => nearest(e.clientX)} onPointerDown={(e) => nearest(e.clientX)} onPointerLeave={(e) => { if (e.pointerType === "mouse") setAt(undefined); }}
      onFocus={() => setAt((i) => i ?? last)} onBlur={() => setAt(undefined)}
      onKeyDown={(e) => {
        const step = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[e.key];
        if (!step) return;
        e.preventDefault();
        setAt(Math.max(0, Math.min(last, (at ?? last) + step)));
      }}>
      <svg width={width} height={HEIGHT} aria-hidden="true">
        {[0, 25, 50, 75, 100].map((value) => (
          <g key={value}>
            <line className="grid" x1={LEFT} x2={width - RIGHT} y1={y(value)} y2={y(value)} />
            <text x={LEFT - 8} y={y(value)} dy=".35em" textAnchor="end">{value}%</text>
          </g>
        ))}
        <text x={LEFT} y={HEIGHT - 8}>{points[0]!.tick}</text>
        {points[last]!.tick !== points[0]!.tick && <text x={width - RIGHT} y={HEIGHT - 8} textAnchor="end">{points[last]!.tick}</text>}
        {picked && <line className="cross" x1={x(place)} x2={x(place)} y1={TOP} y2={HEIGHT - BOTTOM} />}
        <polyline points={points.map((p, i) => `${x(i)},${y(p.value)}`).join(" ")} />
        {points.map((p, i) => <circle key={i} cx={x(i)} cy={y(p.value)} r={picked && i === place ? 7 : 5} />)}
        {!picked && <text className="end" x={Math.min(x(last), width - 24)} y={y(points[last]!.value) + (points[last]!.value > 90 || (points[last]!.value > 15 && points[last - 1]!.value > points[last]!.value) ? 24 : -12)} textAnchor="middle">{points[last]!.value}%</text>}
      </svg>
      {picked && <p className="tooltip" style={{ left: Math.max(0, Math.min(width - 204, x(place) - 102)), top: y(picked.value) > HEIGHT / 2 ? TOP : HEIGHT - BOTTOM - 84 }}><strong>{picked.value}%</strong><span>{picked.name}</span><span>{picked.note}</span></p>}
    </div>
  );
}

const LEVELS = [[85, "85% or more"], [70, "70 to 84%"], [50, "50 to 69%"], [0, "Below 50%"]] as const;
const levelOf = (t: Tally) => (enough(t) ? 4 - LEVELS.findIndex(([from]) => percent(t) >= from) : 0);

function TopicMap({ answers, asTable, practice }: ChartProps) {
  const topics = byTopic(answers);
  const [open, setOpen] = useState<string>();
  const chosen = topics.find((t) => t.number === open);
  return (
    <>
      <p className="state">The latest answer to each question counts, with follow-ups. A topic gets a color after {ENOUGH} questions.</p>
      {asTable ? <Table head={["Topic", "Correct", "Share"]} rows={topics.map((t) => [`${t.number} ${t.name}`, outOf(t), share(t)])} /> : (
        <>
          <ul className="legend">
            {LEVELS.toReversed().map(([, name], i) => <li key={name}><i className={`level-${i + 1}`} />{name}</li>)}
            <li><i className="level-0" />Not enough answers yet</li>
          </ul>
          {Object.entries(BIG_IDEAS).map(([id, name]) => {
            const own = topics.filter((t) => t.bigIdea === id);
            return (
              <div key={id} className="tiles">
                <h3>{id}. {name}</h3>
                <ul>{own.map((t) => (
                  <li key={t.number}><button type="button" className={`tile level-${levelOf(t)}`} aria-pressed={open === t.number} aria-label={`${t.number} ${t.name}, ${share(t)}, ${outOf(t)} correct`} onClick={() => setOpen(open === t.number ? undefined : t.number)}>
                    <span>{t.number}</span><strong>{enough(t) ? `${percent(t)}%` : t.total > 0 ? outOf(t) : "–"}</strong>
                  </button></li>
                ))}</ul>
                {chosen?.bigIdea === id && <TopicDetail topic={chosen} practice={practice} />}
              </div>
            );
          })}
        </>
      )}
    </>
  );
}

const TopicDetail = ({ topic, practice }: { topic: TopicResult; practice?: (topic: string) => void }) => (
  <div className="note" role="status">
    <p><strong>{topic.number} {topic.name}</strong></p>
    <p>{TOPICS[topic.number]!.about}</p>
    <p>{topic.total === 0 ? "No answers yet." : `${outOf(topic)} correct${enough(topic) ? `, ${percent(topic)}%` : ". That's not enough to say how well it's going"}.`} The app has {topic.questions} {topic.questions === 1 ? "question" : "questions"} about it, with follow-ups.</p>
    {practice && <button type="button" onClick={() => practice(topic.number)}>Practice this topic</button>}
  </div>
);

function Ideas({ answers, asTable }: ChartProps) {
  const ideas = byBigIdea(answers).map((t) => ({ ...t, name: `${t.bigIdea}. ${BIG_IDEAS[t.bigIdea]}`, weight: WEIGHTS[t.bigIdea]! }));
  return (
    <>
      <p className="state">The latest answer to each question counts. A question about two big ideas counts for both.</p>
      {asTable ? <Table head={["Big idea", "Share of the exam", "Correct", "Share"]} rows={ideas.map((t) => [t.name, t.weight, outOf(t), share(t)])} />
        : <Bars rows={ideas.map((t) => ({ name: t.name, note: `${t.weight} of the exam, ${outOf(t)} correct`, label: share(t), ...(enough(t) && { value: percent(t) / 100 }) }))} />}
    </>
  );
}

function Kinds({ answers, asTable }: ChartProps) {
  const kinds = byKind(answers);
  return (
    <>
      <p className="state">First tries show what you can already do. Follow-ups and reviews show what stays with you.</p>
      {asTable ? <Table head={["Kind of answer", "Correct", "Share"]} rows={kinds.map((t) => [t.name, outOf(t), share(t)])} />
        : <Bars rows={kinds.map((t) => ({ name: t.name, note: `${outOf(t)} correct`, label: share(t), ...(enough(t) && { value: percent(t) / 100 }) }))} />}
    </>
  );
}

function Pace({ answers, asTable }: ChartProps) {
  const rows = times(answers);
  if (rows.length === 0) return <p>Times appear after {ENOUGH} timed answers. The app has timed every question since January 1, 2027, and only Endurance before that.</p>;
  const longest = Math.max(PACE, ...rows.map((r) => r.seconds)) * 1.05;
  return (
    <>
      <p className="state">The middle time: half of the answers were faster and half were slower. Answers that took over 15 minutes are left out.</p>
      {asTable ? <Table head={["Questions", "Answers", "Middle time"]} rows={[...rows.map((r) => [r.name, r.total, inMinutes(r.seconds)]), ["Exam pace", "", inMinutes(PACE)]]} /> : (
        <>
          <p className="legend"><span><i className="pace" />Exam pace, {inMinutes(PACE)}</span></p>
          <Bars rows={rows.map((r) => ({ name: r.name, note: answersIn(r.total), label: inMinutes(r.seconds), value: r.seconds / longest }))} line={PACE / longest} />
        </>
      )}
    </>
  );
}

const FIRST = 10;
function Mistakes({ answers, practice }: ChartProps) {
  const [more, setMore] = useState(false);
  const mistakes = commonMistakes(answers);
  if (mistakes.length === 0) return <p>No mistakes in these answers.</p>;
  return (
    <>
      <p className="state">What was behind the wrong answers. Open ones come first, then the ones missed most often.</p>
      <ul className="mistakes">{(more ? mistakes : mistakes.slice(0, FIRST)).map((m) => (
        <li key={m.snippet}>
          <h3>{m.title}</h3>
          <p className="state">{m.solved ? "✓ Later answered correctly" : "Still open"}. Missed {m.missed === 1 ? "once" : m.missed === 2 ? "twice" : `${m.missed} times`}, last on {day.format(new Date(m.lastAt))}.</p>
          {m.chosen.slice(0, 2).map((c) => <p key={c.why}><InBlocks value={findItem(c.item, c.part)?.blocks === true}><Prose>{c.why}</Prose></InBlocks></p>)}
          <p className="row">{m.topics.map((t) => (practice ? <button key={t} type="button" className="quiet" onClick={() => practice(t)}>Practice {TOPICS[t]!.name}</button> : <span key={t} className="state">{TOPICS[t]!.name}</span>))}</p>
        </li>
      ))}</ul>
      {!more && mistakes.length > FIRST && <button type="button" onClick={() => setMore(true)}>Show {mistakes.length - FIRST} more</button>}
    </>
  );
}

const CHARTS: Record<View, (props: ChartProps) => ReactNode> = { time: OverTime, topics: TopicMap, ideas: Ideas, kinds: Kinds, mistakes: Mistakes, pace: Pace };

/** Lets the learner leave earlier answers out of the stats. Nothing is deleted. */
function Start({ progress, update }: { progress: Progress; update: Update }) {
  const since = progress.start?.since;
  const set = (from?: string) => update((p) => ({ ...p, start: { ...(from && { since: from }), at: new Date().toISOString() } }));
  return (
    <section className="start">
      <h2>Which answers count</h2>
      <p>{since ? `Answers since ${moment.format(new Date(since))} count in your stats. Earlier ones are kept, but left out.` : "All your answers count, apart from those you give from “Questions to rate”. If you tried things out before you started for real, you can leave those answers out."}</p>
      {since ? <button type="button" onClick={() => set()}>Count all my answers again</button>
        : <button type="button" disabled={progress.attempts.length === 0} onClick={() => set(new Date().toISOString())}>Start fresh from now</button>}
    </section>
  );
}

/** Keeps a request going when the learner leaves the page, so that a paid reply isn't lost or asked for twice. */
let asking = false;

function Assess({ progress, update, answers, practice }: { progress: Progress; update: Update; answers: Counted[]; practice?: (topic: string) => void }) {
  const [working, setWorking] = useState(asking);
  const [problem, setProblem] = useState("");
  const saved = progress.assessments ?? [];
  const last = saved.at(-1);
  // Only a new assessment is open, so that an old one doesn't push the charts down.
  const [opened] = useState(() => new Date().toISOString());
  const topics = byTopic(answers);
  const why = answers.length < ENOUGH_TO_ASSESS ? `An assessment needs at least ${ENOUGH_TO_ASSESS} answers. You have ${answers.length}.`
    : !topics.some(canImprove) ? `An assessment needs a topic with at least ${ENOUGH} answered questions and something to improve.`
    : last && answers.at(-1)!.attempt.submittedAt < last.at && !(progress.start && progress.start.at > last.at) ? "You have no new answers since the last assessment." : "";
  const ask = async () => {
    asking = true;
    setWorking(true);
    setProblem("");
    try {
      const reply = await askForAssessment(assessRequest(answers, writtenAiIsOn()));
      const assessment: Assessment = {
        id: crypto.randomUUID(), at: new Date().toISOString(), reply, answers: answers.length,
        topics: Object.fromEntries(topics.filter((t) => t.total > 0).map(({ number, right, total }) => [number, { right, total }])),
      };
      update((p) => ({ ...p, assessments: [...p.assessments ?? [], assessment] }));
    } catch (error) {
      setProblem((error as Error).message);
    } finally {
      asking = false;
      setWorking(false);
    }
  };
  // The learner may come back while the reply is still on its way.
  useEffect(() => { setWorking(asking); }, [last?.id]);
  return (
    <section className="assess">
      <h2>AI assessment</h2>
      <p>The AI looks at all your counted results and suggests up to three things to work on. It gets your results, the topics and the wrong options you chose. It doesn't get your name or anything you wrote.</p>
      <button type="button" className="primary" disabled={working || why !== ""} onClick={ask}>{working ? "Looking at your results…" : last ? "Get a new assessment" : "Get an assessment"}</button>
      {why && !working && <p className="state">{why}</p>}
      {problem && <p className="tip" role="alert">{problem}</p>}
      <div aria-live="polite">{saved.toReversed().map((a) => (
        <details key={a.id} open={a.at > opened}>
          <summary>{moment.format(new Date(a.at))}, based on {answersIn(a.answers)}</summary>
          <p><Prose>{a.reply.summary}</Prose></p>
          {a.reply.strength && <p><strong>Going well:</strong> <Prose>{a.reply.strength}</Prose></p>}
          {a.reply.priorities.length > 0 && <ol className="priorities">{a.reply.priorities.map((p) => {
            const then = a.topics[p.topic];
            const now = topics.find((t) => t.number === p.topic)!;
            return (
              <li key={p.topic}>
                <h3>{TOPICS[p.topic]!.name}</h3>
                {then && <p className="state">{outOf(then)} correct{now.total > 0 && outOf(now) !== outOf(then) && `, now ${outOf(now)}`}</p>}
                <p><Prose>{p.finding}</Prose></p>
                <p><strong>What to do:</strong> <Prose>{p.action}</Prose></p>
                {practice && <button type="button" onClick={() => practice(p.topic)}>Practice this topic</button>}
              </li>
            );
          })}</ol>}
        </details>
      ))}</div>
    </section>
  );
}
