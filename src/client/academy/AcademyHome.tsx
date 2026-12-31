import { Fragment, useEffect, useMemo, useState } from 'react';
import { BasicsView } from '../screens/Academy';
import { COURSE, figureCandles, type Lesson } from './course';
import { CandleChart } from './CandleChart';
import { DrillsView } from './Drills';
import { drillAccuracy, loadAcademy, saveAcademy, type AcademyProgress } from '../state/academy';
import { SubNav } from '../components/SubNav';
import { pct } from '../format';
import { emitAudio } from '../audio/hooks';
import { LivePicture } from '../components/Avatar';
import { Icon } from '../components/Icon';
import { Emblem } from '../components/Reward';
import { academyRank, DRILL_REWARDS, LESSON_REWARDS } from './rewards';
import './academy.css';

type Tab = 'course' | 'drills' | 'basics';

/** Renders **bold** in lesson text. */
export function Rich({ text }: { text: string }) {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return <>{parts.map((p, i) => (p.startsWith('**') ? <b key={i}>{p.slice(2, -2)}</b> : <Fragment key={i}>{p}</Fragment>))}</>;
}

/**
 * Academy (0.3.6): "When to buy and sell" course (12 lessons with illustrated charts and quizzes), Chart drills
 * (decide on a real or practice chart, then see what happened) and the original Basics of how NULL works.
 */
export function AcademyScreen(props: { onPlay: () => void; onPersonal: () => void; historicalPackId: string | null; reducedMotion: boolean; avatar: string; initialTab?: Tab; initialLesson?: string }) {
  const [tab, setTab] = useState<Tab>(props.initialTab ?? 'course');
  const [prog, setProgState] = useState<AcademyProgress>(loadAcademy);
  const setProg = (a: AcademyProgress) => { setProgState(a); saveAcademy(a); };
  const [lessonId, setLessonId] = useState<string>(props.initialLesson ?? COURSE.find((l) => !prog.lessons[l.id])?.id ?? COURSE[0].id);
  const done = COURSE.filter((l) => prog.lessons[l.id]).length;
  const quizTotal = COURSE.reduce((a, l) => a + l.quiz.length, 0);
  const quizRight = Object.values(prog.quiz).reduce((a, b) => a + b, 0);
  const acc = drillAccuracy(prog);
  const [reading, setReading] = useState(!!props.initialLesson);
  // Every lesson opens at its beginning, not where the last one was left.
  useEffect(() => { document.querySelector('.app-body')?.scrollTo(0, 0); }, [lessonId, reading]);
  const openLesson = (id: string) => { setLessonId(id); setReading(true); setTab('course'); };
  const pickTab = (t: Tab) => { if (t === 'course') setReading(false); setTab(t); };
  const map = tab === 'course' && !reading;
  return (
    <>
    <SubNav label="Academy" active={tab} onPick={pickTab} tabs={[{ id: 'course', label: 'The climb' }, { id: 'drills', label: 'Chart drills' }, { id: 'basics', label: 'How NULL works' }]}>
      <button onClick={props.onPersonal}>Practise alone</button>
    </SubNav>
    {map ? (
      <div className="page academy wide cl" data-testid="academy">
        <Climb prog={prog} avatar={props.avatar} picked={lessonId} pick={setLessonId} open={openLesson} onDrills={() => setTab('drills')} />
      </div>
    ) : (
      <div className="page academy wide" data-testid="academy">
        <header className="ac-top">
          <div>{tab === 'course' ? <button className="btn ac-back" onClick={() => setReading(false)} data-testid="ac-map">‹ Back to the climb</button> : <><h1>{tab === 'drills' ? 'Chart drills' : 'How NULL works'}</h1>
            <p>{tab === 'drills' ? 'Read a chart, make the call, then see what happened.' : 'The rules, costs and scoring behind every match.'}</p></>}</div>
          <dl>
            <div className="wide"><dt>Lessons</dt><dd>{done} of {COURSE.length}</dd><span className="ss-bar"><i style={{ width: `${(done / COURSE.length) * 100}%` }} /></span></div>
            <div><dt>Quiz answers</dt><dd>{quizRight} of {quizTotal}</dd></div>
            <div><dt>Drills played</dt><dd>{prog.drills.played}</dd></div>
            <div><dt>Good calls</dt><dd>{acc === null ? 'None yet' : pct(acc, 0)}</dd></div>
            <div><dt>Best streak</dt><dd>{prog.drills.bestStreak}</dd></div>
          </dl>
        </header>
        {tab === 'course' && <CourseView lessonId={lessonId} setLessonId={setLessonId} prog={prog} setProg={setProg} avatar={props.avatar} reducedMotion={props.reducedMotion} onDrills={() => setTab('drills')} />}
        {tab === 'drills' && <><DrillsView prog={prog} setProg={setProg} historicalPackId={props.historicalPackId} reducedMotion={props.reducedMotion} openLesson={(title) => { const l = COURSE.find((x) => x.title.startsWith(title)); if (l) openLesson(l.id); }} />
          <section className="ac-prizes"><h2>What drills unlock</h2><div>{DRILL_REWARDS.map((r) => <div key={r.name + r.at} className={prog.drills.played >= r.at ? 'got' : ''}><LivePicture code={r.look!(props.avatar)} alt="" draggable={false} /><b>{r.name}</b><span>{prog.drills.played >= r.at ? 'Yours' : `${r.at} drills`}</span></div>)}</div></section></>}
        {tab === 'basics' && <BasicsView />}
      </div>
    )}
    </>
  );
}

