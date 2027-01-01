import { type ReactNode, type RefObject, useCallback, useEffect, useRef, useState } from "react";
import { Analytics } from "./AnalyticsView";
import { AnswerForm, isOneLine } from "./AnswerForm";
import { chatText, describeAnswer, flagsText } from "./chat";
import { HomeTitle } from "./HomeTitle";
import { Icon, IconButton, type IconName, IconNames, Titled } from "./Icon";
import { clearHandled, removeFlags } from "./flags";
import { CodePanel, InBlocks, Prose } from "./Code";
import { assessed, BIG_IDEAS, findItem, findSnippet, followUpOf, type Item, ITEMS, type PartName, type Question, type SectionId, SECTIONS, TOPICS, TYPES } from "./content";
import {
  type AiReply, aiIsOn, aiIsOnFor, askAboutCode, askAboutThinking, askForFeedback, MAX_ANSWER, MAX_EARLIER, ownerSeesResults, readPasscode, savePasscode, SERVER, writtenAiIsOn,
} from "./feedback";
import { type AiState, AskBox, Badge, Feedback, Thinking } from "./FeedbackView";
import { type Answer, emptyAnswer, isIncomplete, type Verdict } from "./marking";
import {
  answeredSoFar, type Attempt, breakdown, buildSession, draftKey, EXAM_SECONDS, examSeconds, isFollowUp, isOpen, isRated, itemOf, latest, mistakes, type Mode, MODES, newLeft, openSession, overall, type Progress, results,
  REVIEW_AFTER_DAYS, reviewIds, type Review as DueReview, reviews, type Session, sessionPlaces, type SessionPlace, sessionResult, submit, toRate, unfinished, wouldBeReview,
} from "./progress";
import { feedbackPad, forgetFeedbackNotes, hasInk, moveNotes, questionPad, readNotes } from "./scratch";
import { type Choice, isBackReworded, opinionOf, setOpinion } from "./opinions";
import { ScratchPad } from "./ScratchPad";
import { load, save } from "./storage";
import { SyncIcon, SyncLine, SyncMark } from "./SyncStatus";
import { SyncContext, useSync, useSyncStatus } from "./useSync";

type Update = (change: (progress: Progress) => Progress) => void;
interface ScreenProps { progress: Progress; update: Update }

const go = (path: string) => { location.hash = path; };
const swapTo = (path: string) => location.replace(`#${path}`);
const doPath = (item: Item) => `/do/${item.id}/${item.part}`;
const reviewPath = (item: Item) => `${doPath(item)}/review`;
const day = new Intl.DateTimeFormat(undefined, { weekday: "short", month: "short", day: "numeric" });

function useRoute(): string[] {
  const [hash, setHash] = useState(location.hash);
  useEffect(() => {
    const changed = () => { setHash(location.hash); scrollTo(0, 0); };
    addEventListener("hashchange", changed);
    return () => removeEventListener("hashchange", changed);
  }, []);
  return hash.replace(/^#\/?/, "").split("/").map(decodeURIComponent);
}

/** The current time, refreshed when the app comes back into view, so follow-ups appear on the right day. */
function useNow(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const refresh = () => { if (!document.hidden) setNow(new Date()); };
    document.addEventListener("visibilitychange", refresh);
    return () => document.removeEventListener("visibilitychange", refresh);
  }, []);
  return now;
}

