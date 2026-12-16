// 앱 뼈대: 하단 탭 4개(홈 / 릴스 / 퀴즈 / 내 기록) + 전체 화면 릴스 뷰어. 주소는 해시로 관리한다.
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type MouseEvent, type ReactNode } from 'react';
import { Icon, type IconName } from './components/Icon';
import { topicById } from './lib/content';
import { prefersReducedMotion } from './lib/motion';
import { isMeTab, parseHash, TAB_NAMES, type TabName } from './lib/router';
import { ReelsViewer, type ViewerRequest } from './reels/ReelsViewer';
import { getState, resetQuizDeck, setMeTab, setQuizMode, useAppState } from './store';
import { ExploreView } from './views/ExploreView';
import { HomeView } from './views/HomeView';
import { MeView } from './views/MeView';
import { QuizView } from './views/QuizView';
import { AuthModal } from './auth/AuthView';

const TABS: Record<TabName, { label: string; icon: IconName; View: () => ReactNode }> = {
  home: { label: '홈', icon: 'home', View: HomeView },
  explore: { label: '릴스', icon: 'reels', View: ExploreView },
  quiz: { label: '퀴즈', icon: 'quiz', View: QuizView },
  me: { label: '내 기록', icon: 'user', View: MeView },
};

function supportsTabBarRefraction(): boolean {
  // URL 구문은 WebKit도 받아들일 수 있지만 실제 굴절은 Chromium에서만 사용한다.
  const agent = navigator.userAgent;
  return /\b(?:Chrome|Chromium)\//.test(agent) && !/\b(?:iPhone|iPad|iPod|CriOS|EdgiOS)\b/.test(agent)
    && typeof CSS !== 'undefined' && CSS.supports('backdrop-filter', 'url(#hancut-tabbar-refraction)');
}

/** 배경 굴절과 선택 렌즈는 장식만 맡고 링크와 터치 영역은 고정한다. */
function LiquidGlassTabBar({ tab, inert, onTabClick }: {
  tab: TabName;
  inert: boolean;
  onTabClick: (event: MouseEvent<HTMLAnchorElement>, name: TabName) => void;
}) {
  const [refracts] = useState(supportsTabBarRefraction);
  return (
    <nav className="tabbar liquid-glass" id="tabbar" aria-label="주요 메뉴" inert={inert}
      data-refraction={refracts ? '' : undefined}
      style={{ '--tab-count': TAB_NAMES.length, '--tab-index': TAB_NAMES.indexOf(tab) } as CSSProperties}>
      {refracts && <svg className="tabbar-optics" aria-hidden="true" focusable="false" width="0" height="0">
        <defs>
          <filter id="hancut-tabbar-refraction" x="0%" y="0%" width="100%" height="100%" colorInterpolationFilters="sRGB">
            <feImage href="/ui/tabbar-displacement.png" width="100%" height="100%" preserveAspectRatio="none" result="lens" />
            <feDisplacementMap in="SourceGraphic" in2="lens" scale="26" xChannelSelector="R" yChannelSelector="G" />
          </filter>
        </defs>
      </svg>}
      {TAB_NAMES.map((name) => (
        <a key={name} className="tab" href={'#' + name} data-tab={name} aria-current={name === tab ? 'page' : undefined} onClick={(event) => onTabClick(event, name)}>
          <span data-icon={TABS[name].icon}><Icon name={TABS[name].icon} /></span>{TABS[name].label}
        </a>
      ))}
    </nav>
  );
}

type ScrollMode = 'top' | 'restore';

/** 처음 그릴 탭. 다른 탭 주소로 들어오면 홈 사진을 불러오지 않도록 첫 화면부터 그 탭으로 그린다. */
function initialTab(): TabName {
  let target = parseHash(location.hash, getState().concept);
  if (target.kind === 'redirect') target = parseHash(target.to, getState().concept);
  if (target.kind !== 'tab') return 'home';
  if (!target.known) history.replaceState(null, '', '#home'); // 모르는 주소는 그리기 전에 홈으로 정리한다.
  return target.tab;
}

