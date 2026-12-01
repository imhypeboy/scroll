// 릴스 뷰어: 주제의 설명 장과 확인 퀴즈가 한 화면에 한 장씩 세로로 이어진다.
// 끝에 가까워지면 다음 주제를 덧붙이고, 마지막 주제 다음에는 첫 주제로 돌아가 끝없이 이어진다.
// 시대 안에서만 보기(scoped)로 열었으면 그 시대의 마지막 주제에서 멈춘다.
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type MouseEvent } from 'react';
import { flushSync } from 'react-dom';
import { Feedback, Options } from '../components/common';
import { Icon } from '../components/Icon';
import { cardCount, cardIds, eraKey, eraShort, nextTopicAfter, ownerOf, questionById, quizIds, topics } from '../lib/content';
import { prefersReducedMotion, reducedMotionQuery } from '../lib/motion';
import { cardDone, resumeIndex, topicDone, topicHref } from '../lib/progress';
import { announce, answerReel, getState, toggleSaved, useAppState, viewCard } from '../store';
import type { Topic } from '../types';

export interface ViewerRequest {
  topic: Topic;
  /** 1부터 세는 장 번호. 범위를 벗어나면 이어 볼 장으로 연다. */
  page: number;
  scoped: boolean;
  /** 같은 주소로 다시 열 때도 새로 시작하도록 매번 바뀌는 값. */
  nonce: number;
}

function LessonContent({ topic, index }: { topic: Topic; index: number }) {
  const [title, body] = topic.lessons[index];
  return (
    <>
      <p className="reel-label">개념</p>
      <h2>{title}</h2>
      {Array.isArray(body)
        ? (
          <dl className="reel-points">
            {body.map((point) => {
              const [label, detail] = point.split('｜');
              return <div key={point}><dt>{label}</dt><dd>{detail}</dd></div>;
            })}
          </dl>
        )
        : <div className="reel-text">{body.replace(/(요\.)\s+/g, '$1\n').split('\n').map((line, i) => <p key={i}>{line}</p>)}</div>}
    </>
  );
}

const THEME_COLOR = '#000000';

