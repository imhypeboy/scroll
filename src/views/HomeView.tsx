import { useState, type CSSProperties } from 'react';
import { TopicRow } from '../components/common';
import { Icon } from '../components/Icon';
import { eraKey, eraShort, topicById, topicEras, topics } from '../lib/content';
import { pendingReview, resumeIndex, topicDone, topicHref, topicProgress } from '../lib/progress';
import { useAppState } from '../store';
import { prefersReducedMotion } from '../lib/motion';

export function HomeView() {
  const { concept, record } = useAppState();
  // 홈 주소로 들어왔을 때만 등장 효과를 준다(릴스 뷰어 아래에 깔릴 때는 주지 않는다).
  const [onHomeHash] = useState(() => ['', '#home'].includes(location.hash));
  const intro = onHomeHash && !prefersReducedMotion();

  const started = concept.seen.length > 0;
  const current = topicById.get(concept.topic) ?? topics[0];
  const at = topics.indexOf(current);
  const after = [...topics.slice(at + 1), ...topics.slice(0, at)].filter((topic) => !topicDone(concept, topic));
  const hero = started && topicDone(concept, current) && after.length ? after[0] : current;
  const upcoming = after.filter((topic) => topic !== hero).slice(0, 3);
  const heroIndex = resumeIndex(concept, hero);
  const heroStarted = topicProgress(concept, hero) > 0 && !topicDone(concept, hero);
  const missed = pendingReview(record).length;

  return (
    <div className="home-content">
      <header className="appbar">
        <h1 className="wordmark"><Icon name="palace" />한국사 한컷</h1>
        {missed > 0 && (
          <a className={'home-review' + (onHomeHash ? ' is-appearing' : '')} href="#quiz/review" aria-label={'오답 복습 ' + missed + '문제'}>
            <Icon name="retry" className="icon-sm" /><span>오답 복습</span><b className="num">{missed}</b>
          </a>
        )}
      </header>
      <nav className="home-eras" aria-label="시대별 진도">
        <h2>시대별 진도</h2>
        <ul className="rings">
          {topicEras.map((era) => {
            const list = topics.filter((topic) => topic.era === era);
            const done = list.filter((topic) => topicDone(concept, topic)).length;
            const next = list.find((topic) => !topicDone(concept, topic)) ?? list[0];
            const complete = done === list.length;
            return (
              <li key={era}>
                <a className={'ring' + (complete ? ' is-done' : '')} href={topicHref(concept, next)} data-era={eraKey(era)} aria-label={era + ', 주제 ' + list.length + '개 중 ' + done + '개 완료'}>
                  <span className="ring-disc" style={{ '--p': Math.round(done / list.length * 100) } as CSSProperties}>
                    <span className="ring-core">{eraShort(era)}</span>
                  </span>
                  <span className="ring-label num">{complete ? '완료' : done + '/' + list.length}</span>
                </a>
              </li>
            );
          })}
        </ul>
      </nav>
      <div className="home-spacer" aria-hidden="true" />
      <a className={'resume home-glass' + (intro ? ' home-intro' : '')} href={topicHref(concept, hero, heroIndex)} data-era={eraKey(hero.era)}>
        <span className="resume-kicker">{hero.era}{heroStarted ? ' · ' + (heroIndex + 1) + '번째 장' : ''}</span>
        <strong className="resume-title">{hero.title}</strong>
        <span className="resume-cta"><span>{heroStarted ? '개념 이어보기' : started ? '다음 주제 시작' : '개념 공부 시작'}</span><Icon name="arrow" className="icon-sm" /></span>
      </a>
      {upcoming.length > 0 && (
        <section className="home-extra home-glass">
          <div className="section-head">
            <h2>다음에 볼 주제</h2>
            <a href="#explore">전체 {topics.length}개<Icon name="right" className="icon-sm" /></a>
          </div>
          <ul className="rows">{upcoming.map((topic) => <TopicRow key={topic.id} topic={topic} />)}</ul>
        </section>
      )}
    </div>
  );
}
