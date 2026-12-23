import { Fragment, useEffect, useMemo, useState } from 'react';
import { BasicsView } from '../screens/Academy';
import { COURSE, figureCandles, type Lesson } from './course';
import { CandleChart } from './CandleChart';
import { DrillsView } from './Drills';
import { drillAccuracy, loadAcademy, saveAcademy, type AcademyProgress } from '../state/academy';
import { SubNav } from '../components/SubNav';
import { pct } from '../format';
import { emitAudio } from '../audio/hooks';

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
export function AcademyScreen(props: { onPlay: () => void; onPersonal: () => void; historicalPackId: string | null; reducedMotion: boolean; initialTab?: Tab; initialLesson?: string }) {
  const [tab, setTab] = useState<Tab>(props.initialTab ?? 'course');
  const [prog, setProgState] = useState<AcademyProgress>(loadAcademy);
  const setProg = (a: AcademyProgress) => { setProgState(a); saveAcademy(a); };
  const [lessonId, setLessonId] = useState<string>(props.initialLesson ?? COURSE.find((l) => !prog.lessons[l.id])?.id ?? COURSE[0].id);
  const done = COURSE.filter((l) => prog.lessons[l.id]).length;
  const quizTotal = COURSE.reduce((a, l) => a + l.quiz.length, 0);
  const quizRight = Object.values(prog.quiz).reduce((a, b) => a + b, 0);
  const acc = drillAccuracy(prog);
  const openLesson = (id: string) => { setLessonId(id); setTab('course'); };
  return (
    <>
    <SubNav label="Academy" active={tab} onPick={setTab} tabs={[{ id: 'course', label: 'Lessons' }, { id: 'drills', label: 'Chart drills' }, { id: 'basics', label: 'How NULL works' }]}>
      <button onClick={props.onPersonal}>Practise alone</button>
    </SubNav>
    <div className="page academy wide" data-testid="academy">
      <header className="ac-top">
        <div><h1>{tab === 'course' ? 'When to buy and when to sell' : tab === 'drills' ? 'Chart drills' : 'How NULL works'}</h1>
          <p>{tab === 'course' ? 'Twelve short lessons, each with a chart and a quick quiz.' : tab === 'drills' ? 'Read a chart, make the call, then see what happened.' : 'The rules, costs and scoring behind every match.'}</p></div>
        <dl>
          <div className="wide"><dt>Lessons</dt><dd>{done} of {COURSE.length}</dd><span className="ss-bar"><i style={{ width: `${(done / COURSE.length) * 100}%` }} /></span></div>
          <div><dt>Quiz answers</dt><dd>{quizRight} of {quizTotal}</dd></div>
          <div><dt>Drills played</dt><dd>{prog.drills.played}</dd></div>
          <div><dt>Good calls</dt><dd>{acc === null ? 'None yet' : pct(acc, 0)}</dd></div>
          <div><dt>Best streak</dt><dd>{prog.drills.bestStreak}</dd></div>
        </dl>
      </header>
      {tab === 'course' && <CourseView lessonId={lessonId} setLessonId={setLessonId} prog={prog} setProg={setProg} reducedMotion={props.reducedMotion} onDrills={() => setTab('drills')} />}
      {tab === 'drills' && <DrillsView prog={prog} setProg={setProg} historicalPackId={props.historicalPackId} reducedMotion={props.reducedMotion} openLesson={(title) => { const l = COURSE.find((x) => x.title.startsWith(title)); if (l) openLesson(l.id); }} />}
      {tab === 'basics' && <BasicsView />}
    </div>
    </>
  );
}

function CourseView({ lessonId, setLessonId, prog, setProg, reducedMotion, onDrills }: { lessonId: string; setLessonId: (id: string) => void; prog: AcademyProgress; setProg: (a: AcademyProgress) => void; reducedMotion: boolean; onDrills: () => void }) {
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
      <LessonView key={lesson.id} lesson={lesson} n={idx + 1} prog={prog} setProg={setProg} reducedMotion={reducedMotion}
        onPrev={idx > 0 ? () => setLessonId(COURSE[idx - 1].id) : undefined}
        onNext={idx < COURSE.length - 1 ? () => setLessonId(COURSE[idx + 1].id) : undefined} onDrills={onDrills} />
    </div>
  );
}

function LessonView({ lesson, n, prog, setProg, reducedMotion, onPrev, onNext, onDrills }: { lesson: Lesson; n: number; prog: AcademyProgress; setProg: (a: AcademyProgress) => void; reducedMotion: boolean; onPrev?: () => void; onNext?: () => void; onDrills: () => void }) {
  const candles = useMemo(() => (lesson.figure ? figureCandles(lesson.figure) : null), [lesson]);
  const [answers, setAnswers] = useState<Array<number | null>>(lesson.quiz.map(() => null));
  const allAnswered = answers.every((a) => a !== null);
  const right = answers.filter((a, i) => a === lesson.quiz[i].answer).length;
  useEffect(() => {
    if (!allAnswered) return;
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
      </div>
      <div className="ac-foot">
        <button className="btn small" disabled={!onPrev} onClick={onPrev}>‹ Previous</button>
        <button className="btn small" onClick={onDrills}>Try a chart drill</button>
        <button className="btn small" disabled={!onNext} onClick={onNext}>Next ›</button>
      </div>
    </article>
  );
}