export function App() {
  const { wallpaper, status, quiz } = useAppState();
  const [tab, setTab] = useState(initialTab);
  const [authMode, setAuthMode] = useState<'login' | 'signup' | null>(null);
  const [viewer, setViewer] = useState<ViewerRequest | null>(null);
  const [homePhoto, setHomePhoto] = useState<string>();
  const [, rerender] = useState(0);
  const viewRef = useRef<HTMLElement>(null);
  // 해시 변경 처리기에서 쓰는 최신 값. 탭별 스크롤 위치도 여기에 기억한다.
  const live = useRef({
    started: false, tab, viewerOpen: false, rendered: false,
    routesHandled: 0, nonce: 0, scrollTop: {} as Partial<Record<TabName, number>>,
    authOpen: false, authHasHistory: false,
  });
  const pending = useRef<{ scroll: ScrollMode; focusView: boolean } | null>(null);

  const route = useCallback(() => {
    const s = live.current;
    const target = parseHash(location.hash, getState().concept);
    if (target.kind === 'redirect') { location.replace(target.to); return; }
    s.routesHandled += 1;

    if (target.kind === 'topic') {
      s.authOpen = false;
      setAuthMode(null);
      if (!s.viewerOpen) s.scrollTop[s.tab] = window.scrollY;
      s.viewerOpen = true;
      s.nonce += 1;
      setViewer({ topic: topicById.get(target.topicId)!, page: target.page, scoped: target.scoped, nonce: s.nonce });
      return;
    }

    const next = target.tab;
    if (next === 'me' && (target.sub === 'login' || target.sub === 'signup')) {
      if (!s.authOpen) { s.authOpen = true; s.authHasHistory = s.rendered; }
      setAuthMode(target.sub);
      return;
    }
    s.authOpen = false;
    setAuthMode(null);
    if (!target.known) history.replaceState(null, '', '#home'); // 모르는 주소는 홈으로 정리한다.
    if (next === 'quiz') {
      // 다른 화면에서 틀린 문제로 들어올 때는 그사이 새로 틀린 문제까지 담아 목록을 다시 만든다.
      if (target.sub === 'review' && s.tab !== 'quiz') resetQuizDeck();
      setQuizMode(target.sub === 'review' ? 'review' : 'all');
    }
    if (next === 'me' && target.sub === 'marked') {
      setMeTab('saved');
      history.replaceState(null, '', '#me/saved');
    } else if (next === 'me' && isMeTab(target.sub)) setMeTab(target.sub);

    if (s.viewerOpen) {
      s.viewerOpen = false;
      pending.current = { scroll: next === s.tab ? 'restore' : 'top', focusView: true };
      setViewer(null);
    } else {
      if (s.rendered) s.scrollTop[s.tab] = window.scrollY;
      pending.current = { scroll: 'restore', focusView: false };
    }
    s.rendered = true;
    s.tab = next;
    setTab(next);
    rerender((count) => count + 1);
  }, []);

  useLayoutEffect(() => {
    if (!live.current.started) {
      live.current.started = true;
      route();
    }
    window.addEventListener('hashchange', route);
    return () => window.removeEventListener('hashchange', route);
  }, [route]);

  // 닫으면 들어오기 전 화면으로 돌아간다. 링크로 바로 들어온 경우에는 탭 화면으로 바꾼다.
  const closeViewer = useCallback(() => {
    if (live.current.routesHandled > 1) history.back();
    else location.replace('#' + live.current.tab);
  }, []);

  const closeAuth = useCallback(() => {
    if (live.current.authHasHistory) history.back();
    else location.replace('#me');
  }, []);

  // 화면 전환 뒤처리: 본문 표시 상태, 제목, 스크롤, 초점.
  useLayoutEffect(() => {
    document.body.classList.toggle('home-page', tab === 'home');
    document.body.classList.toggle('viewer-open', viewer !== null);
    if (tab === 'home') setHomePhoto(wallpaper.path);
    if (!viewer) document.title = (authMode ? '카카오 로그인' + ' · ' : tab === 'home' ? '' : TABS[tab].label + ' · ') + '한국사 한컷';
    const action = pending.current;
    if (!action) return;
    pending.current = null;
    window.scrollTo(0, action.scroll === 'top' ? 0 : live.current.scrollTop[tab] ?? 0);
    if (action.focusView) viewRef.current?.focus({ preventScroll: true });
  });

  useEffect(() => { document.documentElement.dataset.homeWallpaper = wallpaper.id; }, [wallpaper]);

  // 자정을 넘기거나 다른 탭에서 풀고 돌아왔을 때 오늘 기록을 다시 읽는다.
  useEffect(() => {
    const onVisible = () => {
      const s = live.current;
      if (document.visibilityState === 'visible' && !s.viewerOpen && (s.tab === 'home' || s.tab === 'me')) rerender((count) => count + 1);
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, []);

  // 지금 탭을 다시 누르면 맨 위로 올라간다.
  const onTabClick = (event: MouseEvent<HTMLAnchorElement>, name: TabName) => {
    if (name !== tab || location.hash !== '#' + name) return;
    event.preventDefault();
    window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? 'instant' : 'smooth' });
  };

  const { View } = TABS[tab];
  const viewerOpen = viewer !== null;
  const quizActive = tab === 'quiz' && Boolean(quiz.deck?.length) && quiz.index < (quiz.deck?.length ?? 0);
  return (
    <>
      <a className="skip" href="#view">본문으로 건너뛰기</a>
      <div className="shell">
        <div className="home-backdrop" id="home-backdrop" aria-hidden="true"
          style={{ '--home-tone-top': wallpaper.top, '--home-tone-bottom': wallpaper.bottom } as CSSProperties}>
          <img id="home-photo" src={homePhoto} alt="" fetchPriority="high" decoding="async" />
        </div>
        <main id="view" className={quizActive ? 'quiz-active' : undefined} tabIndex={-1} ref={viewRef} inert={viewerOpen}>
          <View />
        </main>
        {!quizActive && <LiquidGlassTabBar tab={tab} inert={viewerOpen} onTabClick={onTabClick} />}
      </div>
      <ReelsViewer request={viewer} onClose={closeViewer} />
      {authMode && <AuthModal onClose={closeAuth} />}
      <div className="sr-only" id="status" role="status">{status}</div>
    </>
  );
}
