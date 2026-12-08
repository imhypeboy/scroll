import { useEffect, useState, type CSSProperties } from 'react';
import { flushSync } from 'react-dom';
import { Empty, EraChips, Feedback, Options, focusIn } from '../components/common';
import { Icon } from '../components/Icon';
import { ALL_ERAS, GOAL, byEraOrder, eraKey, examOriginal, examSourceLinks } from '../lib/content';
import { prefersReducedMotion } from '../lib/motion';
import { missCount, pendingReview } from '../lib/progress';
import { isUnlocked, wallpaperProgress, wallpapersByEra } from '../lib/wallpapers';
import {
  answerQuiz, buildDeck, forgetAnswers, markRewardShown, moveQuiz, nextQuizSet, restartQuiz,
  setQuizEra, setQuizMode, useAppState, type QuizMode, type QuizState,
} from '../store';
import type { Question } from '../types';

function ExamPaper({ item }: { item: Question }) {
  const label = '제' + item.round + '회 ' + item.number + '번 문제 원문';
  return (
    <figure className="exam-paper">
      <a className="exam-viewer" href={item.image} target="_blank" rel="noopener noreferrer" aria-label={label + ' 확대'}>
        <img src={item.image} width={item.width} height={item.height} alt={label} decoding="async" />
      </a>
      <figcaption><a href={item.image} target="_blank" rel="noopener noreferrer">문제 이미지 확대</a></figcaption>
    </figure>
  );
}

/** 세트를 마친 뒤 보여 주는 홈 배경 보상. 새로 열었으면 축하, 아니면 가장 가까운 다음 배경을 알려 준다. */
function QuizReward({ quiz, deck }: { quiz: QuizState; deck: Question[] }) {
  const record = useAppState((state) => state.record);
  // 등장 효과는 세트마다 처음 한 번만.
  const [appearing] = useState(() => !quiz.rewardShown);
  const earned = quiz.earned.length > 0;
  useEffect(() => { if (earned) markRewardShown(); }, [earned]);

  if (earned) {
    return (
      <aside className={'quiz-reward is-earned' + (appearing ? ' is-appearing' : '')} tabIndex={-1} aria-labelledby="quiz-reward-title">
        <div><strong id="quiz-reward-title">새 홈 배경을 열었어요</strong><p>{quiz.earned.map((wallpaper) => wallpaper.title).join(' · ')}</p></div>
        <a className="btn btn-ghost" href="#me/backgrounds">배경 보기</a>
      </aside>
    );
  }
  const progress = wallpaperProgress(record);
  const remaining = (era: string, required = 0) => required - (progress.get(era) ?? 0);
  const upcoming = [...new Set(deck.map((item) => item.era))]
    .flatMap((era) => (wallpapersByEra.get(era) ?? []).filter((wallpaper) => !isUnlocked(wallpaper, progress)))
    .sort((a, b) => remaining(a.era!, a.required) - remaining(b.era!, b.required));
  const next = upcoming[0];
  if (!next) return null;
  return (
    <aside className="quiz-reward">
      <div><strong>{next.title}</strong><p>{next.era} 기출 {remaining(next.era!, next.required)}문제를 더 풀면 열려요.</p></div>
      <a className="btn btn-ghost" href="#me/backgrounds">배경 보기</a>
    </aside>
  );
}