/** Where each camp stands on the mountain, in percent of the map: along the foot, back across the face, then the ridge and the summit. */
const CAMPS: Array<[number, number]> = [[9, 88], [30, 84], [51, 88], [72, 84], [88, 69], [69, 60], [48, 64], [27, 58], [33, 38], [53, 40], [71, 34], [50, 14]];

/** The course as a climb: a camp for each lesson, your avatar at the one you have reached, and what each camp gives you. */
function Climb({ prog, avatar, picked, pick, open, onDrills }: { prog: AcademyProgress; avatar: string; picked: string; pick: (id: string) => void; open: (id: string) => void; onDrills: () => void }) {
  const done = COURSE.filter((l) => prog.lessons[l.id]).length, rank = academyRank(done);
  const here = COURSE.findIndex((l) => !prog.lessons[l.id]), at = here < 0 ? COURSE.length - 1 : here;
  const i = Math.max(0, COURSE.findIndex((l) => l.id === picked)), lesson = COURSE[i];
  const next = LESSON_REWARDS.find((r) => r.at > done);
  const line = (to: number) => CAMPS.slice(0, to + 1).map(([x, y], k) => { if (!k) return `M${x} ${y}`; const [px, py] = CAMPS[k - 1]; return `Q${(px + x) / 2 + (y - py) * 0.12} ${(py + y) / 2 + 3} ${x} ${y}`; }).join('');
  const right = prog.quiz[lesson.id], prize = LESSON_REWARDS.filter((r) => r.at === i + 1);
  return (
    <>
      <aside className="cl-you">
        <LivePicture code={avatar} cut alt="" draggable={false} />
        <span>Your rank</span><h1>{rank.name}</h1>
        <div className="cl-bar"><i style={{ width: `${(done / COURSE.length) * 100}%` }} /></div>
        <p>{done} of {COURSE.length} lessons{rank.next ? `, ${rank.next.need} more to ${rank.next.name}` : '. You made it.'}</p>
        {next && <div className="cl-next">{next.look ? <LivePicture code={next.look(avatar)} alt="" draggable={false} /> : <Emblem id="trophy" />}<div><span>Next reward</span><b>{next.name}</b><span>at {next.at} {next.at === 1 ? 'lesson' : 'lessons'}</span></div></div>}
      </aside>
      <div className="cl-map">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden><path d={line(COURSE.length - 1)} className="cl-line" /><path d={line(at)} className="cl-line walked" /></svg>
        {COURSE.map((l, k) => {
          const got = !!prog.lessons[l.id], r = LESSON_REWARDS.find((x) => x.at === k + 1);
          return (
            <button key={l.id} className={`cl-camp ${got ? 'done' : ''} ${k === here ? 'here' : ''} ${l.id === lesson.id ? 'on' : ''} ${k === COURSE.length - 1 ? 'top' : ''}`} style={{ left: `${CAMPS[k][0]}%`, top: `${CAMPS[k][1]}%` }} onClick={() => pick(l.id)} onDoubleClick={() => open(l.id)} data-testid={`lesson-${l.id}`}>
              {k === here && <LivePicture className="cl-me" code={avatar} cut alt="You are here" draggable={false} />}
              <span className="cl-dot">{got ? <Icon name="check" size={26} /> : k === COURSE.length - 1 ? <Emblem id="trophy" /> : k + 1}</span>
              <b>{l.title}</b>
              {r?.look && <LivePicture className="cl-prize" code={r.look(avatar)} alt={`Reward: ${r.name}`} draggable={false} />}
            </button>
          );
        })}
      </div>
      <aside className="cl-lesson" key={lesson.id}>
        <span>Lesson {i + 1}, {lesson.minutes} minutes</span>
        <h2>{lesson.title}</h2>
        <p>{lesson.intro}</p>
        <ul>{lesson.keyPoints.slice(0, 3).map((k) => <li key={k}>{k}</li>)}</ul>
        {right !== undefined && <p className="cl-score">Best quiz: {right} of {lesson.quiz.length} right</p>}
        {prize.map((r) => <div key={r.name} className={`cl-next ${done >= r.at ? 'got' : ''}`}>{r.look ? <LivePicture code={r.look(avatar)} alt="" draggable={false} /> : <Emblem id="trophy" />}<div><span>{done >= r.at ? 'Yours' : `Finish ${r.at} ${r.at === 1 ? 'lesson' : 'lessons'} for`}</span><b>{r.name}</b></div></div>)}
        <button className="btn primary cl-go" onClick={() => open(lesson.id)} data-testid="ac-start">{prog.lessons[lesson.id] ? 'Read it again' : 'Start lesson'}</button>
        <button className="btn" onClick={onDrills}>Practise on chart drills</button>
      </aside>
    </>
  );
}