export function App() {
  const [loaded] = useState(load);
  const [progress, setProgress] = useState(() => clearHandled(loaded.progress));
  const [notSaved, setNotSaved] = useState(loaded.problem === "blocked");
  const current = useRef(progress);
  const update: Update = useCallback((change) => {
    current.current = clearHandled(change(current.current));
    setProgress(current.current);
    setNotSaved(!save(current.current));
  }, []);
  useEffect(() => {
    // Another tab saved something, so continue from that instead of overwriting it.
    const changed = () => { current.current = clearHandled(load().progress); setProgress(current.current); };
    addEventListener("storage", changed);
    return () => removeEventListener("storage", changed);
  }, []);

  const sync = useSync(progress, current, update);

  const [screen = "", id = "", extra = "", mode = ""] = useRoute();
  // Scratch pad notes last until the learner leaves the feedback screen.
  useEffect(() => forgetFeedbackNotes(screen === "review" ? feedbackPad(id) : undefined), [screen, id]);
  const props = { progress, update };
  let content: ReactNode = <Home {...props} />;
  const item = screen === "do" ? findItem(id, extra as PartName) : undefined;
  const attempt = progress.attempts.find((a) => a.id === id);
  const answered = attempt && itemOf(attempt);
  if (item) content = <Practice key={id + extra} {...props} item={item} asReview={mode === "review"} rating={mode === "rate"} />;
  else if (screen === "review" && attempt && answered) content = <Review key={id} {...props} attempt={attempt} item={answered} from={extra} />;
  else if (screen === "session") content = <SessionSummary {...props} id={id} />;
  else if (screen === "practice") content = <PracticeStart {...props} />;
  else if (screen === "follow-ups") content = <FollowUps {...props} finished={id === "done"} />;
  else if (screen === "stats") content = <Stats {...props} tab={id === "analytics" ? "analytics" : "overview"} />;
  else if (screen === "past") content = <Past {...props} />;
  else if (screen === "rate") content = <ToRate {...props} open={id} />;
  else if (screen === "flags") content = <Flags {...props} />;
  else if (screen === "ai" && SERVER) content = <ServerSettings />;

  return (
    <SyncContext value={sync}>
      {notSaved && <p className="banner" role="alert">This browser isn't letting the app save. Your answers will be lost when you close it.</p>}
      {loaded.problem === "unreadable" && <p className="banner" role="alert">Your saved progress couldn't be read, so the app started fresh. A copy of the old data is still stored on this device.</p>}
      {content}
      <IconNames />
    </SyncContext>
  );
}

/** The metal sheet behind a page. */
const Plate = () => <div className="plate" aria-hidden="true" />;

/** The page one level up. Pages directly under Home have none, because their back button would only repeat Home. */
type Up = [name: string, path: string];
const PRACTICE: Up = ["Practice", "/practice"];
const FOLLOW_UPS: Up = ["Follow-ups", "/follow-ups"];
const STATS: Up = ["Stats", "/stats"];

const rateList = (item: Item): Up => ["Questions to rate", `/rate/${item.section}`];

/** The list that an answer was opened from, as its link says: "past", "rate", or a session. */
const listOf = (from: string, item: Item): Up | undefined => (from === "past" ? ["Past answers", "/past"] : from === "rate" ? rateList(item) : from.startsWith("session-") ? ["results", `/session/${from.slice("session-".length)}`] : undefined);

/** One metal key. It has two halves on pages with another page between them and Home. */
const Ways = ({ up }: { up?: Up }) => (
  <div className="ways">
    {up && <a className="icon-button" href={`#${up[1]}`} aria-label={`Back to ${up[0]}`} data-name={`Back to ${up[0]}`}><Icon name="back" /></a>}
    <a className="icon-button" href="#/" aria-label="Home" data-name="Home"><Icon name="home" /></a>
  </div>
);

function Page({ title, eyebrow, up, children }: { title: string; eyebrow?: string; up?: Up; children: ReactNode }) {
  useEffect(() => { document.title = `${title} · CSP Gym`; }, [title]);
  return (
    <main className="page">
      <Plate />
      <header>
        <Ways up={up} />
        <div>{eyebrow && <p className="eyebrow">{eyebrow}</p>}<h1>{title}</h1></div>
        <SyncIcon />
      </header>
      <div className="body">{children}</div>
    </main>
  );
}

/** A question or its feedback. It is wider than the other pages, with icons in place of most words. */
function QuestionPage({ title, eyebrow, place, tag, up, flags, children }: { title: string; eyebrow: string; place?: ReactNode; /** Says that something like it came up before. */ tag?: string; up: Up; flags?: { update: Update; item: Item }; children: ReactNode }) {
  useEffect(() => { document.title = `${title} · CSP Gym`; }, [title]);
  const [flagging, setFlagging] = useState<"no" | "open" | "saved">("no");
  return (
    <main className="page wide">
      <Plate />
      <header>
        <Ways up={up} />
        <div>{(place || tag) && <p className="place">{place && <span className="eyebrow">{place}</span>}{tag && <span className="tag">{tag}</span>}</p>}<p className="eyebrow unseen">{eyebrow}</p><h1>{title}</h1></div>
        <SyncIcon />
        {flags && <IconButton icon="flag" label="Flag a problem" aria-pressed={flagging === "open"} onClick={() => setFlagging(flagging === "open" ? "no" : "open")} />}
      </header>
      {flags && flagging === "open" && <FlagForm {...flags} onDone={(saved) => setFlagging(saved ? "saved" : "no")} />}
      {flagging === "saved" && <p className="tip" role="status">Saved to Flagged problems.</p>}
      {children}
    </main>
  );
}

const onAppleTouch = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.userAgent.includes("Macintosh") && navigator.maxTouchPoints > 1);
const onHomeScreen = () => matchMedia("(display-mode: standalone)").matches;

const pathTo = ({ item, review }: SessionPlace) => (review ? reviewPath(item) : doPath(item));

/** Where a question comes in the open session, such as "Sprint, 2 of 5". */
function placeOf(progress: Progress, item: Item): string | undefined {
  const { session } = progress;
  const index = session?.items.findIndex(({ key }) => key === draftKey(item)) ?? -1;
  return session && index !== -1 ? `${MODES[session.mode].name}, ${index + 1} of ${session.items.length}` : undefined;
}

function Home({ progress }: ScreenProps) {
  const now = useNow();
  useEffect(() => { document.title = "CSP Gym"; }, []);
  const open = openSession(progress);
  const missed = mistakes(progress);
  const due = missed.filter((m) => m.dueOn <= now).length;
  const review = reviews(progress, now);
  const nextOn = [missed[0]?.dueOn, review.nextOn].filter((d) => d !== undefined).sort((a, b) => a.getTime() - b.getTime())[0];
  const answered = results(progress);
  return (
    <main className="home">
      <div className="middle">
        <div className="panel">
          <div className="metal">
            <HomeTitle />
            <nav aria-label="Main">
              <a href="#/follow-ups">
                <strong>Follow-ups</strong>
                {due > 0 ? <span>{due} ready</span>
                  : review.ready.length > 0 ? <span>{review.ready.length} to review</span>
                  : <span>{nextOn ? `Next one ${day.format(nextOn)}` : "None yet"}</span>}
              </a>
              <a href="#/practice" className="main-choice">
                <strong>Practice</strong>
                <span>{unfinished(progress) ? "1 answer to rate" : open ? placeOf(progress, open.next.item) : "Three ways to train"}</span>
              </a>
              <a href="#/stats">
                <strong>Stats</strong>
                <span>{answered.total > 0 ? `${answered.right} of ${answered.total} correct` : "No answers yet"}</span>
              </a>
            </nav>
          </div>
        </div>
        {import.meta.env.MODE !== "preview" && onAppleTouch() && !onHomeScreen() && (
          <p className="tip"><strong>Add this to your Home Screen before you start.</strong> Tap Share, then Add to Home Screen. Safari can delete progress after a week without a visit, and the Home Screen app keeps its own progress unless both are syncing.</p>
        )}
      </div>
      <SyncMark />
    </main>
  );
}

function PracticeStart({ progress, update }: ScreenProps) {
  const now = useNow();
  const unrated = unfinished(progress);
  const open = openSession(progress);
  const { section, topic } = progress;
  const { done, total } = answeredSoFar(progress, section, topic);
  const [replacing, setReplacing] = useState<Mode>();
  const start = (mode: Mode) => {
    // An endurance session keeps its feedback for the end, so the learner gets the chance to see it first.
    if (open?.session.mode === "endurance" && open.places.some((p) => p.attempt) && replacing !== mode) return setReplacing(mode);
    const session = buildSession(progress, mode, new Date(), crypto.randomUUID(), section, topic);
    update((p) => ({ ...p, session }));
    go(pathTo(sessionPlaces(progress, session)[0]!));
  };
  const end = ({ id, mode }: Session) => {
    const answered = progress.attempts.some((a) => a.session?.id === id);
    update(({ session: _ended, ...p }) => p);
    if (mode === "endurance" && answered) go(`/session/${id}`);
  };
  return (
    <Page title="Practice">
      {unrated && (
        <section className="card due">
          <h2>Finish rating your last answer</h2>
          <p>{itemOf(unrated)!.title}</p>
          <button type="button" className="primary" onClick={() => go(`/review/${unrated.id}`)}>Continue</button>
        </section>
      )}
      {/* Only one session can be open, so starting another one ends it. The choice of mode is always there all the same. */}
      {open && (
        <section className="card open-session">
          <h2>{placeOf(progress, open.next.item)}</h2>
          <div className="actions">
            <button type="button" className="primary" onClick={() => go(pathTo(open.next))}>Continue</button>
            <button type="button" className="quiet" onClick={() => end(open.session)}>End this {MODES[open.session.mode].name.toLowerCase()} session</button>
          </div>
          <details>
            <summary>Questions in this session</summary>
            <SessionList places={open.places} next={open.next} hidden={open.session.mode === "endurance"} long={hasTitles(open.places, open.session.mode)} />
          </details>
          <p className="state">{open.session.mode === "endurance" ? "If you end it, you get the feedback on what you have answered so far." : "If you end it or start another one, the answers you have given are kept."}</p>
        </section>
      )}
      <section className="card">
        <h2><label htmlFor="section">Section or topic</label></h2>
        <select id="section" value={topic ?? section ?? ""} onChange={(e) => {
          const { value } = e.target;
          update(({ section: _section, topic: _topic, ...p }) => ({ ...p, ...(value in TOPICS ? { topic: value } : value && { section: value as SectionId }) }));
        }}>
          <option value="">All sections, mixed</option>
          <optgroup label="Sections">{Object.entries(SECTIONS).map(([id, name]) => <option key={id} value={id}>{name}</option>)}</optgroup>
          {Object.entries(BIG_IDEAS).map(([id, name]) => (
            <optgroup key={id} label={`Topics in ${name}`}>{Object.entries(TOPICS).filter(([number]) => number.startsWith(`${id}.`)).map(([number, t]) => <option key={number} value={number}>{number} {t.name}</option>)}</optgroup>
          ))}
        </select>
        <p className="state">{done} of {total} questions answered</p>
        <ul className="list">
          {(Object.keys(MODES) as Mode[]).filter((mode) => mode !== (topic ? "endurance" : NOT_OFFERED[section!])).map((mode) => {
            const size = buildSession(progress, mode, now, "", section, topic).items.length;
            const empty = size === 0;
            const about = ((topic ? aboutTopicMode(mode, empty) : aboutMode(section, mode)) ?? (empty ? "Nothing left for today. What you missed comes back tomorrow." : mode === "endurance" ? `${size} easy to medium questions at exam pace, about ${Math.ceil(size * EXAM_SECONDS / 60)} minutes. Feedback at the end.` : MODES[mode].about)).replace(/[^.]$/, "$&.");
            return (
              <li key={mode}>
                <div><strong>{MODES[mode].name}</strong><span>{about}{!empty && ` ${left(newLeft(progress, mode, section, topic))}`}</span></div>
                <button type="button" className="primary" disabled={empty} onClick={() => start(mode)}>Start<span className="unseen"> {MODES[mode].name}</span></button>
                {open && replacing === mode && (
                  <div className="note" role="status">
                    <p>This ends your open endurance session. You can see its feedback first, or press Start again.</p>
                    <button type="button" className="quiet" onClick={() => end(open.session)}>See the feedback</button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </section>
    </Page>
  );
}

const left = (count: number) => (count === 0 ? "No new questions left here, so this one repeats what you've seen." : `${count} new ${count === 1 ? "question" : "questions"} left.`);

/** The mode that a section never has: the questions about a passage come as a set, and written responses need more time. One topic has too few questions for endurance. */
const NOT_OFFERED: Partial<Record<SectionId, Mode>> = { passages: "strength", written: "sprint" };

const aboutTopicMode = (mode: Mode, empty: boolean) => (mode === "sprint" ? empty ? undefined : "Up to five questions about this topic, hard ones too"
  : empty ? "No hard questions about this topic for now." : undefined);

/** What a mode offers in the sections that work differently. */
const aboutMode = (section: SectionId | undefined, mode: Mode): string | undefined => ({
  passages: { sprint: "One passage with its questions, about 9 minutes" },
  written: {
    strength: "One prompt about a sample program, no hurry",
    endurance: "All four prompts about one sample program, 60 minutes like on the exam. Feedback at the end.",
  },
} as Partial<Record<SectionId, Partial<Record<Mode, string>>>>)[section!]?.[mode];

/** The questions of a session and how they went. With `id`, each answer is a link that leads back to the session's results.
 * `hidden` keeps back how they went. `long` lists have the titles, because the kinds of questions repeat. */
const hasTitles = (places: SessionPlace[], mode: Mode) => mode === "endurance" || places.some((p) => p.item.passage ?? p.item.program);
const SessionList = ({ places, next, id, hidden, long }: { places: SessionPlace[]; next?: SessionPlace; id?: string; hidden?: boolean; long?: boolean }) => (
  <ol className="round">{places.map(({ item, review, attempt }) => (
    <li key={draftKey(item)} className={item === next?.item ? "next" : undefined}>
      {attempt && id ? <a href={`#/review/${attempt.id}/session-${id}`}>{long ? item.title : TYPES[item.type]}{review && ", review"}</a> : <span>{long ? item.title : TYPES[item.type]}{review && ", review"}</span>}
      {attempt ? hidden ? <span className="state">Answered</span> : isRated(attempt, item) ? <Badge verdict={overall(attempt)} /> : <span className="state">Needs rating</span>
        : item === next?.item ? <span className="state">Next</span> : id ? <span className="state">Not answered</span> : null}
    </li>
  ))}</ol>
);

const LABELS = { question: "", deeper: ", go deeper", followUp: ", follow-up" };
const eyebrow = (item: Item, review = false) => `${TYPES[item.type]}, ${item.difficulty}${review ? ", review" : LABELS[item.kind]}`;

/** Shown above the title of a question that isn't new. Written responses repeat without counting as reviews. */
const tagOf = (item: Item, review: boolean, answeredBefore: boolean) => (review || (item.program && answeredBefore) ? "Review" : isFollowUp(item) ? "Follow-up" : undefined);

/** Follow-up questions are titled after the trap the learner fell into, which doesn't fit a review. */
const titleOf = (item: Item, review: boolean) => (review && item.kind === "followUp" ? item.title.replace("Same trap", "Same idea") : item.title);

const Prompt = ({ question, id }: { question: Question; id?: string }) => (
  <>
    <h2 id={id}><Prose>{question.prompt}</Prose></h2>
    {question.input && !question.prompt.includes(`\`${question.input}\``) && <pre className="code">{question.input}</pre>}
  </>
);

/** Counts the seconds that the screen has been open and visible. A device that sleeps doesn't count. */
function useTimeOnScreen() {
  const seconds = useRef(0);
  useEffect(() => {
    let last = Date.now();
    const tick = () => {
      const now = Date.now();
      if (!document.hidden) seconds.current += Math.min((now - last) / 1000, 2);
      last = now;
    };
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, []);
  return seconds;
}

/** How much of the time that the exam would give for the session is left. In whole minutes, so that it doesn't distract. */
function TimeLeft({ progress, session, seconds }: { progress: Progress; session: Session; seconds: RefObject<number> }) {
  const before = (sessionResult(progress, session.id)?.seconds ?? 0);
  const left = () => Math.ceil((examSeconds(sessionPlaces(progress, session)) - before - seconds.current) / 60);
  const [minutes, setMinutes] = useState(left);
  useEffect(() => {
    const timer = setInterval(() => setMinutes(left()), 1000);
    return () => clearInterval(timer);
  });
  return <span className="time-left">, {minutes > 0 ? `${minutes} min left` : `${1 - minutes} min over`}</span>;
}

function Practice({ progress, update, item, asReview, rating }: ScreenProps & { item: Item; asReview: boolean; /** Opened from the list of questions to rate. */ rating: boolean }) {
  const key = draftKey(item);
  const draft = progress.drafts[key] ?? {};
  const thoughts = progress.thoughts?.[key] ?? {};
  const [asking, setAsking] = useState(false);
  const [explaining, setExplaining] = useState<string[]>([]);
  const answers = Object.fromEntries(item.questions.map((q) => [q.id, draft[q.id] ?? emptyAnswer(q.answer)]));
  const [review] = useState(() => wouldBeReview(progress, item, asReview));
  const blank = item.questions.some((q) => isIncomplete(q.answer, answers[q.id]!));
  const seenBefore = !review && item.changed && item.kind === "question" && progress.attempts.some((a) => itemOf(a)?.snippet === item.snippet);
  const reworded = isBackReworded(progress, item);
  // In a strength session, saying how you got the answer is part of the exercise.
  const [session] = useState(() => (!rating && progress.session && sessionPlaces(progress, progress.session).some((p) => p.item === item && !p.attempt) ? progress.session : undefined));
  const [read] = useState(() => progress.attempts.some((a) => (session ? a.session?.id === session.id : true) && (item.passage ? itemOf(a)?.passage === item.passage : item.program && itemOf(a)?.program === item.program)));
  const mustThink = session?.mode === "strength";
  const timed = session?.mode === "endurance";
  const seconds = useTimeOnScreen();
  // Another device may answer this question while it is open here.
  const [known] = useState(() => latest(progress, item)?.id);
  const [sent, setSent] = useState(false);
  const newest = latest(progress, item);
  const elsewhere = !sent && newest && newest.id !== known ? newest : undefined;
  const send = () => {
    setSent(true);
    const attempt = { ...submit(item, answers, new Date(), crypto.randomUUID(), thoughts, review, session), seconds: Math.round(seconds.current), ...(rating && { checking: true as const }) };
    update((p) => {
      const { [key]: _sent, ...drafts } = p.drafts;
      const { [key]: _alsoSent, ...otherThoughts } = p.thoughts ?? {};
      return { ...p, drafts, thoughts: otherThoughts, attempts: [...p.attempts, attempt] };
    });
    moveNotes(questionPad(key), feedbackPad(attempt.id));
    if (!timed) return swapTo(`/review/${attempt.id}${rating ? "/rate" : ""}`);
    const next = openSession({ ...progress, attempts: [...progress.attempts, attempt] })?.next;
    swapTo(next ? pathTo(next) : `/session/${session!.id}`);
  };
  const thinkLabel = mustThink ? "How did you get your answer?" : "Explain your thinking (optional)";
  const change = (id: string, answer: Answer) => {
    setAsking(false);
    update((p) => ({ ...p, drafts: { ...p.drafts, [key]: { ...p.drafts[key], [id]: answer } } }));
  };
  const think = (id: string, text: string) => update((p) => ({ ...p, thoughts: { ...p.thoughts, [key]: { ...p.thoughts?.[key], [id]: text } } }));
  return (
    <QuestionPage title={titleOf(item, review)} eyebrow={eyebrow(item, review)} place={session && <>{timed ? placeOf(progress, item)?.replace(/^.*?, /, "") : placeOf(progress, item)}{timed && <TimeLeft progress={progress} session={session} seconds={seconds} />}</>} tag={tagOf(item, review, known !== undefined)} up={rating ? rateList(item) : !session && (review || isFollowUp(item)) ? FOLLOW_UPS : PRACTICE} flags={{ update, item }}>
      <Split item={item} pad={questionPad(key)} answering read={read} note={reworded ? "You rated this question unclear, so it has been reworded." : seenBefore ? "You've seen similar code before. Something is different this time." : undefined}>
        {elsewhere && <p className="tip" role="status">You've already answered this question on another device. <a href={`#/review/${elsewhere.id}`}>See that answer</a> or <a href="#/practice">go to the next question</a>.</p>}
        <form onSubmit={(e) => { e.preventDefault(); if (blank && !asking) setAsking(true); else send(); }}>
          <ol className="questions">{item.questions.map((q, i) => {
            const oneLine = isOneLine(q.answer);
            const thought = thoughts[q.id] ?? "";
            const canThink = !timed && q.answer.kind !== "explain" && (mustThink || aiIsOn());
            const explainShown = canThink && (mustThink || thought !== "" || explaining.includes(q.id));
            const thinkButton = canThink && !mustThink && (
              <IconButton icon="think" label="Explain your thinking" aria-expanded={explainShown} disabled={thought !== ""}
                onClick={() => setExplaining(explainShown ? explaining.filter((id) => id !== q.id) : [...explaining, q.id])} />
            );
            const last = i === item.questions.length - 1;
            return (
              <li key={q.id}>
                <Prompt question={q} id={`q-${q.id}`} />
                <div className={oneLine ? "entry one-line" : "entry"}>
                  <AnswerForm answerKey={q.answer} answer={answers[q.id]!} labelledBy={`q-${q.id}`} extra={oneLine && thinkButton} onChange={(a) => change(q.id, a)} />
                  {(last || (!oneLine && thinkButton)) && (
                    <p className="row end">
                      {!oneLine && thinkButton}
                      {last && <IconButton type="submit" icon="check" label={timed ? asking ? "Submit it anyway" : "Submit my answer" : asking ? "Check it anyway" : "Check my answer"} className="primary" />}
                    </p>
                  )}
                </div>
                {explainShown && (
                  <textarea autoCapitalize="none" rows={2} maxLength={MAX_ANSWER} autoFocus={explaining.includes(q.id)} aria-label={thinkLabel} placeholder={thinkLabel}
                    value={thought} onChange={(e) => { if (!mustThink && !explaining.includes(q.id)) setExplaining([...explaining, q.id]); think(q.id, e.target.value); }} />
                )}
              </li>
            );
          })}</ol>
          {asking && <p className="tip" role="alert">You haven't finished answering, and you can't change your answer later. Press the check button again to {timed ? "go on" : "check it"} anyway.</p>}
        </form>
      </Split>
    </QuestionPage>
  );
}

/** While answering in landscape, the styles move the scratch pad under the answer. It stays one element, so turning the device keeps it as it was. */
const Split = ({ item, note, pad, answering, read, children }: { item: Item; note?: string; pad?: string; answering?: boolean; /** True when the learner has read the passage before. */ read?: boolean; children: ReactNode }) => (
  <InBlocks value={item.blocks === true}><div className={answering ? "split answering" : "split"}>
    <div className="reading">
      <div className="snippet">
        {note && <p className="tip">{note}</p>}
        {item.intro && <p className="intro"><Prose>{item.intro}</Prose></p>}
        {(item.code.length > 0 || item.grid || item.table || item.network || item.passage || item.program) && <CodePanel item={item} read={read} />}
      </div>
      {pad && <ScratchPad key={pad} pad={pad} />}
    </div>
    <div className="answers">{children}</div>
  </div></InBlocks>
);

function Review({ progress, update, attempt, item, from }: ScreenProps & { attempt: Attempt; item: Item; from: string }) {
  const now = useNow();
  const [hadNotes] = useState(() => hasInk(readNotes(feedbackPad(attempt.id))));
  const [askingAbout, setAskingAbout] = useState<string>();
  const rated = isRated(attempt, item);
  // The feedback on a set of written responses comes at the end, one after the other.
  const unratedAnswer = attempt.session && item.program ? progress.attempts.find((a) => a.id !== attempt.id && a.session?.id === attempt.session!.id && !isRated(a, itemOf(a)!)) : undefined;
  const newest = progress.attempts.at(-1)?.id === attempt.id;
  const rate = (questionId: string, verdict: Verdict) => update((p) => ({
    ...p,
    attempts: p.attempts.map((a) => (a.id === attempt.id
      ? { ...a, ratings: { ...a.ratings, [questionId]: { verdict, by: "self", at: new Date().toISOString() } } } : a)),
  }));
  const keepReply = (questionId: string, reply: AiReply) => update((p) => ({
    ...p,
    attempts: p.attempts.map((a) => (a.id === attempt.id ? {
      ...a, ai: { ...a.ai, [questionId]: reply },
      // Keep the learner's own rating if they gave one while the AI was answering.
      ratings: { ...a.ratings, [questionId]: a.ratings[questionId] ?? { verdict: reply.verdict, by: "ai", at: new Date().toISOString() } },
    } : a)),
  }));
  const ai = useAi(item, attempt, keepReply);
  const askAbout = async (q: Question, ask: string) => {
    const earlier = attempt.asked?.[q.id]?.slice(-MAX_EARLIER) ?? [];
    const reply = await askAboutCode({ ...describe(item, attempt, q), verdict: attempt.ratings[q.id]!.verdict, thinking: attempt.thinking?.[q.id] ?? "", ask, earlier });
    update((p) => ({
      ...p,
      attempts: p.attempts.map((a) => (a.id === attempt.id ? { ...a, asked: { ...a.asked, [q.id]: [...(a.asked?.[q.id] ?? []), { ask, reply }] } } : a)),
    }));
  };
  const isReview = reviewIds(progress).has(attempt.id);
  const list = mistakes(progress);
  const mistake = item.kind === "deeper" && !isReview ? undefined : list.find((m) => m.snippet === item.snippet);
  const deeper = item.kind === "question" && !isReview ? findItem(item.id, "deeper") : undefined;
  const nextDue = list.find((m) => m.dueOn <= now);
  const { ready: [nextReview], next: anyReview } = reviews(progress, now);
  const next = openSession(progress)?.next;
  // A "Go deeper" question isn't part of a session, but it is usually opened from one.
  const session = attempt.session ?? (item.kind === "deeper" && !isReview ? latest(progress, findItem(item.id, "main")!)?.session : undefined);
  // Follow-ups and reviews lead to each other, even while a session is open.
  const inFollowUps = !attempt.session && (isReview || isFollowUp(item));
  const nextToRate = from === "rate" ? toRate(progress).find((other) => other.section === item.section && ITEMS.indexOf(other) > ITEMS.indexOf(item)) : undefined;
  const onward: [label: string, path: string] = from === "rate" ? nextToRate ? ["Next question to rate", ratePath(progress, nextToRate)] : ["Back to Questions to rate", rateList(item)[1]]
    : inFollowUps
    ? nextDue ? ["Next follow-up", doPath(nextDue.followUp)] : nextReview ? ["Next review", reviewPath(nextReview.item)] : ["Back to Follow-ups", "/follow-ups/done"]
    : unratedAnswer ? ["Next answer", `/review/${unratedAnswer.id}/session-${unratedAnswer.session!.id}`]
    : next ? ["Next question", pathTo(next)]
    : session ? ["See your results", `/session/${session.id}`]
    : ["Back to Practice", "/practice"];
  const [question] = item.questions;
  const askButton = (q: Question) => attempt.ratings[q.id] && aiIsOnFor(item) && (
    <IconButton icon="ask" label={attempt.asked?.[q.id]?.length ? "Ask something else" : "Ask about this"} className="filled" aria-expanded={askingAbout === q.id}
      onClick={() => setAskingAbout(askingAbout === q.id ? undefined : q.id)} />
  );
  const askBox = (q: Question) => attempt.ratings[q.id] && (
    <AskBox asked={attempt.asked?.[q.id] ?? []} open={askingAbout === q.id} onAsk={(text) => askAbout(q, text)} onClose={() => setAskingAbout(undefined)} />
  );
  return (
    <QuestionPage title={titleOf(item, isReview)} eyebrow={eyebrow(item, isReview)} place={attempt.session?.id === progress.session?.id && attempt.session ? placeOf(progress, item) : undefined} tag={tagOf(item, isReview, progress.attempts.some((a) => a.exerciseId === item.id && a.submittedAt < attempt.submittedAt))} up={listOf(from, item) ?? (inFollowUps ? FOLLOW_UPS : PRACTICE)}>
      <Split item={item} read pad={hadNotes ? feedbackPad(attempt.id) : undefined}>
        <ol className="questions">{item.questions.map((q) => (
          <li key={q.id}>
            <Prompt question={q} />
            {attempt.ratings[q.id] && <span className="unseen"><Badge verdict={attempt.ratings[q.id]!.verdict} /></span>}
            <Feedback question={q} answer={attempt.answers[q.id] ?? emptyAnswer(q.answer)} rating={attempt.ratings[q.id]} ai={ai.stateOf(q.id)} onRate={(v) => rate(q.id, v)} />
            {attempt.thinking?.[q.id] && <Thinking text={attempt.thinking[q.id]!} ai={ai.stateOf(q.id)} />}
          </li>
        ))}</ol>
        {item.picture && <section><h2 className="unseen">Picture it</h2><pre className="picture" tabIndex={0}>{item.picture.join("\n")}</pre></section>}
        <section className="takeaway"><h2 className="unseen">Takeaway</h2><span className="title-icon accent" data-name="Takeaway"><Icon name="bulb" /></span><p><Prose>{item.takeaway}</Prose></p></section>
        <section className="assessed">
          <h2>What this question assesses</h2>
          {assessed(item.topics).map(({ bigIdea, topics }) => (
            <div key={bigIdea}><h3>{bigIdea}</h3><ul>{topics.map((t) => <li key={t.number}><strong>{t.number} {t.name}</strong> {t.about}</li>)}</ul></div>
          ))}
        </section>
        {askBox(question)}
        <section className="after" aria-live="polite">
          {!rated ? <p>Rate your answer to finish.</p>
            : newest && (mistake && overall(attempt) !== "correct"
              ? <Titled icon="calendar" title="When it comes back">
                  <p className="unseen">{isFollowUp(item) ? "This will come back as a follow-up" : followUpOf(item.snippet).title === "Same trap, different code" ? "A follow-up with different code will be ready" : "A follow-up with a different question will be ready"} {mistake.dueOn <= now ? "now" : day.format(mistake.dueOn)}.</p>
                  <p aria-hidden="true">{mistake.dueOn <= now ? "Now" : day.format(mistake.dueOn)}</p>
                </Titled>
              : overall(attempt) !== "correct" ? null
              : isReview ? <p>You still have it. It goes to the back of the line for review.</p>
              : isFollowUp(item) && <p>That clears it from your follow-ups.</p>)}
          {rated && <RateQuestion progress={progress} update={update} item={item} />}
          <div className="row">
            {askButton(question)}
            {rated && deeper && isOpen(progress, deeper) && <IconButton icon="deeper" label={item.code.length > 0 || item.grid ? "Go deeper with this code" : "Go deeper with this question"} className="filled" onClick={() => go(doPath(deeper))} />}
            {rated && isReview && !nextReview && anyReview && <IconButton icon="again" label="Review another now" className="filled" onClick={() => go(reviewPath(anyReview.item))} />}
            <CopyButton icon="copy" label="Copy for chat" text={() => chatText(item, attempt)} />
            {rated && <IconButton icon="next" label={onward[0]} className="primary" onClick={() => go(onward[1])} />}
          </div>
        </section>
      </Split>
    </QuestionPage>
  );
}

const OPINIONS: Record<Choice, { label: string; effect: string }> = {
  good: { label: "Good", effect: "This question stays for good." },
  unclear: { label: "Unclear", effect: "This question stays away until it has been reworded." },
  drop: { label: "Drop", effect: "This question won't come up again." },
};

/** What the learner thinks of the question itself. One tap is enough, and tapping the same button again takes it back. */
function RateQuestion({ progress, update, item }: ScreenProps & { item: Item }) {
  const opinion = opinionOf(progress, item);
  const keep = (choice: Choice | "none", note: string) => update((p) => setOpinion(p, item, choice, note, new Date()));
  return (
    <fieldset className="opinion">
      <legend>Rate this question</legend>
      <div className="row">{(Object.keys(OPINIONS) as Choice[]).map((choice) => (
        <button key={choice} type="button" aria-pressed={opinion?.choice === choice} onClick={() => keep(opinion?.choice === choice ? "none" : choice, opinion?.note ?? "")}>{OPINIONS[choice].label}</button>
      ))}</div>
      <p className="state" role="status">{opinion && OPINIONS[opinion.choice].effect}</p>
      {opinion && <textarea autoCapitalize="none" rows={1} maxLength={MAX_ANSWER} aria-label="Add a note (optional)" placeholder="Add a note (optional)" value={opinion.note} onChange={(e) => keep(opinion.choice, e.target.value)} />}
    </fieldset>
  );
}

const sending = new Set<string>();

/** One question and the learner's answer to it, in the form that the feedback server expects. */
const describe = (item: Item, attempt: Attempt, question: Question) => ({
  item: item.id, part: item.part, question: question.id, answer: describeAnswer(question, attempt.answers[question.id]).slice(0, MAX_ANSWER),
});

/** Sends written answers and explained thinking to the AI as soon as they are submitted, and keeps track of what happened. */
function useAi(item: Item, attempt: Attempt, keep: (questionId: string, reply: AiReply) => void) {
  const [problems, setProblems] = useState<Record<string, string>>({});
  const [, setTick] = useState(0);
  const textOf = (questionId: string) => {
    const answer = attempt.answers[questionId];
    return answer?.kind === "explain" ? answer.text.trim() : attempt.thinking?.[questionId]?.trim() ?? "";
  };
  const ask = async (questionId: string) => {
    const key = `${attempt.id}/${questionId}`;
    const question = item.questions.find((q) => q.id === questionId)!;
    const text = textOf(questionId);
    if (sending.has(key) || text === "") return;
    if (text.length > MAX_ANSWER) {
      setProblems((p) => ({ ...p, [questionId]: "This is too long for the AI to check." }));
      return;
    }
    sending.add(key);
    setProblems(({ [questionId]: _old, ...rest }) => rest);
    setTick((n) => n + 1);
    try {
      const asked = describe(item, attempt, question);
      keep(questionId, question.answer.kind === "explain" ? await askForFeedback(asked)
        : await askAboutThinking({ ...asked, verdict: attempt.ratings[questionId]!.verdict, thinking: text }));
    } catch (error) {
      setProblems((p) => ({ ...p, [questionId]: (error as Error).message }));
    } finally {
      sending.delete(key);
      setTick((n) => n + 1);
    }
  };
  useEffect(() => {
    if (!aiIsOnFor(item)) return;
    for (const q of item.questions) {
      if (q.answer.kind === "explain" ? !attempt.ratings[q.id] : !attempt.ai?.[q.id]) void ask(q.id);
    }
    // Only when the screen opens. Later tries come from the button.
  }, []);
  const stateOf = (questionId: string): AiState => {
    if (sending.has(`${attempt.id}/${questionId}`)) return { waiting: true };
    const reply = attempt.ai?.[questionId];
    if (reply) return { reply };
    const canAsk = aiIsOnFor(item) && textOf(questionId) !== "";
    return { problem: problems[questionId], onAsk: canAsk ? () => void ask(questionId) : undefined };
  };
  return { stateOf };
}

function ServerSettings() {
  const { syncNow } = useSyncStatus();
  const [passcode, setPasscode] = useState(readPasscode);
  const [, setTick] = useState(0);
  const on = readPasscode() !== "";
  const keep = (value: string) => { savePasscode(value); setPasscode(value); setTick((n) => n + 1); syncNow(); };
  return (
    <Page title="Sync and AI feedback">
      <SyncLine />
      <p>{on ? `Sync is on. AI feedback is ${writtenAiIsOn() ? "on" : aiIsOn() ? "on, except for written responses" : "off for your passcode"}.` : "Sync and AI feedback are off. Enter the same passcode on each of your devices to share your progress between them."}</p>
      <ul className="facts">
        <li><strong>Sync</strong> saves your answers, ratings and flags on this app's private server. Unfinished answers and scratch pad notes stay on this device.</li>
        <li><strong>AI feedback</strong> checks sentence answers, responds to your thinking on other questions, and answers what you ask about a question. What you write is sent to Google's Gemini, together with your answer, so don't put personal details in it.</li>
        {ownerSeesResults() && <li><strong>Your results</strong> can be seen by the person who runs this app: which questions you answered, the options you chose, how they went and how long they took. They can't see anything you write.</li>}
      </ul>
      <form className="settings" onSubmit={(e) => { e.preventDefault(); keep(passcode.trim()); }}>
        <label>Passcode<input type="password" autoComplete="off" value={passcode} onChange={(e) => setPasscode(e.target.value)} /></label>
        <button type="submit" className="primary" disabled={passcode.trim() === ""}>{on ? "Save passcode" : "Turn on"}</button>
        {on && <button type="button" onClick={() => keep("")}>Turn off</button>}
      </form>
    </Page>
  );
}

function CopyButton({ label, text, icon }: { label: string; text: () => string; icon?: IconName }) {
  const [state, setState] = useState<"ready" | "copied" | "failed">("ready");
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text());
      setState("copied");
    } catch {
      setState("failed");
    }
  };
  return (
    <>
      {icon ? <IconButton icon={state === "copied" ? "check" : icon} label={state === "copied" ? "Copied" : label} className="filled" onClick={copy} />
        : <button type="button" onClick={copy}>{state === "copied" ? "Copied" : label}</button>}
      {state === "failed" && <label className="manual-copy">Copying didn't work here. Select this text and copy it:<textarea readOnly rows={6} value={text()} onFocus={(e) => e.target.select()} /></label>}
    </>
  );
}

function FlagForm({ update, item, onDone }: { update: Update; item: Item; onDone: (saved: boolean) => void }) {
  const [note, setNote] = useState("");
  const keep = () => {
    update((p) => ({ ...p, flags: [...p.flags, { id: crypto.randomUUID(), exerciseId: item.id, part: item.part, note: note.trim(), at: new Date().toISOString() }] }));
    onDone(true);
  };
  const label = "What's wrong or confusing?";
  return (
    <div className="flag">
      <textarea autoCapitalize="none" rows={2} autoFocus aria-label={label} placeholder={label} value={note} onChange={(e) => setNote(e.target.value)} />
      <p className="row end">
        <IconButton icon="cross" label="Cancel" onClick={() => onDone(false)} />
        <IconButton icon="check" label="Save flag" className="primary" onClick={keep} />
      </p>
    </div>
  );
}

/** A length of time in words, such as "4 min 10 s". Longer ones say more about a break than about the questions. */
const inWords = (seconds: number) => (seconds < 60 ? `${seconds} s` : seconds % 60 === 0 ? `${seconds / 60} min` : `${Math.floor(seconds / 60)} min ${seconds % 60} s`);
const LONGEST_SPRINT = 30 * 60;

function SessionSummary({ progress, id }: ScreenProps & { id: string }) {
  const result = sessionResult(progress, id);
  if (!result) return <Page title="Results not found" up={PRACTICE}><p>Go back to Practice to start a new session.</p></Page>;
  const { mode, places, right, seconds } = result;
  const answered = places.filter((p) => p.attempt).length;
  const unrated = places.filter((p) => p.attempt && !isRated(p.attempt, p.item)).length;
  const written = places.some((p) => p.item.program);
  const { halves: [first, second], sections } = breakdown(places);
  const missed = places.some((p) => p.attempt && isRated(p.attempt, p.item) && overall(p.attempt) !== "correct");
  return (
    <Page title={unrated > 0 ? `${unrated === 1 ? "1 answer" : `${unrated} answers`} to rate` : `${right} of ${places.length} correct`} eyebrow={MODES[mode].name} up={PRACTICE}>
      {mode === "endurance" && answered > 0 && (
        <>
          <p>You took {inWords(seconds)}. At the exam's pace, {written ? answered === 1 ? "1 prompt takes" : `${answered} prompts take` : answered === 1 ? "1 question takes" : `${answered} questions take`} {inWords(Math.round(examSeconds(places.filter((p) => p.attempt))))}.</p>
          {second.total > 0 && !written && <section><h2>Did your focus last?</h2><Bars rows={[{ name: "First half", ...first }, { name: "Second half", ...second }]} /></section>}
          {sections.length > 1 && <section><h2>By section</h2><Bars rows={sections.map((s) => ({ ...s, name: SECTIONS[s.section] }))} /></section>}
          <h2>Your answers</h2>
          <p>{unrated > 0 ? "Open each answer to get its feedback and rate it." : "Open a question to see its feedback."}</p>
        </>
      )}
      <SessionList places={places} id={id} long={hasTitles(places, mode)} />
      {mode === "sprint" && seconds > 0 && seconds < LONGEST_SPRINT && <p>It took {inWords(seconds)}, including the time you spent on the feedback.</p>}
      <p>{written ? missed ? "From tomorrow, Strength starts with the kind of prompt you missed." : "" : missed ? "A different question about the same idea comes back tomorrow for each one you missed." : "What you answered comes back for review in a week."}</p>
      <button type="button" className="primary" onClick={() => go("/practice")}>Back to Practice</button>
    </Page>
  );
}

const FORMS = { question: "practice question", deeper: "go deeper", followUp: "different code" };
const reviewLabel = ({ item }: DueReview) => `Review, ${item.difficulty}, ${FORMS[item.kind]}`;

/** `finished` says that the learner has just come from the last follow-up or review. */
function FollowUps({ progress, finished }: ScreenProps & { finished: boolean }) {
  const now = useNow();
  const list = mistakes(progress);
  const { ready, next, nextOn } = reviews(progress, now);
  return (
    <Page title="Follow-ups">
      {finished && ready.length === 0 && !list.some((m) => m.dueOn <= now) && <p className="tip" role="status">You're all caught up with your scheduled follow-ups.</p>}
      {ready.length > 0 && (
        <><p>No follow-ups are due, so here is something from a while ago to review.</p>
        <ul className="list">{ready.map((review) => (
          <li key={review.snippet}>
            <div><strong>{findSnippet(review.snippet)!.title}</strong><span>{reviewLabel(review)}</span></div>
            <button type="button" onClick={() => go(reviewPath(review.item))}>Try review</button>
          </li>
        ))}</ul></>
      )}
      {list.length === 0 ? ready.length === 0 && (
        <p>{!finished && "Nothing here today. "}When you miss a question, a follow-up on different code appears here the next day. When you get one right, it comes back for review after {REVIEW_AFTER_DAYS} days.</p>
      ) : (
        <><p>Different code, same trap as something you missed.</p>
        <ul className="list">{list.map(({ snippet, followUp, dueOn }) => (
          <li key={snippet}>
            <div><strong>{findSnippet(snippet)!.title}</strong><span>{TYPES[followUp.type]}, {followUp.difficulty}</span></div>
            {dueOn <= now ? <button type="button" onClick={() => go(doPath(followUp))}>Try follow-up</button> : <span className="state">Ready {day.format(dueOn)}</span>}
          </li>
        ))}</ul></>
      )}
      {ready.length === 0 && next && (
        <section className="review-now">
          {nextOn && !list.some((m) => m.dueOn <= now) && <p className="state">Next review {day.format(nextOn)}</p>}
          <button type="button" onClick={() => go(reviewPath(next.item))}>Review one now</button>
        </section>
      )}
    </Page>
  );
}

const Bars = ({ rows }: { rows: readonly { name: string; right: number; total: number }[] }) => (
  <ul className="bars">{rows.map((t) => (
    <li key={t.name}>
      <span>{t.name}</span><span>{t.right} of {t.total}</span>
      <div aria-hidden="true"><div style={{ width: `${(t.right / t.total) * 100}%` }} /></div>
    </li>
  ))}</ul>
);

function Stats({ progress, update, tab }: ScreenProps & { tab: "overview" | "analytics" }) {
  const { right, total, sections, types, modes } = results(progress);
  const groups = [
    ["By mode", modes.map((m) => ({ ...m, name: MODES[m.mode].name }))],
    ["By section", sections.map((s) => ({ ...s, name: SECTIONS[s.section] }))],
    ["By kind of question", types.map((t) => ({ ...t, name: TYPES[t.type] }))],
  ] as const;
  return (
    <Page title="Stats">
      <div className="levels tabs" role="group" aria-label="Kind of stats">
        <button type="button" aria-pressed={tab === "overview"} onClick={() => swapTo("/stats")}>Overview</button>
        <button type="button" aria-pressed={tab === "analytics"} onClick={() => swapTo("/stats/analytics")}>Analytics</button>
      </div>
      {tab === "analytics" ? <Analytics progress={progress} update={update} /> : total === 0 ? <p>Your results appear here after your first {progress.start?.since ? "new " : ""}answer.</p> : (
        <>
          <p className="score"><strong>{right} of {total}</strong> correct so far</p>
          {groups.map(([heading, rows]) => rows.length > 0 && (
            <section key={heading}>
              <h2>{heading}</h2>
              <Bars rows={rows} />
            </section>
          ))}
          <p className="state">Each practice question counts once. Follow-ups, reviews and “Go deeper” questions aren't counted.{progress.start?.since && ` Only answers since ${day.format(new Date(progress.start.since))} count. You can change that under Analytics.`}</p>
        </>
      )}
      <nav aria-label="More">
        <a href="#/past">Past answers <span>{progress.attempts.length}</span></a>
        <a href="#/rate">Questions to rate <span>{toRate(progress).length}</span></a>
        <a href="#/flags">Flagged problems <span>{progress.flags.length}</span></a>
      </nav>
    </Page>
  );
}

const ratePath = (progress: Progress, item: Item) => {
  const answered = latest(progress, item);
  return answered && !isOpen(progress, item) ? `/review/${answered.id}/rate` : `${doPath(item)}/rate`;
};

/** The questions without a rating, by section. `open` is the section that the learner comes back to. */
function ToRate({ progress, open }: ScreenProps & { open: string }) {
  const all = toRate(progress);
  return (
    <Page title="Questions to rate" up={STATS}>
      {all.length === 0 ? <p>You've rated every question.</p> : (
        <>
          <p>{all.length} of {ITEMS.length} questions have no rating yet. Answer a question, then rate it Good, Unclear or Drop below its feedback. Follow-ups and “Go deeper” questions have their own rating. Answers you give from here don't count in your stats.</p>
          {(Object.keys(SECTIONS) as SectionId[]).map((section) => {
            const items = all.filter((item) => item.section === section);
            return items.length > 0 && (
              <details key={section} className="to-rate" open={section === open}>
                <summary>{SECTIONS[section]} <span>{items.length}</span></summary>
                <ul className="list">{items.map((item) => (
                  <li key={draftKey(item)}>
                    <div><a href={`#${ratePath(progress, item)}`}>{findSnippet(item.snippet)!.title}</a><span>{eyebrow(item)}</span></div>
                    <span className="state">{isOpen(progress, item) ? "New" : "Answered"}</span>
                  </li>
                ))}</ul>
              </details>
            );
          })}
        </>
      )}
    </Page>
  );
}

function Past({ progress }: ScreenProps) {
  const reviewed = reviewIds(progress);
  return (
    <Page title="Past answers" up={STATS}>
      {progress.attempts.length === 0 ? <p>Your answers are kept here with their feedback.</p> : (
        <ul className="list">{progress.attempts.toReversed().map((a) => {
          const item = itemOf(a);
          const opinion = item && opinionOf(progress, item);
          return item && (
            <li key={a.id}>
              <div><a href={`#/review/${a.id}/past`}>{titleOf(item, reviewed.has(a.id))}</a><span>{eyebrow(item, reviewed.has(a.id))}, {day.format(new Date(a.submittedAt))}{opinion && `, rated ${OPINIONS[opinion.choice].label}`}</span></div>
              {isRated(a, item) ? <Badge verdict={overall(a)} /> : <span className="state">Needs rating</span>}
            </li>
          );
        })}</ul>
      )}
    </Page>
  );
}

function Flags({ progress, update }: ScreenProps) {
  return (
    <Page title="Flagged problems" up={STATS}>
      {progress.flags.length === 0 ? <p>Tap the flag at the top of a question to note something wrong before you answer. After you answer, rate the question instead.</p> : (
        <>
          <p>Copy these and paste them into your Claude project to have them fixed. Fixed problems disappear from this list by themselves.</p>
          <ul className="list">{progress.flags.map((f) => (
            <li key={f.id}>
              <div><strong>{findItem(f.exerciseId, f.part)?.title ?? f.exerciseId}</strong><span>{f.note || "No note"}</span></div>
              <button type="button" className="quiet" onClick={() => update((p) => removeFlags(p, (x) => x.id === f.id))}>Remove</button>
            </li>
          ))}</ul>
          <CopyButton label="Copy all" text={() => flagsText(progress.flags)} />
        </>
      )}
    </Page>
  );
}