export function QuizView() {
  const { quiz, record, answers } = useAppState();
  const { deck, index, mode } = quiz;
  // 이전 문제에서 진행 막대가 이어서 차오르도록 직전 비율을 기억한다.
  const [progressFrom, setProgressFrom] = useState<number | null>(null);
  // 방금 답한 문항에만 해설 등장 효과를 준다.
  const [revealed, setRevealed] = useState<string | null>(null);

  useEffect(() => { if (!deck) buildDeck(); }, [deck]);
  if (!deck) return null;

  const reviewing = mode === 'review';
  const missed = pendingReview(record).length;
  const eraItems = reviewing ? quiz.pool.concat(pendingReview(record)) : examOriginal;
  const eras = [...new Set([quiz.era, ...eraItems.map((item) => item.era)])].filter((era) => era !== ALL_ERAS).sort(byEraOrder);

  /** 상태를 바꾸고 화면을 그린 뒤 맨 위로 올려 초점을 옮긴다. */
  const run = (action: () => void, focus: string, toTop = true) => {
    flushSync(() => { setProgressFrom(null); setRevealed(null); action(); });
    if (toTop) window.scrollTo(0, 0);
    focusIn(focus);
  };

  const selectMode = (next: QuizMode) => {
    run(() => setQuizMode(next), '[data-quiz-mode][aria-pressed="true"]');
    history.replaceState(null, '', next === 'review' ? '#quiz/review' : '#quiz');
  };

  const move = (delta: number) => {
    const fill = document.querySelector('.quiz-progress > span');
    const previous = fill && !prefersReducedMotion()
      ? fill.getBoundingClientRect().width / fill.parentElement!.getBoundingClientRect().width
      : null;
    flushSync(() => { setRevealed(null); setProgressFrom(Number.isFinite(previous) ? previous : null); moveQuiz(delta); });
    window.scrollTo(0, 0);
    const view = document.getElementById('view')!;
    focusIn(view.querySelector('.quiz-reward.is-earned') ? '.quiz-reward.is-earned' : view.querySelector('.quiz-progress') ? '.q-prompt' : '.empty h2');
  };

  const choose = (item: Question, choice: number) => {
    let answered = false;
    flushSync(() => { answered = answerQuiz(item, choice); if (answered) setRevealed(item.id); });
    if (answered) focusIn('.feedback');
  };

  let body;
  if (!deck.length) {
    body = reviewing && quiz.era === ALL_ERAS
      ? <Empty icon="check" title="복습할 문제가 없어요" text="새로 틀린 문제는 여기에 모여요.">
          <button type="button" className="btn btn-primary" onClick={() => selectMode('all')}>심화 문제 풀기</button>
        </Empty>
      : <Empty icon="compass" title="이 시대의 문제가 없어요" text="다른 시대를 고르거나 전체를 봐 주세요.">
          <button type="button" className="btn btn-ghost" onClick={() => run(() => setQuizEra(ALL_ERAS), '.chip[aria-pressed="true"]', false)}>전체 보기</button>
        </Empty>;
  } else if (index >= deck.length) {
    const resolved = deck.filter((item) => record.reviewed[item.id]).length;
    const answered = deck.filter((item) => answers.has(item.id)).length;
    const correct = deck.filter((item) => answers.get(item.id) === item.correct).length;
    const hasNext = !reviewing && quiz.offset + GOAL < quiz.pool.length;
    body = (
      <>
        <Empty icon="check" title={reviewing ? '이번 복습을 마쳤어요' : '이번 세트 완료'}
          text={reviewing ? '이번에 ' + resolved + '문제를 복습 완료했어요.' : '정답 ' + correct + '개 · 오답 ' + (answered - correct) + '개 · 건너뜀 ' + (deck.length - answered) + '개'}>
          {hasNext
            ? <button type="button" className="btn btn-primary" onClick={() => run(nextQuizSet, '.q-prompt')}>다음 세트 풀기</button>
            : (!reviewing || missed > 0) && <button type="button" className="btn btn-primary" onClick={() => run(restartQuiz, '.q-prompt')}>{reviewing ? '남은 문제 다시 풀기' : '다시 풀기'}</button>}
          <a className="btn btn-ghost" href={reviewing ? '#me/missed' : '#me'}>내 기록 보기</a>
        </Empty>
        {!reviewing && <QuizReward key={quiz.offset} quiz={quiz} deck={deck} />}
      </>
    );
  } else {
    const item = deck[index];
    const misses = missCount(record, item.id);
    const progressStyle = { '--progress': (index + 1) / deck.length, ...(progressFrom !== null && { '--previous-progress': progressFrom }) } as CSSProperties;
    body = (
      <>
        <div className="bar is-thin quiz-progress" role="progressbar" aria-label="현재 문제 위치" aria-valuemin={1} aria-valuemax={deck.length} aria-valuenow={index + 1}>
          <span key={index} className={progressFrom !== null ? 'is-updating' : undefined} style={progressStyle} />
        </div>
        <article key={item.id} className={'question' + (revealed === item.id ? ' answer-revealed' : '')} data-era={eraKey(item.era)} data-question={item.id}>
          <p className="q-meta">
            <span className="era-dot" aria-hidden="true" />{item.era}
            {item.original ? ' · ' + item.points + '점' : item.round ? '' : ' · ' + item.topic}
            {misses > 0 && <span className="q-miss num">{misses}회 틀림</span>}
          </p>
          <h2 className="q-prompt" tabIndex={-1}>{item.prompt}</h2>
          {item.original ? <ExamPaper item={item} />
            : item.round ? (item.clue && <div className="q-stimulus">{item.clue}</div>)
            : <p className="q-clue"><b>단서</b>{item.clue}</p>}
          <Options item={item} onChoose={(choice) => choose(item, choice)} />
          <Feedback item={item}>
            {item.topicId && <a className="link-btn" href={'#topic/' + item.topicId + '/1'}>개념 다시 보기</a>}
            <button type="button" className="link-btn" onClick={() => run(() => forgetAnswers([item.id]), '.option', false)}>다시 풀기</button>
          </Feedback>
          {item.round && (
            <a className="q-source" href={examSourceLinks[item.round]} target="_blank" rel="noopener noreferrer">
              국사편찬위원회 · 제{item.round}회 공식 자료<Icon name="right" className="icon-sm" />
            </a>
          )}
          {reviewing && record.reviewed[item.id] && <p className="review-done"><Icon name="check" className="icon-sm" />복습 완료</p>}
        </article>
        <nav className="quiz-actions" aria-label="문제 이동">
          <a className="quiz-exit" href="#home" aria-label="학습 나가기">나가기</a>
          <button type="button" className="btn btn-ghost btn-icon" aria-label="이전 문제" disabled={index === 0} onClick={() => move(-1)}><Icon name="left" /></button>
          {/* 답을 고르기 전의 '다음'은 건너뛰기라서 조용한 버튼으로 두고, 답한 뒤에 채운 버튼으로 바꾼다. */}
          <button type="button" className={'btn btn-grow ' + (answers.has(item.id) ? 'btn-primary' : 'btn-ghost')} onClick={() => move(1)}>
            {index === deck.length - 1 ? '마무리' : answers.has(item.id) ? '다음 문제' : '건너뛰기'}<Icon name="right" className="icon-sm" />
          </button>
        </nav>
      </>
    );
  }

  return (
    <>
      <header className="page-head">
        <h1>퀴즈</h1>
        {deck.length > 0 && index < deck.length && <span className="num">{index + 1} / {deck.length}</span>}
      </header>
      <div className="segmented" role="group" aria-label="문제 범위">
        <button type="button" data-quiz-mode="all" aria-pressed={mode === 'all'} onClick={() => selectMode('all')}>심화 기출<span className="num">{examOriginal.length}</span></button>
        <button type="button" data-quiz-mode="review" aria-pressed={mode === 'review'} onClick={() => selectMode('review')}>틀린 문제<span className="num">{missed}</span></button>
      </div>
      {eras.length > 0 && <EraChips eras={eras} selected={quiz.era} label="시대 선택" onSelect={(era) => run(() => setQuizEra(era), '.chip[aria-pressed="true"]', false)} />}
      {body}
    </>
  );
}