function CourseView({ lessonId, setLessonId, prog, setProg, avatar, reducedMotion, onDrills }: { avatar: string; lessonId: string; setLessonId: (id: string) => void; prog: AcademyProgress; setProg: (a: AcademyProgress) => void; reducedMotion: boolean; onDrills: () => void }) {
  const idx = Math.max(0, COURSE.findIndex((l) => l.id === lessonId));
  const lesson = COURSE[idx];
  return (
    <div className="ac-body">
      <nav className="ac-nav">
        {COURSE.map((l, i) => (
          <button key={l.id} className={l.id === lesson.id ? 'on' : ''} onClick={() => setLessonId(l.id)} data-testid={`lesson-${l.id}`}>
            <span className={`ac-check ${prog.lessons[l.id] ? 'done' : ''}`}>{prog.lessons[l.id] ? '✓' : String(i + 1).padStart(2, '0')}</span>
            <span className="ac-nav-t">{l.title}<span className="faint">{l.minutes} min</span></span>
          </button>
        ))}
      </nav>
      <LessonView key={lesson.id} lesson={lesson} n={idx + 1} prog={prog} setProg={setProg} avatar={avatar} reducedMotion={reducedMotion}
        onPrev={idx > 0 ? () => setLessonId(COURSE[idx - 1].id) : undefined}
        onNext={idx < COURSE.length - 1 ? () => setLessonId(COURSE[idx + 1].id) : undefined} onDrills={onDrills} />
    </div>
  );
}

