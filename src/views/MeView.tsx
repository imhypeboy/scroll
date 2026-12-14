import { flushSync } from 'react-dom';
import { trackingEnabled } from '../analytics';
import { Empty, GoalCard, focusIn } from '../components/common';
import { Icon } from '../components/Icon';
import { eraKey, eraShort, ownerOf, topics } from '../lib/content';
import { missCount, missedQuestions, pendingReview, solvedIds, streakDays, topicDone, topicHref } from '../lib/progress';
import { ME_TABS, type MeTab } from '../lib/router';
import { defaultWallpaper, isUnlocked, wallpaperProgress, wallpapersByEra } from '../lib/wallpapers';
import { selectWallpaper, setMeTab, useAppState } from '../store';
import type { Wallpaper } from '../types';
import { AccountCard } from '../auth/AuthView';

const LABELS: Record<MeTab, string> = { saved: '저장', missed: '틀린 문제', backgrounds: '홈 배경' };

function Wallpapers() {
  const { record, wallpaper: active } = useAppState();
  const progress = wallpaperProgress(record);
  const tile = (wallpaper: Wallpaper) => {
    const unlocked = isUnlocked(wallpaper, progress);
    const selected = active === wallpaper;
    const details = (
      <>
        <img src={wallpaper.thumb} alt="" loading="lazy" decoding="async" />
        <span className="wallpaper-text">
          <strong>{wallpaper.title}</strong>
          <span className="wallpaper-state">
            {unlocked && <Icon name="check" className="icon-sm wallpaper-check" />}
            <span>{selected ? '사용 중' : unlocked ? '홈에 적용' : '잠김 · ' + (progress.get(wallpaper.era!) ?? 0) + '/' + wallpaper.required + '문제'}</span>
          </span>
        </span>
      </>
    );
    return (
      <li key={wallpaper.id}>
        {unlocked
          ? <button className="wallpaper-tile" type="button" aria-pressed={selected} onClick={() => selectWallpaper(wallpaper.id)}>{details}</button>
          : <div className="wallpaper-tile is-locked">{details}</div>}
      </li>
    );
  };
  return (
    <div className="wallpapers">
      <p className="wallpaper-help">같은 시대의 기출 5문제를 풀면 첫 배경이 열려요. 문제마다 한 번만 세어요.</p>
      {[['기본 배경', [defaultWallpaper]] as const, ...wallpapersByEra].map(([era, list]) => (
        <section key={era}><h2>{era}</h2><ul className="wallpaper-grid">{list.map(tile)}</ul></section>
      ))}
    </div>
  );
}

function SavedList({ saved }: { saved: string[] }) {
  const concept = useAppState((state) => state.concept);
  if (!saved.length) {
    return (
      <Empty icon="bookmark" title="저장한 카드가 없어요" text="읽다가 다시 보고 싶은 장에서 저장을 눌러 보세요.">
        <a className="btn btn-primary" href="#explore">주제 보러 가기</a>
      </Empty>
    );
  }
  return (
    <ul className="rows">
      {saved.map((id) => {
        const { topic, index } = ownerOf(id);
        const title = index < topic.lessons.length ? topic.lessons[index][0] : '확인 퀴즈 · ' + topic.quiz[0];
        return (
          <li key={id}>
            <a className="row" href={topicHref(concept, topic, index)} data-era={eraKey(topic.era)}>
              <span className="era-badge" aria-hidden="true">{eraShort(topic.era)}</span>
              <span className="row-main"><strong>{title}</strong><span>{topic.title}</span></span>
              <span className="row-meta"><Icon name="right" className="icon-sm" /></span>
            </a>
          </li>
        );
      })}
    </ul>
  );
}

function MissedList() {
  const record = useAppState((state) => state.record);
  const missed = missedQuestions(record);
  if (!missed.length) {
    return (
      <Empty icon="check" title="틀린 문제가 없어요" text="문제를 풀다 틀리면 여기에 모여요.">
        <a className="btn btn-primary" href="#quiz">문제 풀러 가기</a>
      </Empty>
    );
  }
  return (
    <>
      {pendingReview(record).length > 0 && (
        <div className="me-cta"><a className="btn btn-ghost btn-grow" href="#quiz/review"><Icon name="retry" className="icon-sm" />틀린 문제 다시 풀기</a></div>
      )}
      <ul className="rows">
        {missed.map((item) => (
          <li key={item.id}>
            <div className="row" data-era={eraKey(item.era)}>
              <span className="era-badge" aria-hidden="true">{eraShort(item.era)}</span>
              <span className="row-main"><strong>{item.prompt}</strong><span>{item.topic} · {missCount(record, item.id)}회 틀림</span></span>
              {record.reviewed[item.id]
                ? <span className="row-meta is-done">복습 완료</span>
                : <span className="row-meta is-bad">복습 대기</span>}
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}

export function MeView() {
  const { concept, record, meTab } = useAppState();
  const counts: Partial<Record<MeTab, number>> = { saved: concept.saved.length, missed: missedQuestions(record).length };
  const stats: [string | number, string][] = [
    [streakDays(record) + '일', '연속 학습'],
    [solvedIds(record).size, '푼 문제'],
    [topics.filter((topic) => topicDone(concept, topic)).length + '/' + topics.length, '완료한 주제'],
  ];

  const selectTab = (tab: MeTab) => {
    flushSync(() => setMeTab(tab));
    history.replaceState(null, '', '#me/' + tab);
    focusIn('[data-me-tab][aria-pressed="true"]');
  };

  return (
    <>
      <header className="page-head"><h1>내 기록</h1></header>
      <AccountCard />
      <section className="study-overview" aria-label="학습 현황">
      <dl className="stats">
        {stats.map(([value, label]) => (
          <div className="stat" key={label}>
            <dt className="sr-only">{label}</dt>
            <dd><strong className="num">{value}</strong><span aria-hidden="true">{label}</span></dd>
          </div>
        ))}
      </dl>
      <GoalCard />
      </section>
      <div className="segmented me-tabs" role="group" aria-label="내 기록 분류">
        {ME_TABS.map((tab) => (
          <button key={tab} type="button" data-me-tab={tab} aria-pressed={tab === meTab} onClick={() => selectTab(tab)}>
            {LABELS[tab]}{counts[tab] !== undefined && <span className="num">{counts[tab]}</span>}
          </button>
        ))}
      </div>
      {meTab === 'backgrounds' ? <Wallpapers /> : meTab === 'saved' ? <SavedList saved={concept.saved} /> : <MissedList />}
      <footer className="service-info">
        <p>© 2026 한국사 한컷. All rights reserved.</p>
        <details>
          <summary>개인정보·저작권</summary>
          <p>로그인하면 저장 카드·학습 진도·풀이 기록·배경 설정을 계정에 보관하고 기기 간 동기화합니다. 비회원 기록은 이 기기에 따로 저장되며 계정에 합쳐지지 않습니다. 운영 오류 확인을 위해 계정 ID와 오류 종류·처리 시간을 기록합니다.</p>
          {trackingEnabled && <p>서비스 개선을 위해 익명 학습 이벤트를 수집합니다.</p>}
          <p>자체 제작한 디자인·콘텐츠·코드의 무단 복제·재배포를 금지합니다. 기출 등 외부 자료의 권리는 원저작자에게 있습니다.</p>
        </details>
      </footer>
    </>
  );
}