export function ReelsViewer({ request, onClose }: { request: ViewerRequest | null; onClose: () => void }) {
  const { concept, answers } = useAppState();
  const open = request !== null;
  const feedRef = useRef<HTMLDivElement>(null);
  const [cards, setCards] = useState<string[]>([]);
  const [active, setActive] = useState(-1);
  const [era, setEra] = useState<string | null>(null);
  /** 방금 답한 장의 위치. 해설 등장 효과를 준다. */
  const [revealed, setRevealed] = useState<number | null>(null);
  // 관찰자 콜백과 키보드 처리에서 최신 값을 읽기 위한 사본.
  const live = useRef({ cards: [] as string[], active: -1, nextTopic: 0, era: null as string | null, start: null as number | null });
  const observer = useRef<IntersectionObserver | null>(null);
  const bookmarkMotion = useRef<Animation | null>(null);

  const commitCards = (list: string[]) => { live.current.cards = list; setCards(list); };
  const setScope = (value: string | null) => { live.current.era = value; setEra(value); };
  const outsideEra = (topic: Topic) => live.current.era !== null && topic.era !== live.current.era;
  const viewerHref = (topic: Topic, page: number) => topicHref(getState().concept, topic, page) + (live.current.era ? '/era' : '');

  /** 다음 주제의 카드를 덧붙인 목록. 시대 밖이면 그대로 돌려준다. */
  function appendTopic(list: string[]) {
    const topic = topics[live.current.nextTopic % topics.length];
    if (outsideEra(topic)) return list;
    live.current.nextTopic += 1;
    return [...list, ...cardIds(topic)];
  }

  function moveReel(index: number, instant = false) {
    const slide = feedRef.current?.children[index] as HTMLElement | undefined;
    if (slide) feedRef.current!.scrollTo({ top: slide.offsetTop, behavior: instant || prefersReducedMotion() ? 'instant' : 'smooth' });
  }

  function activate(index: number) {
    const s = live.current;
    if (index === s.active || !s.cards[index]) return;
    const moved = s.active >= 0;
    bookmarkMotion.current?.cancel();
    s.active = index;
    setActive(index);
    const id = s.cards[index];
    const { topic, index: page } = ownerOf(id);
    viewCard(topic.id, id, moved);
    history.replaceState(null, '', viewerHref(topic, page));
    document.title = topic.title + ' · 한국사 한컷';
    announce(topic.title + ', ' + (page < topic.lessons.length ? topic.lessons[page][0] : '확인 퀴즈'));
    if (index >= s.cards.length - 3) commitCards(appendTopic(s.cards));
  }
  const activateRef = useRef(activate);
  activateRef.current = activate;

  // 열 때마다 처음부터 카드를 채운다.
  useLayoutEffect(() => {
    const s = live.current;
    s.active = -1;
    setActive(-1);
    setRevealed(null);
    if (!request) {
      commitCards([]);
      return;
    }
    const { topic, page, scoped } = request;
    s.start = Number.isInteger(page) && page >= 1 && page <= cardCount(topic) ? page - 1 : resumeIndex(getState().concept, topic);
    s.nextTopic = topics.indexOf(topic);
    setScope(scoped ? topic.era : null);
    commitCards(appendTopic(appendTopic([])));
    observer.current = new IntersectionObserver((entries) => {
      const entry = entries.find((item) => item.isIntersecting && item.intersectionRatio >= .6);
      if (entry) activateRef.current(Number((entry.target as HTMLElement).dataset.index));
    }, { root: feedRef.current, threshold: .6 });
    return () => {
      observer.current?.disconnect();
      observer.current = null;
    };
  }, [request]);

  // 새로 붙은 장을 관찰하고, 연 직후라면 시작 장으로 바로 이동한다.
  useLayoutEffect(() => {
    const feed = feedRef.current;
    if (!feed || !observer.current) return;
    for (const slide of feed.children) observer.current.observe(slide);
    const start = live.current.start;
    if (start !== null && cards.length) {
      live.current.start = null;
      moveReel(start, true);
      activate(start);
      feed.focus({ preventScroll: true });
    }
  }, [cards]); // eslint-disable-line react-hooks/exhaustive-deps

  // 열려 있는 동안의 브라우저 색, 키보드, 화면 크기 변화.
  useEffect(() => {
    if (!open) return;
    const themeMeta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    const appThemeColor = themeMeta?.content;
    if (themeMeta) themeMeta.content = THEME_COLOR;

    const onKey = (event: KeyboardEvent) => {
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.key === 'Escape') { event.preventDefault(); onClose(); return; }
      if ((event.target as Element | null)?.closest?.('button, a')) return;
      if (['ArrowDown', 'PageDown', ' '].includes(event.key)) { event.preventDefault(); moveReel(live.current.active + 1); }
      else if (['ArrowUp', 'PageUp'].includes(event.key)) { event.preventDefault(); moveReel(live.current.active - 1); }
    };
    // 화면 높이가 바뀌면(주소창 접힘, 회전) 보던 장에 다시 맞춘다.
    let resizeTimer: ReturnType<typeof setTimeout> | undefined;
    const onResize = () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => moveReel(live.current.active, true), 120);
    };
    const onMotionChange = ({ matches }: MediaQueryListEvent) => { if (matches) bookmarkMotion.current?.cancel(); };
    document.addEventListener('keydown', onKey);
    window.addEventListener('resize', onResize);
    reducedMotionQuery?.addEventListener('change', onMotionChange);
    return () => {
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', onResize);
      reducedMotionQuery?.removeEventListener('change', onMotionChange);
      clearTimeout(resizeTimer);
      bookmarkMotion.current?.cancel();
      if (themeMeta && appThemeColor) themeMeta.content = appThemeColor;
    };
  }, [open, onClose]); // eslint-disable-line react-hooks/exhaustive-deps

  const focusFeed = () => feedRef.current?.focus({ preventScroll: true });

  function chooseOption(index: number, id: string, choice: number) {
    let answered = false;
    flushSync(() => {
      answered = answerReel(questionById.get(id)!, choice);
      if (answered) setRevealed(index);
    });
    if (!answered) return;
    const feedback = feedRef.current?.children[index]?.querySelector<HTMLElement>('.feedback');
    feedback?.focus({ preventScroll: true });
    feedback?.scrollIntoView({ block: 'nearest' });
  }

  function goNext(index: number, id: string) {
    const { topic, index: page } = ownerOf(id);
    flushSync(() => {
      if (outsideEra(nextTopicAfter(topic))) {
        setScope(null);
        history.replaceState(null, '', viewerHref(topic, page));
      }
      if (!live.current.cards[index + 1]) commitCards(appendTopic(live.current.cards));
    });
    focusFeed();
    moveReel(index + 1);
  }

  function toggleSave(event: MouseEvent<HTMLButtonElement>) {
    const id = cards[active];
    if (!id) return;
    toggleSaved(id);
    const mark = event.currentTarget.querySelector('.icon');
    if (!prefersReducedMotion() && mark?.animate) {
      bookmarkMotion.current?.cancel();
      bookmarkMotion.current = mark.animate([
        { transform: 'scale(.85)' }, { transform: 'scale(1.12)', offset: .55 }, { transform: 'scale(1)' },
      ], { duration: 200, easing: 'ease-out' });
    }
  }

  /** 확인 퀴즈 아래의 "다음 주제 / 다음 시대 계속 보기 / 여기서 마치기". */
  function reelActions(id: string, index: number) {
    if (!quizIds.has(id)) return null;
    const next = nextTopicAfter(ownerOf(id).topic);
    const boundary = era !== null && next.era !== era;
    const answered = answers.has(id) || cardDone(concept, id);
    if (!answered && !boundary) return null;
    return (
      <div className="reel-actions">
        {boundary && !answered && <p>이 시대의 마지막 퀴즈예요.</p>}
        <button type="button" className="glass reel-action" onClick={() => goNext(index, id)}>
          <span>{boundary ? '다음 시대 계속 보기' : '다음 주제'} · {next.era}</span><Icon name="right" className="icon-sm" />
        </button>
        <button type="button" className="link-btn" onClick={onClose}>여기서 마치기</button>
      </div>
    );
  }

  // 상단 게이지와 하단 주제 표시.
  const activeId = cards[active];
  const owner = activeId ? ownerOf(activeId) : null;
  const total = owner ? cardCount(owner.topic) : 1;
  const position = owner ? owner.index + 1 : 0;
  const done = owner ? topicDone(concept, owner.topic) : false;
  const gaugeState = !owner ? '' : done ? '주제 완료' : quizIds.has(activeId) ? (cardDone(concept, activeId) ? '퀴즈 풀이 완료' : '확인 퀴즈') : '학습 중';

  return (
    <section className="reels" id="viewer" role="dialog" aria-modal="true" aria-label="개념 학습" hidden={!open}>
      <div className="reels-feed" id="reels-feed" ref={feedRef} tabIndex={0} aria-label="위아래로 넘기는 개념 카드">
        {cards.map((id, index) => {
          const { topic, index: page } = ownerOf(id);
          const isQuiz = page === topic.lessons.length;
          const item = isQuiz ? questionById.get(id)! : null;
          return (
            <article key={request?.nonce + '-' + index} className={'reel' + (isQuiz ? ' is-quiz' : '') + (revealed === index ? ' answer-revealed' : '')} data-era={eraKey(topic.era)} data-index={index}>
              <div className="reel-glow" aria-hidden="true" />
              <div className="reel-content">
                {item
                  ? (
                    <>
                      <p className="reel-label">확인 퀴즈</p>
                      <h2>{item.prompt}</h2>
                      <Options item={item} onChoose={(choice) => chooseOption(index, id, choice)} />
                      <Feedback item={item}>
                        <button type="button" className="link-btn" onClick={() => { moveReel(index - topic.lessons.length); focusFeed(); }}>개념 다시 보기</button>
                      </Feedback>
                    </>
                  )
                  : <LessonContent topic={topic} index={page} />}
                {reelActions(id, index)}
              </div>
            </article>
          );
        })}
      </div>
      <header className="reels-top">
        <div className="gauge glass">
          <span className={'gauge-track' + (done ? ' is-done' : '')} id="reels-gauge" role="progressbar" aria-label="이 주제의 카드 위치"
            aria-valuemin={0} aria-valuemax={total} aria-valuenow={position}
            aria-valuetext={owner ? owner.topic.title + ' · ' + position + '/' + total + '장' + (done ? ' · 주제 완료' : '') : undefined}>
            <span className="gauge-fill" id="gauge-fill" style={{ '--progress': position / total } as CSSProperties} />
          </span>
          <span className="gauge-label num"><span id="gauge-label">{owner ? position + '/' + total + '장' : ''}</span><span id="gauge-state">{gaugeState}</span></span>
        </div>
        <button type="button" className="glass-btn glass" id="reels-close" aria-label="닫기" data-icon="x" onClick={onClose}><Icon name="x" /></button>
      </header>
      <footer className="reels-bottom">
        <p className="reels-hint" id="reels-hint" hidden={concept.tip}><span data-icon="up"><Icon name="up" /></span>위로 밀어서 다음 장</p>
        <div className="reels-row">
          <div className="reels-topic glass" id="reels-topic" data-era={owner ? eraKey(owner.topic.era) : undefined}>
            <span className="reels-seal" id="reels-seal" aria-hidden="true">{owner ? eraShort(owner.topic.era) : ''}</span>
            <strong id="reels-title">{owner?.topic.title}</strong>
          </div>
          <button type="button" className="glass-btn glass" id="reels-save" aria-pressed={activeId ? concept.saved.includes(activeId) : false} aria-label="저장" data-icon="bookmark" onClick={toggleSave}>
            <Icon name="bookmark" />
          </button>
        </div>
      </footer>
    </section>
  );
}