function LessonView({ lesson, n, prog, setProg, avatar, reducedMotion, onPrev, onNext, onDrills }: { avatar: string; lesson: Lesson; n: number; prog: AcademyProgress; setProg: (a: AcademyProgress) => void; reducedMotion: boolean; onPrev?: () => void; onNext?: () => void; onDrills: () => void }) {
  const candles = useMemo(() => (lesson.figure ? figureCandles(lesson.figure) : null), [lesson]);
  const [answers, setAnswers] = useState<Array<number | null>>(lesson.quiz.map(() => null));
  const [won, setWon] = useState<typeof LESSON_REWARDS>([]);
  const allAnswered = answers.every((a) => a !== null);
  const right = answers.filter((a, i) => a === lesson.quiz[i].answer).length;
  useEffect(() => {
    if (!allAnswered) return;
    const count = Object.keys(prog.lessons).length + 1;
    if (!prog.lessons[lesson.id]) setWon(LESSON_REWARDS.filter((r) => r.at === count));
    const best = Math.max(prog.quiz[lesson.id] ?? 0, right);
    setProg({ ...prog, lessons: { ...prog.lessons, [lesson.id]: prog.lessons[lesson.id] ?? new Date().toISOString() }, quiz: { ...prog.quiz, [lesson.id]: best } });
    emitAudio(right === lesson.quiz.length ? 'ui.confirm' : 'ui.navigate');
  }, [allAnswered]); // eslint-disable-line react-hooks/exhaustive-deps
  const f = lesson.figure;
  return (
    <article className="panel pad ac-card ac-lesson rise" data-testid="lesson">
      <div className="caps faint">Lesson {n} of {COURSE.length} · {lesson.minutes} min</div>
      <h2>{lesson.title}</h2>
      <p className="ac-intro">{lesson.intro}</p>
      {f && candles && (
        <figure className="ac-fig">
          <CandleChart candles={candles} showSma={f.sma} showRsi={f.rsi} showVolume={f.volume} levels={f.levels?.(candles)} markers={f.markers?.(candles)} height={f.rsi ? 300 : 240} reducedMotion={reducedMotion} />
          <figcaption className="faint"><span className="tag sim">Illustrative</span> {f.caption}</figcaption>
        </figure>
      )}
      {lesson.body.map((p, i) => <p key={i}><Rich text={p} /></p>)}
      <div className="ac-keys">
        <span className="caps">Remember</span>
        <ul>{lesson.keyPoints.map((k) => <li key={k}>{k}</li>)}</ul>
      </div>
      <div className="ac-quiz" data-testid="quiz">
        <h3>Check yourself</h3>
        {lesson.quiz.map((q, qi) => (
          <div key={qi} className="ac-q">
            <p><b>{qi + 1}.</b> {q.q}</p>
            <div className="ac-opts">
              {q.options.map((o, oi) => {
                const chosen = answers[qi] === oi;
                const state = answers[qi] === null ? '' : oi === q.answer ? 'right' : chosen ? 'wrong' : 'dim';
                return <button key={oi} className={`ac-opt ${state} ${chosen ? 'chosen' : ''}`} disabled={answers[qi] !== null} onClick={() => setAnswers(answers.map((a, k) => (k === qi ? oi : a)))}>{o}</button>;
              })}
            </div>
            {answers[qi] !== null && <p className={`ac-why ${answers[qi] === q.answer ? 'up' : 'down'}`}>{answers[qi] === q.answer ? 'Correct. ' : 'Not quite. '}<span className="dim">{q.why}</span></p>}
          </div>
        ))}
        {allAnswered && <div className="ac-done">{right === lesson.quiz.length ? 'Lesson complete, full marks.' : `Lesson complete: ${right} of ${lesson.quiz.length} right.`} {onNext ? 'On to the next one, or test it on a real chart.' : 'Course complete. Put it to work in the drills.'}</div>}
        {won.map((r) => <div key={r.name} className="ac-won">{r.look ? <LivePicture code={r.look(avatar)} alt="" draggable={false} /> : <Emblem id="trophy" />}<div><span>Reward unlocked</span><b>{r.name}</b><span>Put it on in Collection.</span></div></div>)}
      </div>
      <div className="ac-foot">
        <button className="btn small" disabled={!onPrev} onClick={onPrev}>‹ Previous</button>
        <button className="btn small" onClick={onDrills}>Try a chart drill</button>
        <button className="btn small" disabled={!onNext} onClick={onNext}>Next ›</button>
      </div>
    </article>
  );
}
