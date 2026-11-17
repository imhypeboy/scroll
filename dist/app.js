// 한국사 한컷 화면 로직. 콘텐츠는 curriculum.js(historyCurriculum)와 questions.js(questions)에서 온다.
// 화면: 홈 / 릴스 / 퀴즈 / 내 기록(하단 탭) + 세로로 넘기는 릴스 뷰어(전체 화면).
(() => {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const esc = (text) => String(text).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));

  const ICONS = {
    home: '<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
    reels: '<rect x="3" y="3" width="18" height="18" rx="5"/><path d="m10 8 6 4-6 4z"/>',
    quiz: '<rect x="3.5" y="3.5" width="17" height="17" rx="4"/><path d="m8.5 12 2.5 2.5 4.5-5"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
    palace: '<path d="M3 11h18M5 11v9m14-9v9M3 20h18M9 20v-6h6v6M3 10c4-1 7-3 9-7 2 4 5 6 9 7"/>',
    up: '<path d="m6 15 6-6 6 6"/>',
    bookmark: '<path d="M6 3h12a1 1 0 0 1 1 1v17l-7-4.5L5 21V4a1 1 0 0 1 1-1z"/>',
    left: '<path d="m15 6-6 6 6 6"/>',
    right: '<path d="m9 6 6 6-6 6"/>',
    arrow: '<path d="M5 12h14m-6-6 6 6-6 6"/>',
    x: '<path d="M6 6l12 12M18 6 6 18"/>',
    check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
    retry: '<path d="M4 12a8 8 0 1 0 2.6-5.9M4 4v4.5h4.5"/>',
  };
  const icon = (name, cls) => '<svg class="icon' + (cls ? ' ' + cls : '') + '" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' + ICONS[name] + '</svg>';
  document.querySelectorAll('[data-icon]').forEach((slot) => { slot.insertAdjacentHTML('afterbegin', icon(slot.dataset.icon)); });

  // ───────── 콘텐츠 ─────────
  const GOAL = 5;
  const topics = historyCurriculum;
  const topicById = new Map(topics.map((topic) => [topic.id, topic]));
  // 시대 → [색 키, 두 글자 약칭]. 표시 순서는 연대순이다.
  const ERAS = {
    '선사·여러 나라': ['prehistory', '선사'], '고대': ['ancient', '고대'], '남북국': ['northsouth', '남북'],
    '고려': ['goryeo', '고려'], '조선': ['joseon', '조선'], '개화기': ['opening', '개화'],
    '일제강점기': ['colonial', '일제'], '대한민국': ['modern', '현대'], '근현대': ['recent', '근현'], '시대 종합': ['etc', '종합'],
  };
  const ERA_ORDER = Object.keys(ERAS);
  const eraKey = (era) => ERAS[era]?.[0] ?? 'etc';
  const eraShort = (era) => ERAS[era]?.[1] ?? era.slice(0, 2);
  const byEraOrder = (a, b) => ERA_ORDER.indexOf(a) - ERA_ORDER.indexOf(b);
  const topicEras = [...new Set(topics.map((topic) => topic.era))].sort(byEraOrder);

  const quizId = (topic) => topic.id + '-quiz';
  const cardIds = (topic) => [...topic.lessons.map((_, index) => topic.id + '-lesson-' + (index + 1)), quizId(topic)];
  const cardOwner = new Map(topics.flatMap((topic) => cardIds(topic).map((id, index) => [id, { topic, index }])));
  const quizIds = new Set(topics.map(quizId));

  const conceptQuestions = topics.map((topic) => ({
    id: quizId(topic), era: topic.era, theme: '개념 확인', topic: topic.title, prompt: topic.quiz[0], clue: topic.summary,
    options: topic.quiz[1], correct: topic.quiz[2], explanation: topic.quiz[3], topicId: topic.id,
  }));
  const allQuestions = [...examOriginal, ...examPractice, ...questions, ...conceptQuestions];
  const questionById = new Map(allQuestions.map((item) => [item.id, item]));

  // ───────── 저장 (기존 키와 형식을 그대로 쓴다) ─────────
  const conceptKey = 'history-cafe-concepts-v1';
  const state = { version: 1, era: '전체', topic: topics[0].id, last: {}, saved: [], seen: [], attempts: {}, tip: false };
  try {
    const stored = JSON.parse(localStorage.getItem(conceptKey));
    if (stored?.version === 1) {
      if (topicEras.includes(stored.era)) state.era = stored.era;
      if (topicById.has(stored.topic)) state.topic = stored.topic;
      for (const field of ['saved', 'seen']) {
        if (Array.isArray(stored[field])) state[field] = [...new Set(stored[field].filter((id) => cardOwner.has(id)))];
      }
      if (Array.isArray(stored.marked)) {
        state.saved = [...new Set([...state.saved, ...stored.marked.filter((id) => cardOwner.has(id))])];
      }
      for (const topic of topics) {
        const last = stored.last?.[topic.id];
        if (cardOwner.get(last)?.topic === topic) state.last[topic.id] = last;
      }
      for (const id of quizIds) {
        const count = stored.attempts?.[id];
        if (Number.isSafeInteger(count) && count >= 0) state.attempts[id] = count;
      }
      state.tip = stored.tip === true;
    }
  } catch { /* 저장소를 쓸 수 없어도 이번 방문은 그대로 동작한다. */ }

  const recordKey = 'history-cafe-study-v1';
  let record = { missed: {}, days: {}, reviewed: {} };
  try {
    const stored = JSON.parse(localStorage.getItem(recordKey));
    if (stored && typeof stored.missed === 'object' && typeof stored.days === 'object' && stored.missed && stored.days) {
      record = { missed: stored.missed, days: stored.days, reviewed: {} };
      for (const { id } of allQuestions) {
        if (stored.reviewed?.[id] === true) record.reviewed[id] = true;
      }
    }
  } catch { /* 위와 같다. */ }

  const announce = (message) => { $('status').textContent = message; };
  function persist() {
    try { localStorage.setItem(conceptKey, JSON.stringify(state)); }
    catch { announce('이번 방문 중에만 기록이 유지돼요. 브라우저 저장 공간을 확인해 주세요.'); }
  }
  function saveRecord() {
    try { localStorage.setItem(recordKey, JSON.stringify(record)); } catch { /* 이번 방문의 학습은 계속된다. */ }
  }

  // ───────── 화면 모드 ─────────
  // 기본은 다크이고, 사용자가 고른 화면 모드는 저장한다.
  const themeKey = 'history-cafe-theme-v1';
  const systemDark = matchMedia('(prefers-color-scheme: dark)');
  const themeMeta = document.querySelector('meta[name="theme-color"]');
  let themeChoice = 'dark';
  try {
    const stored = localStorage.getItem(themeKey);
    if (['light', 'dark', 'system'].includes(stored)) themeChoice = stored;
  } catch { /* 기본 다크 모드를 사용한다. */ }
  const isDark = () => themeChoice === 'dark' || (themeChoice === 'system' && systemDark.matches);
  function applyTheme() {
    document.documentElement.dataset.theme = isDark() ? 'dark' : 'light';
    themeMeta.content = reels.open ? '#000000' : isDark() ? '#121110' : '#ffffff';
  }
  function setTheme(choice) {
    themeChoice = choice;
    try {
      localStorage.setItem(themeKey, choice);
    } catch { /* 이번 방문에만 적용된다. */ }
    applyTheme();
  }
  systemDark.addEventListener('change', applyTheme);

  // ───────── 진도 계산 ─────────
  const dayFormat = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' });
  const solvedOn = (day) => (Array.isArray(record.days[day]) ? record.days[day] : []);
  const todayCount = () => solvedOn(dayFormat.format(new Date())).length;
  const solvedIds = () => new Set(Object.keys(record.days).flatMap(solvedOn));
  const solvedTotal = () => solvedIds().size;
  const missCount = (id) => (Number.isFinite(record.missed[id]) ? record.missed[id] : 0);
  const missedQuestions = () => allQuestions.filter((item) => missCount(item.id) >= 1).sort((a, b) => missCount(b.id) - missCount(a.id));
  const pendingReview = () => missedQuestions().filter((item) => !record.reviewed[item.id]);
  function streakDays() {
    let time = Date.now();
    if (!solvedOn(dayFormat.format(time)).length) time -= 864e5; // 오늘 아직 안 풀었으면 어제까지 이어진 날을 센다.
    let days = 0;
    while (solvedOn(dayFormat.format(time)).length) { days += 1; time -= 864e5; }
    return days;
  }
  // 설명 카드는 본 것, 퀴즈 카드는 푼 것을 진도로 센다.
  const cardDone = (id) => (quizIds.has(id) ? state.attempts[id] > 0 : state.seen.includes(id));
  const topicProgress = (topic) => cardIds(topic).filter(cardDone).length;
  const topicDone = (topic) => topicProgress(topic) === topic.lessons.length + 1;
  const resumeIndex = (topic) => (topicDone(topic) ? 0 : Math.max(0, cardIds(topic).indexOf(state.last[topic.id])));
  const topicHref = (topic, index) => '#topic/' + topic.id + '/' + ((index ?? resumeIndex(topic)) + 1);

  // ───────── 공통 조각 ─────────
  const segmentsMarkup = (topic) => '<span class="segments" aria-hidden="true">' +
    cardIds(topic).map((id) => '<span class="seg' + (cardDone(id) ? ' is-done' : '') + '"></span>').join('') + '</span>';
  const progressLabel = (topic) => (topicDone(topic) ? '완료' : topicProgress(topic) + '/' + (topic.lessons.length + 1) + '장');

  function topicRow(topic) {
    const done = topicDone(topic);
    return '<li><a class="row" href="' + topicHref(topic) + '" data-era="' + eraKey(topic.era) + '">' +
      '<span class="era-badge" aria-hidden="true">' + eraShort(topic.era) + '</span>' +
      '<span class="row-main"><strong>' + esc(topic.title) + '</strong><span>' + esc(topic.summary) + '</span></span>' +
      '<span class="row-meta num' + (done ? ' is-done' : '') + '">' + (done ? icon('check', 'icon-sm') : '') + progressLabel(topic) + '</span></a></li>';
  }

  function goalMarkup() {
    const count = todayCount();
    const note = count >= GOAL ? '오늘의 목표를 달성했어요.' : '퀴즈 ' + (GOAL - count) + '문제만 더 풀면 오늘 목표를 채워요.';
    return '<section class="goal" aria-label="오늘의 목표"><div class="goal-row"><strong>오늘의 목표</strong><span class="goal-num num"><b>' + Math.min(count, GOAL) + '</b>/ ' + GOAL + '문제</span></div>' +
      '<div class="bar" role="progressbar" aria-label="오늘 푼 문제" aria-valuemin="0" aria-valuemax="' + GOAL + '" aria-valuenow="' + Math.min(count, GOAL) + '"><span style="width:' + Math.min(100, count / GOAL * 100) + '%"></span></div>' +
      '<p>' + note + '</p><a class="btn btn-primary" href="#quiz">퀴즈 풀기</a></section>';
  }

  const chipsMarkup = (eras, selected, label) => '<div class="chips" role="group" aria-label="' + label + '">' +
    ['전체', ...eras].map((era) => '<button type="button" class="chip" data-era-filter="' + esc(era) + '" aria-pressed="' + (era === selected) + '">' + esc(era) + '</button>').join('') + '</div>';

  const emptyMarkup = (iconName, title, text, action) => '<div class="empty">' + icon(iconName) + '<h2 tabindex="-1">' + title + '</h2><p>' + text + '</p>' + (action || '') + '</div>';

  // ───────── 문제 (퀴즈 탭과 스토리 뷰어가 함께 쓴다) ─────────
  const answers = new Map(); // 이번 방문에서 고른 답. 다시 방문하면 가려진다.

  function optionsMarkup(item) {
    const choice = answers.get(item.id);
    const answered = choice !== undefined;
    const markMarkup = (name, label) => '<span class="option-mark">' + icon(name) +
      (item.original ? '<span class="sr-only">' + label + '</span>' : label) + '</span>';
    return '<div class="options' + (item.original ? ' exam-choices' : '') + '" role="group" aria-label="보기">' + item.options.map((option, index) => {
      const right = answered && index === item.correct;
      const wrong = answered && index === choice && !right;
      const mark = right ? markMarkup('check', '정답') : wrong ? markMarkup('x', '내 답') : '';
      return '<button type="button" class="option' + (right ? ' is-right' : wrong ? ' is-wrong' : '') + '" data-option="' + index + '"' + (answered ? ' disabled' : '') + '>' +
        '<span class="option-num num" aria-hidden="true">' + (index + 1) + '</span>' +
        '<span class="' + (item.original ? 'sr-only' : 'option-text') + '">' + esc(option) + '</span>' + mark + '</button>';
    }).join('') + '</div>';
  }

  function feedbackMarkup(item, links) {
    const choice = answers.get(item.id);
    if (choice === undefined) return '';
    const ok = choice === item.correct;
    return '<div class="feedback ' + (ok ? 'is-ok' : 'is-bad') + '" tabindex="-1"><h3>' + icon(ok ? 'check' : 'x') +
      (ok ? '정답이에요' : '정답은 ' + (item.original ? esc(item.options[item.correct]) :
        (item.correct + 1) + '번 ' + esc(item.options[item.correct]))) + '</h3><p>' + esc(item.explanation) + '</p>' +
      '<div class="feedback-links">' + links + '</div></div>';
  }

  function answer(item, choice) {
    if (answers.has(item.id)) return false;
    const correct = choice === item.correct;
    answers.set(item.id, choice);
    const day = dayFormat.format(new Date());
    if (!Array.isArray(record.days[day])) record.days[day] = [];
    if (!record.days[day].includes(item.id)) record.days[day].push(item.id);
    if (!correct) {
      record.missed[item.id] = missCount(item.id) + 1;
      delete record.reviewed[item.id];
    } else if (missCount(item.id)) {
      record.reviewed[item.id] = true;
    }
    saveRecord();
    if (quizIds.has(item.id)) {
      state.attempts[item.id] = (state.attempts[item.id] || 0) + 1;
      persist();
    }
    announce((correct ? '정답이에요. ' : '정답은 ' + item.options[item.correct] + '. ') + item.explanation);
    return true;
  }

  // ───────── 홈 ─────────
  function homeView() {
    const started = state.seen.length > 0;
    const current = topicById.get(state.topic);
    const at = topics.indexOf(current);
    const after = [...topics.slice(at + 1), ...topics.slice(0, at)].filter((topic) => !topicDone(topic));
    const hero = started && topicDone(current) && after.length ? after[0] : current;
    const upcoming = after.filter((topic) => topic !== hero).slice(0, 3);
    const heroIndex = resumeIndex(hero);
    const heroStarted = topicProgress(hero) > 0 && !topicDone(hero);
    const missed = pendingReview().length;

    const rings = topicEras.map((era) => {
      const list = topics.filter((topic) => topic.era === era);
      const done = list.filter(topicDone).length;
      const next = list.find((topic) => !topicDone(topic)) || list[0];
      return '<li><a class="ring' + (done === list.length ? ' is-done' : '') + '" href="' + topicHref(next) + '" data-era="' + eraKey(era) + '" aria-label="' + esc(era) + ', 주제 ' + list.length + '개 중 ' + done + '개 완료">' +
        '<span class="ring-disc" style="--p:' + Math.round(done / list.length * 100) + '"><span class="ring-core">' + eraShort(era) + '</span></span>' +
        '<span class="ring-label num">' + (done === list.length ? '완료' : done + '/' + list.length) + '</span></a></li>';
    }).join('');

    const review = missed ? '<a class="home-review" href="#quiz/review" aria-label="오답 복습 ' + missed + '문제">' +
      icon('retry', 'icon-sm') + '<span>오답 복습</span><b class="num">' + missed + '</b></a>' : '';
    return '<div class="home-content"><header class="appbar"><h1 class="wordmark">' + icon('palace') + '한국사 한컷</h1>' + review + '</header>' +
      '<nav class="home-eras" aria-label="시대별 진도"><h2>시대별 진도</h2><ul class="rings">' + rings + '</ul></nav>' +
      '<div class="home-spacer" aria-hidden="true"></div><a class="resume home-glass" href="' + topicHref(hero, heroIndex) + '" data-era="' + eraKey(hero.era) + '">' +
      '<span class="resume-kicker">' + esc(hero.era) + (heroStarted ? ' · ' + (heroIndex + 1) + '번째 장' : '') + '</span>' +
        '<strong class="resume-title">' + esc(hero.title) + '</strong>' +
        '<span class="resume-cta"><span>' + (heroStarted ? '개념 이어보기' : started ? '다음 주제 시작' : '개념 공부 시작') + '</span>' + icon('arrow', 'icon-sm') + '</span></a>' +
      (upcoming.length ? '<section class="home-extra home-glass"><div class="section-head"><h2>다음에 볼 주제</h2><a href="#explore">전체 ' + topics.length + '개' + icon('right', 'icon-sm') + '</a></div><ul class="rows">' + upcoming.map(topicRow).join('') + '</ul></section>' : '') +
      '</div><footer class="home-copyright"><p>© 2026 한국사 한컷 · 만든이 강종호</p><p>사이트 디자인·코드의 무단 사용·복제·배포를 금지합니다.</p></footer>';
  }

  // ───────── 릴스 ─────────
  function exploreView() {
    const eras = state.era === '전체' ? topicEras : [state.era];
    const tile = (topic) => '<li><a class="tile" href="' + topicHref(topic) + (state.era === '전체' ? '' : '/era') + '" data-era="' + eraKey(topic.era) + '">' +
      '<strong class="tile-title">' + esc(topic.title) + '</strong><span class="tile-sub">' + esc(topic.summary) + '</span>' +
      '<span class="tile-foot">' + segmentsMarkup(topic) + (topicDone(topic) ? icon('check') + '<span class="sr-only">완료</span>' : '') + '</span></a></li>';
    return '<header class="page-head"><h1>릴스</h1><span class="num">주제 ' + topics.filter(topicDone).length + ' / ' + topics.length + ' 완료</span></header>' +
      chipsMarkup(topicEras, state.era, '시대 선택') +
      eras.map((era) => {
        const list = topics.filter((topic) => topic.era === era);
        return '<section aria-label="' + esc(era) + '"><div class="section-head is-strong" data-era="' + eraKey(era) + '"><h2><span class="era-dot" aria-hidden="true"></span>' + esc(era) + '</h2><span class="num">' + list.filter(topicDone).length + '/' + list.length + '</span></div>' +
          '<ul class="tiles">' + list.map(tile).join('') + '</ul></section>';
      }).join('');
  }

  // ───────── 홈 배경 보상 ─────────
  const wallpaperKey = 'history-cafe-wallpaper-v1';
  const defaultWallpaper = { id: 'palace', title: '가을 궁궐', path: 'palace-clear.webp', thumb: 'palace-clear.webp', top: '#42383b', bottom: '#39383a' };
  const examTotals = new Map();
  for (const item of examOriginal) examTotals.set(item.era, (examTotals.get(item.era) ?? 0) + 1);

  const wallpapersByEra = new Map();
  const wallpaperById = new Map([[defaultWallpaper.id, defaultWallpaper]]);
  for (const [era, id, title, milestone, top, bottom] of homeWallpapers) {
    const total = examTotals.get(era);
    if (!total) continue;
    const wallpaper = {
      era, id, title, top, bottom, required: Math.min(milestone, total),
      path: 'wallpapers/' + id + '.webp',
      thumb: 'wallpapers/' + id + '-thumb.webp',
    };
    if (!wallpapersByEra.has(era)) wallpapersByEra.set(era, []);
    wallpapersByEra.get(era).push(wallpaper);
    wallpaperById.set(id, wallpaper);
  }
  function wallpaperProgress() {
    const solved = solvedIds();
    const progress = new Map();
    for (const item of examOriginal) {
      if (solved.has(item.id)) progress.set(item.era, (progress.get(item.era) ?? 0) + 1);
    }
    return progress;
  }
  const isUnlocked = (wallpaper, progress) => !wallpaper.era || (progress.get(wallpaper.era) ?? 0) >= wallpaper.required;
  let activeWallpaper = defaultWallpaper;
  try {
    const stored = wallpaperById.get(localStorage.getItem(wallpaperKey));
    if (stored && isUnlocked(stored, wallpaperProgress())) activeWallpaper = stored;
  } catch { /* 기본 배경을 사용한다. */ }

  function applyWallpaper() {
    const { id, path, top, bottom } = activeWallpaper;
    document.documentElement.dataset.homeWallpaper = id;
    const backdrop = $('home-backdrop');
    backdrop.style.setProperty('--home-tone-top', top);
    backdrop.style.setProperty('--home-tone-bottom', bottom);
    const photo = $('home-photo');
    if (document.body.classList.contains('home-page') && photo.getAttribute('src') !== path) photo.src = path;
  }

  function wallpapersView() {
    const progress = wallpaperProgress();
    const tile = (wallpaper) => {
      const unlocked = isUnlocked(wallpaper, progress);
      const selected = activeWallpaper === wallpaper;
      const count = progress.get(wallpaper.era) ?? 0;
      const details = '<img src="' + wallpaper.thumb + '" alt="" loading="lazy" decoding="async">' +
        '<span class="wallpaper-text"><strong>' + esc(wallpaper.title) + '</strong><span class="wallpaper-state">' +
        (unlocked ? icon('check', 'icon-sm wallpaper-check') : '') + '<span>' +
        (selected ? '사용 중' : unlocked ? '홈에 적용' :
          '잠김 · ' + count + '/' + wallpaper.required + '문제') + '</span></span></span>';
      return '<li>' + (unlocked
        ? '<button class="wallpaper-tile" type="button" data-wallpaper="' + wallpaper.id +
          '" aria-pressed="' + selected + '">' + details + '</button>'
        : '<div class="wallpaper-tile is-locked">' + details + '</div>') + '</li>';
    };
    return '<div class="wallpapers"><p class="wallpaper-help">같은 시대의 기출 5문제를 풀면 첫 배경이 열려요. 문제마다 한 번만 세어요.</p>' +
      [['기본 배경', [defaultWallpaper]], ...wallpapersByEra].map(([era, list]) =>
        '<section><h2>' + esc(era) + '</h2><ul class="wallpaper-grid">' + list.map(tile).join('') + '</ul></section>').join('') + '</div>';
  }

  function quizWallpaperSummary(deck) {
    const progress = wallpaperProgress();
    if (quiz.earned.size) {
      return '<aside class="quiz-reward is-earned" tabindex="-1" aria-labelledby="quiz-reward-title"><div><strong id="quiz-reward-title">새 홈 배경을 열었어요</strong><p>' +
        [...quiz.earned].map((wallpaper) => esc(wallpaper.title)).join(' · ') +
        '</p></div><a class="btn btn-ghost" href="#me/backgrounds">배경 보기</a></aside>';
    }
    const eras = [...new Set(deck.map((item) => item.era))];
    const upcoming = eras.flatMap((era) => (wallpapersByEra.get(era) ?? []).filter((wallpaper) => !isUnlocked(wallpaper, progress)));
    const remaining = (wallpaper) => wallpaper.required - (progress.get(wallpaper.era) ?? 0);
    upcoming.sort((a, b) => remaining(a) - remaining(b));
    if (!upcoming.length) return '';
    const next = upcoming[0];
    return '<aside class="quiz-reward"><div><strong>' + esc(next.title) +
      '</strong><p>' + esc(next.era) + ' 기출 ' + remaining(next) + '문제를 더 풀면 열려요.</p></div>' +
      '<a class="btn btn-ghost" href="#me/backgrounds">배경 보기</a></aside>';
  }

  // ───────── 퀴즈 ─────────
  const quiz = { mode: 'all', era: '전체', index: 0, offset: 0, deck: null, pool: [], earned: new Set(), rewardShown: false };
  const quizBase = () => (quiz.mode === 'review' ? pendingReview() : examOriginal);
  function examPaperMarkup(item) {
    const label = '제' + item.round + '회 ' + item.number + '번 문제 원문';
    return '<figure class="exam-paper">' +
      '<a class="exam-viewer" href="' + item.image + '" target="_blank" rel="noopener noreferrer" aria-label="' + label + ' 확대">' +
      '<img src="' + item.image + '" width="' + item.width + '" height="' + item.height + '" alt="' + label + '" decoding="async"></a>' +
      '<figcaption><a href="' + item.image + '" target="_blank" rel="noopener noreferrer">문제 이미지 확대</a></figcaption>' +
      '</figure>';
  }
  function openQuizSet() {
    quiz.deck = quiz.mode === 'review' ? quiz.pool : quiz.pool.slice(quiz.offset, quiz.offset + GOAL);
    quiz.index = 0;
    quiz.earned.clear();
    quiz.rewardShown = false;
  }
  function buildDeck() {
    // 틀린 문제 목록은 푸는 동안 순서가 바뀌지 않도록 들어올 때 한 번 정한다.
    quiz.pool = quizBase().filter((item) => quiz.era === '전체' || item.era === quiz.era);
    if (quiz.mode === 'all') {
      const solved = solvedIds();
      quiz.pool.sort((a, b) => Number(solved.has(a.id)) - Number(solved.has(b.id)));
    }
    quiz.offset = 0;
    openQuizSet();
    // 복습은 답을 가린 채로 다시 푼다.
    if (quiz.mode === 'review') quiz.deck.forEach((item) => answers.delete(item.id));
  }

  function quizView() {
    if (!quiz.deck) buildDeck();
    const { deck, index } = quiz;
    const missed = pendingReview().length;
    const eraItems = quiz.mode === 'review' ? quiz.pool.concat(pendingReview()) : examOriginal;
    const eras = [...new Set([quiz.era, ...eraItems.map((item) => item.era)])].filter((era) => era !== '전체').sort(byEraOrder);
    let body;
    if (!deck.length) {
      body = quiz.mode === 'review' && quiz.era === '전체'
        ? emptyMarkup('check', '복습할 문제가 없어요', '새로 틀린 문제는 여기에 모여요.', '<button type="button" class="btn btn-primary" data-quiz-mode="all">심화 문제 풀기</button>')
        : emptyMarkup('compass', '이 시대의 문제가 없어요', '다른 시대를 고르거나 전체를 봐 주세요.', '<button type="button" class="btn btn-ghost" data-era-filter="전체">전체 보기</button>');
    } else if (index >= deck.length) {
      const reviewing = quiz.mode === 'review';
      const resolved = deck.filter((item) => record.reviewed[item.id]).length;
      const answered = deck.filter((item) => answers.has(item.id)).length;
      const correct = deck.filter((item) => answers.get(item.id) === item.correct).length;
      const hasNext = !reviewing && quiz.offset + GOAL < quiz.pool.length;
      body = emptyMarkup('check', reviewing ? '이번 복습을 마쳤어요' : '이번 세트 완료',
        reviewing ? '이번에 ' + resolved + '문제를 복습 완료했어요.' : '정답 ' + correct + '개 · 오답 ' + (answered - correct) + '개 · 건너뜀 ' + (deck.length - answered) + '개',
        (hasNext ? '<button type="button" class="btn btn-primary" data-quiz-next-set>다음 세트 풀기</button>' :
          !reviewing || missed ? '<button type="button" class="btn btn-primary" data-quiz-restart>' +
            (reviewing ? '남은 문제 다시 풀기' : '다시 풀기') + '</button>' : '') +
        '<a class="btn btn-ghost" href="' + (reviewing ? '#me/missed' : '#me') + '">내 기록 보기</a>');
      if (!reviewing) body += quizWallpaperSummary(deck);
    } else {
      const item = deck[index];
      const links = (item.topicId ? '<a class="link-btn" href="#topic/' + item.topicId + '/1">개념 다시 보기</a>' : '') +
        '<button type="button" class="link-btn" data-quiz-retry>다시 풀기</button>';
      const source = item.round ? '<a class="q-source" href="' + esc(examSourceLinks[item.round]) +
        '" target="_blank" rel="noopener noreferrer">국사편찬위원회 · 제' + item.round + '회 공식 자료' + icon('right', 'icon-sm') + '</a>' : '';
      const stimulus = item.original ? examPaperMarkup(item) : item.round ? (item.clue ? '<div class="q-stimulus">' + esc(item.clue) + '</div>' : '') :
        '<p class="q-clue"><b>단서</b>' + esc(item.clue) + '</p>';
      body = '<div class="bar is-thin quiz-progress" role="progressbar" aria-label="현재 문제 위치" aria-valuemin="1" aria-valuemax="' +
        deck.length + '" aria-valuenow="' + (index + 1) + '"><span style="--progress:' + ((index + 1) / deck.length) + '"></span></div>' +
        '<article class="question" data-era="' + eraKey(item.era) + '" data-question="' + item.id + '">' +
        '<p class="q-meta"><span class="era-dot" aria-hidden="true"></span>' + esc(item.era) +
          (item.original ? ' · ' + item.points + '점' : item.round ? '' : ' · ' + esc(item.topic)) +
          (missCount(item.id) ? '<span class="q-miss num">' + missCount(item.id) + '회 틀림</span>' : '') + '</p>' +
        '<h2 class="q-prompt" tabindex="-1">' + esc(item.prompt) + '</h2>' +
        stimulus + optionsMarkup(item) + feedbackMarkup(item, links) + source +
        (quiz.mode === 'review' && record.reviewed[item.id] ? '<p class="review-done">' + icon('check', 'icon-sm') + '복습 완료</p>' : '') + '</article>' +
        '<div class="quiz-actions"><button type="button" class="btn btn-ghost btn-icon" data-quiz-move="-1" aria-label="이전 문제"' + (index === 0 ? ' disabled' : '') + '>' + icon('left') + '</button>' +
        // 답을 고르기 전의 '다음'은 건너뛰기라서 조용한 버튼으로 두고, 답한 뒤에 채운 버튼으로 바꾼다.
        '<button type="button" class="btn btn-grow ' + (answers.has(item.id) ? 'btn-primary' : 'btn-ghost') + '" data-quiz-move="1">' +
        (index === deck.length - 1 ? '마무리' : answers.has(item.id) ? '다음 문제' : '건너뛰기') + icon('right', 'icon-sm') + '</button></div>';
    }
    return '<header class="page-head"><h1>퀴즈</h1>' + (deck.length && index < deck.length ? '<span class="num">' + (index + 1) + ' / ' + deck.length + '</span>' : '') + '</header>' +
      '<div class="segmented" role="group" aria-label="문제 범위">' +
        '<button type="button" data-quiz-mode="all" aria-pressed="' + (quiz.mode === 'all') + '">심화 기출<span class="num">' + examOriginal.length + '</span></button>' +
        '<button type="button" data-quiz-mode="review" aria-pressed="' + (quiz.mode === 'review') + '">틀린 문제<span class="num">' + missed + '</span></button></div>' +
      (eras.length ? chipsMarkup(eras, quiz.era, '시대 선택') : '') + body;
  }

  // ───────── 내 기록 ─────────
  const ME_TABS = ['saved', 'missed', 'backgrounds'];
  let meTab = 'saved';

  function meView() {
    const missed = missedQuestions();
    const cardRow = (id) => {
      const { topic, index } = cardOwner.get(id);
      const title = index < topic.lessons.length ? topic.lessons[index][0] : '확인 퀴즈 · ' + topic.quiz[0];
      return '<li><a class="row" href="' + topicHref(topic, index) + '" data-era="' + eraKey(topic.era) + '"><span class="era-badge" aria-hidden="true">' + eraShort(topic.era) + '</span>' +
        '<span class="row-main"><strong>' + esc(title) + '</strong><span>' + esc(topic.title) + '</span></span><span class="row-meta">' + icon('right', 'icon-sm') + '</span></a></li>';
    };
    const missRow = (item) => '<li><div class="row" data-era="' + eraKey(item.era) + '"><span class="era-badge" aria-hidden="true">' + eraShort(item.era) + '</span>' +
      '<span class="row-main"><strong>' + esc(item.prompt) + '</strong><span>' + esc(item.topic) + ' · ' + missCount(item.id) + '회 틀림</span></span>' +
      '<span class="row-meta ' + (record.reviewed[item.id] ? 'is-done">복습 완료' : 'is-bad">복습 대기') + '</span></div></li>';
    const explore = '<a class="btn btn-primary" href="#explore">주제 보러 가기</a>';
    const lists = {
      saved: state.saved.length ? '<ul class="rows">' + state.saved.map(cardRow).join('') + '</ul>'
        : emptyMarkup('bookmark', '저장한 카드가 없어요', '읽다가 다시 보고 싶은 장에서 저장을 눌러 보세요.', explore),
      missed: missed.length ? (pendingReview().length ? '<div class="me-cta"><a class="btn btn-ghost btn-grow" href="#quiz/review">' + icon('retry', 'icon-sm') + '틀린 문제 다시 풀기</a></div>' : '') +
        '<ul class="rows">' + missed.map(missRow).join('') + '</ul>'
        : emptyMarkup('check', '틀린 문제가 없어요', '문제를 풀다 틀리면 여기에 모여요.', '<a class="btn btn-primary" href="#quiz">문제 풀러 가기</a>'),
    };
    const counts = { saved: state.saved.length, missed: missed.length };
    const labels = { saved: '저장', missed: '틀린 문제', backgrounds: '홈 배경' };
    return '<header class="page-head"><h1>내 기록</h1></header>' +
      '<dl class="stats">' + [[streakDays() + '일', '연속 학습'], [solvedTotal(), '푼 문제'], [topics.filter(topicDone).length + '/' + topics.length, '완료한 주제']]
        .map(([value, label]) => '<div class="stat"><dt class="sr-only">' + label + '</dt><dd><strong class="num">' + value + '</strong><span aria-hidden="true">' + label + '</span></dd></div>').join('') + '</dl>' +
      goalMarkup() +
      '<div class="segmented me-tabs" role="group" aria-label="내 기록 분류">' + ME_TABS.map((tab) =>
        '<button type="button" data-me-tab="' + tab + '" aria-pressed="' + (tab === meTab) + '">' + labels[tab] +
        (tab in counts ? '<span class="num">' + counts[tab] + '</span>' : '') + '</button>').join('') + '</div>' +
      (meTab === 'backgrounds' ? wallpapersView() : lists[meTab]) +
      '<div class="section-head"><h2 id="theme-label">화면 모드</h2></div><div class="segmented theme-choice" role="group" aria-labelledby="theme-label">' +
      [['system', '기기 설정'], ['light', '라이트'], ['dark', '다크']].map(([choice, label]) =>
        '<button type="button" data-theme-choice="' + choice + '" aria-pressed="' + (choice === themeChoice) + '">' + label + '</button>').join('') + '</div>';
  }

  // ───────── 탭 화면 그리기 ─────────
  const view = $('view');
  const tabbar = $('tabbar');
  const TABS = { home: ['홈', homeView], explore: ['릴스', exploreView], quiz: ['퀴즈', quizView], me: ['내 기록', meView] };
  const scrollTop = {};
  let currentTab = 'home';
  let homeIntroShown = false;
  try { homeIntroShown = sessionStorage.getItem('history-cafe-home-intro') === 'seen'; } catch { /* This visit still gets one reveal. */ }

  function revealHome() {
    if (homeIntroShown) return;
    homeIntroShown = true;
    try { sessionStorage.setItem('history-cafe-home-intro', 'seen'); } catch { /* Keep the in-memory guard. */ }
    if (!reducedMotion.matches) view.querySelector('.resume')?.classList.add('home-intro');
  }

  function renderTab(tab, { scroll = 'keep' } = {}) {
    const reviewWasVisible = currentTab === 'home' && view.querySelector('.home-review');
    currentTab = tab;
    document.body.classList.toggle('home-page', tab === 'home');
    if (tab === 'home') applyWallpaper();
    document.title = (tab === 'home' ? '' : TABS[tab][0] + ' · ') + '한국사 한컷';
    tabbar.querySelectorAll('[data-tab]').forEach((link) => {
      if (link.dataset.tab === tab) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    });
    view.innerHTML = TABS[tab][1]();
    if (tab === 'home' && ['', '#home'].includes(location.hash)) {
      revealHome();
      if (!reviewWasVisible) view.querySelector('.home-review')?.classList.add('is-appearing');
    } else if (tab === 'quiz' && !quiz.rewardShown) {
      const reward = view.querySelector('.quiz-reward.is-earned');
      if (reward) {
        reward.classList.add('is-appearing');
        quiz.rewardShown = true;
      }
    }
    if (scroll === 'top') window.scrollTo(0, 0);
    else if (scroll === 'restore') window.scrollTo(0, scrollTop[tab] ?? 0);
  }

  function focusIn(selector) {
    const target = view.querySelector(selector);
    if (!target) return;
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: 'nearest' });
  }

  view.addEventListener('click', (event) => {
    const target = event.target.closest('button');
    if (!target) return;
    if (target.dataset.eraFilter !== undefined) {
      if (currentTab === 'quiz') { quiz.era = target.dataset.eraFilter; buildDeck(); }
      else { state.era = target.dataset.eraFilter; persist(); }
      renderTab(currentTab);
      focusIn('.chip[aria-pressed="true"]');
    } else if (target.dataset.quizMode) {
      setQuizMode(target.dataset.quizMode);
      history.replaceState(null, '', quiz.mode === 'review' ? '#quiz/review' : '#quiz');
      renderTab('quiz', { scroll: 'top' });
      focusIn('[data-quiz-mode][aria-pressed="true"]');
    } else if (target.dataset.quizMove) {
      const currentFill = view.querySelector('.quiz-progress > span');
      const previousProgress = currentFill && !reducedMotion.matches
        ? currentFill.getBoundingClientRect().width / currentFill.parentElement.getBoundingClientRect().width
        : null;
      quiz.index = Math.max(0, Math.min(quiz.deck.length, quiz.index + Number(target.dataset.quizMove)));
      renderTab('quiz', { scroll: 'top' });
      const progress = view.querySelector('.quiz-progress > span');
      if (progress && Number.isFinite(previousProgress)) {
        progress.style.setProperty('--previous-progress', previousProgress);
        progress.classList.add('is-updating');
      }
      focusIn(view.querySelector('.quiz-reward.is-earned') ? '.quiz-reward.is-earned' : progress ? '.q-prompt' : '.empty h2');
    } else if (target.hasAttribute('data-quiz-restart')) {
      quiz.pool.forEach((item) => answers.delete(item.id));
      if (quiz.mode === 'review') quiz.era = '전체';
      buildDeck();
      renderTab('quiz', { scroll: 'top' });
      focusIn('.q-prompt');
    } else if (target.hasAttribute('data-quiz-next-set')) {
      quiz.offset += GOAL;
      openQuizSet();
      renderTab('quiz', { scroll: 'top' });
      focusIn('.q-prompt');
    } else if (target.hasAttribute('data-quiz-retry')) {
      answers.delete(quiz.deck[quiz.index].id);
      renderTab('quiz');
      focusIn('.option');
    } else if (target.dataset.option !== undefined && currentTab === 'quiz') {
      const item = quiz.deck[quiz.index];
      const rewards = quiz.mode === 'all' ? wallpapersByEra.get(item.era) : undefined;
      const before = rewards ? wallpaperProgress() : null;
      if (!answer(item, Number(target.dataset.option))) return;
      if (rewards) {
        const after = wallpaperProgress();
        for (const wallpaper of rewards) {
          if (!isUnlocked(wallpaper, before) && isUnlocked(wallpaper, after)) quiz.earned.add(wallpaper);
        }
      }
      renderTab('quiz');
      view.querySelector('.question').classList.add('answer-revealed');
      focusIn('.feedback');
    } else if (target.dataset.themeChoice) {
      setTheme(target.dataset.themeChoice);
      renderTab(currentTab);
      focusIn('[data-theme-choice][aria-pressed="true"]');
    } else if (target.dataset.wallpaper) {
      const wallpaper = wallpaperById.get(target.dataset.wallpaper);
      if (!wallpaper || !isUnlocked(wallpaper, wallpaperProgress()) || wallpaper === activeWallpaper) return;
      activeWallpaper = wallpaper;
      try { localStorage.setItem(wallpaperKey, wallpaper.id); } catch { /* 이번 방문에만 적용한다. */ }
      applyWallpaper();
      const previous = view.querySelector('[data-wallpaper][aria-pressed="true"]');
      if (previous) {
        previous.setAttribute('aria-pressed', 'false');
        previous.querySelector('.wallpaper-state > span').textContent = '홈에 적용';
      }
      target.setAttribute('aria-pressed', 'true');
      target.querySelector('.wallpaper-state > span').textContent = '사용 중';
      announce(wallpaper.title + ' 배경을 홈에 적용했어요.');
    } else if (target.dataset.meTab) {
      meTab = target.dataset.meTab;
      history.replaceState(null, '', '#me/' + meTab);
      renderTab('me');
      focusIn('[data-me-tab][aria-pressed="true"]');
    }
  });

  function setQuizMode(mode) {
    if (quiz.mode === mode && quiz.deck) return;
    quiz.mode = mode;
    quiz.era = '전체';
    buildDeck();
  }

  // 지금 탭을 다시 누르면 맨 위로 올라간다.
  tabbar.addEventListener('click', (event) => {
    const link = event.target.closest('[data-tab]');
    if (!link || link.getAttribute('aria-current') !== 'page' || location.hash !== link.getAttribute('href')) return;
    event.preventDefault();
    window.scrollTo({ top: 0, behavior: reducedMotion.matches ? 'instant' : 'smooth' });
  });

  // ───────── 릴스 뷰어 ─────────
  // 주제의 설명 장과 확인 퀴즈가 한 화면에 한 장씩 세로로 이어진다. 끝에 가까워지면 다음 주제를 덧붙이고,
  // 마지막 주제 다음에는 첫 주제로 돌아가 끝없이 이어진다.
  const viewer = $('viewer');
  const feed = $('reels-feed');
  const reels = { open: false, cards: [], active: -1, nextTopic: 0, era: null, observer: null };
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  let bookmarkMotion;
  reducedMotion.addEventListener('change', ({ matches }) => { if (matches) bookmarkMotion?.cancel(); });
  let routesHandled = 0;

  function reelContent(id) {
    const { topic, index } = cardOwner.get(id);
    if (index === topic.lessons.length) {
      const item = questionById.get(id);
      return '<p class="reel-label">확인 퀴즈</p><h2>' + esc(item.prompt) + '</h2>' + optionsMarkup(item) +
        feedbackMarkup(item, '<button type="button" class="link-btn" data-reel-reread>개념 다시 보기</button>');
    }
    const [title, body] = topic.lessons[index];
    const content = Array.isArray(body)
      ? '<dl class="reel-points">' + body.map((point) => {
        const [label, detail] = point.split('｜');
        return '<div><dt>' + esc(label) + '</dt><dd>' + esc(detail) + '</dd></div>';
      }).join('') + '</dl>'
      : '<div class="reel-text">' + body.replace(/(요\.)\s+/g, '$1\n').split('\n').map((line) => '<p>' + esc(line) + '</p>').join('') + '</div>';
    return '<p class="reel-label">개념</p><h2>' + esc(title) + '</h2>' + content;
  }

  const nextTopicAfter = (topic) => topics[(topics.indexOf(topic) + 1) % topics.length];
  const outsideEra = (topic) => reels.era && topic.era !== reels.era;

  function reelActions(id) {
    if (!quizIds.has(id)) return '';
    const { topic } = cardOwner.get(id);
    const next = nextTopicAfter(topic);
    const boundary = outsideEra(next);
    const answered = answers.has(id) || cardDone(id);
    const note = boundary && !answered ? '이 시대의 마지막 퀴즈예요.' : '';
    if (!answered && !boundary) return '';
    const label = boundary ? '다음 시대 계속 보기' : '다음 주제';
    return '<div class="reel-actions">' + (note ? '<p>' + note + '</p>' : '') +
      '<button type="button" class="glass reel-action" data-reel-next><span>' + label + ' · ' + esc(next.era) + '</span>' + icon('right', 'icon-sm') + '</button>' +
      '<button type="button" class="link-btn" data-reel-finish>여기서 마치기</button></div>';
  }

  function appendTopic() {
    const topic = topics[reels.nextTopic % topics.length];
    if (outsideEra(topic)) return;
    reels.nextTopic += 1;
    for (const id of cardIds(topic)) {
      feed.insertAdjacentHTML('beforeend', '<article class="reel' + (quizIds.has(id) ? ' is-quiz' : '') + '" data-era="' + eraKey(topic.era) + '" data-index="' + reels.cards.length + '">' +
        '<div class="reel-glow" aria-hidden="true"></div><div class="reel-content">' + reelContent(id) + reelActions(id) + '</div></article>');
      reels.cards.push(id);
      reels.observer.observe(feed.lastElementChild);
    }
  }

  function updateGauge() {
    const { topic, index } = cardOwner.get(reels.cards[reels.active]);
    const total = topic.lessons.length + 1;
    const done = topicDone(topic);
    const position = index + 1;
    const gauge = $('reels-gauge');
    $('gauge-fill').style.setProperty('--progress', position / total);
    $('gauge-label').textContent = (index + 1) + '/' + total + '장';
    const onQuiz = quizIds.has(reels.cards[reels.active]);
    $('gauge-state').textContent = done ? '주제 완료' : onQuiz ? (cardDone(reels.cards[reels.active]) ? '퀴즈 풀이 완료' : '확인 퀴즈') : '학습 중';
    gauge.setAttribute('aria-valuemax', total);
    gauge.setAttribute('aria-valuenow', position);
    gauge.setAttribute('aria-valuetext', topic.title + ' · ' + position + '/' + total + '장' + (done ? ' · 주제 완료' : ''));
    gauge.classList.toggle('is-done', done);
  }

  const viewerHref = (topic, page) => topicHref(topic, page) + (reels.era ? '/era' : '');

  function activate(index) {
    if (index === reels.active || !reels.cards[index]) return;
    const moved = reels.active >= 0;
    bookmarkMotion?.cancel();
    reels.active = index;
    const id = reels.cards[index];
    const { topic, index: page } = cardOwner.get(id);
    state.topic = topic.id;
    state.last[topic.id] = id;
    if (!state.seen.includes(id)) state.seen.push(id);
    if (moved) state.tip = true;
    persist();
    history.replaceState(null, '', viewerHref(topic, page));
    document.title = topic.title + ' · 한국사 한컷';
    $('reels-topic').dataset.era = eraKey(topic.era);
    $('reels-seal').textContent = eraShort(topic.era);
    $('reels-title').textContent = topic.title;
    updateGauge();
    $('reels-save').setAttribute('aria-pressed', state.saved.includes(id));
    $('reels-hint').hidden = state.tip;
    announce(topic.title + ', ' + (page < topic.lessons.length ? topic.lessons[page][0] : '확인 퀴즈'));
    if (index >= reels.cards.length - 3) appendTopic();
  }

  function moveReel(index, instant) {
    const slide = feed.children[index];
    if (slide) feed.scrollTo({ top: slide.offsetTop, behavior: instant || reducedMotion.matches ? 'instant' : 'smooth' });
  }

  function openViewer(topic, page, scoped) {
    const count = topic.lessons.length + 1;
    const start = Number.isInteger(page) && page >= 1 && page <= count ? page - 1 : resumeIndex(topic);
    reels.observer?.disconnect();
    reels.observer = new IntersectionObserver((entries) => {
      const entry = entries.find((item) => item.isIntersecting && item.intersectionRatio >= .6);
      if (entry) activate(Number(entry.target.dataset.index));
    }, { root: feed, threshold: .6 });
    reels.cards = [];
    reels.active = -1;
    reels.nextTopic = topics.indexOf(topic);
    reels.era = scoped ? topic.era : null;
    feed.innerHTML = '';
    if (!reels.open) {
      reels.open = true;
      viewer.hidden = false;
      document.body.classList.add('viewer-open');
      view.inert = true;
      tabbar.inert = true;
    }
    appendTopic();
    appendTopic();
    applyTheme();
    moveReel(start, true);
    activate(start);
    feed.focus({ preventScroll: true });
  }

  function hideViewer() {
    reels.observer?.disconnect();
    bookmarkMotion?.cancel();
    reels.open = false;
    viewer.hidden = true;
    feed.innerHTML = '';
    document.body.classList.remove('viewer-open');
    view.inert = false;
    tabbar.inert = false;
    applyTheme();
  }

  // 닫으면 들어오기 전 화면으로 돌아간다. 링크로 바로 들어온 경우에는 탭 화면으로 바꾼다.
  function closeViewer() {
    if (routesHandled > 1) history.back();
    else location.replace('#' + currentTab);
  }

  $('reels-close').addEventListener('click', closeViewer);
  $('reels-save').addEventListener('click', () => {
    const id = reels.cards[reels.active];
    const selected = state.saved.includes(id);
    state.saved = selected ? state.saved.filter((item) => item !== id) : [...state.saved, id];
    persist();
    const save = $('reels-save');
    save.setAttribute('aria-pressed', !selected);
    const mark = save.querySelector('.icon');
    if (!reducedMotion.matches && mark.animate) {
      bookmarkMotion?.cancel();
      bookmarkMotion = mark.animate([
        { transform: 'scale(.94)' }, { transform: 'scale(1.06)', offset: .55 }, { transform: 'scale(1)' },
      ], { duration: 150, easing: 'ease-out' });
    }
    announce(selected ? '저장을 해제했어요.' : '저장했어요.');
  });

  feed.addEventListener('click', (event) => {
    const slide = event.target.closest('.reel');
    if (!slide) return;
    const index = Number(slide.dataset.index);
    const id = reels.cards[index];
    const option = event.target.closest('[data-option]');
    if (option) {
      if (!answer(questionById.get(id), Number(option.dataset.option))) return;
      for (const [position, card] of reels.cards.entries()) {
        if (card === id) feed.children[position].querySelector('.reel-content').innerHTML = reelContent(id) + reelActions(id);
      }
      updateGauge();
      slide.classList.add('answer-revealed');
      const feedback = slide.querySelector('.feedback');
      feedback.focus({ preventScroll: true });
      feedback.scrollIntoView({ block: 'nearest' });
    } else if (event.target.closest('[data-reel-reread]')) {
      moveReel(index - cardOwner.get(id).topic.lessons.length);
      feed.focus({ preventScroll: true });
    } else if (event.target.closest('[data-reel-finish]')) {
      closeViewer();
    } else if (event.target.closest('[data-reel-next]')) {
      const { topic, index: page } = cardOwner.get(id);
      if (outsideEra(nextTopicAfter(topic))) {
        reels.era = null;
        history.replaceState(null, '', viewerHref(topic, page));
        slide.querySelector('.reel-actions').outerHTML = reelActions(id);
      }
      if (!feed.children[index + 1]) appendTopic();
      feed.focus({ preventScroll: true });
      moveReel(index + 1);
    }
  });

  document.addEventListener('keydown', (event) => {
    if (!reels.open || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === 'Escape') { event.preventDefault(); closeViewer(); return; }
    if (event.target.closest?.('button, a')) return;
    if (['ArrowDown', 'PageDown', ' '].includes(event.key)) { event.preventDefault(); moveReel(reels.active + 1); }
    else if (['ArrowUp', 'PageUp'].includes(event.key)) { event.preventDefault(); moveReel(reels.active - 1); }
  });
  // 화면 높이가 바뀌면(주소창 접힘, 회전) 보던 장에 다시 맞춘다.
  let resizeTimer;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    if (reels.open) resizeTimer = setTimeout(() => moveReel(reels.active, true), 120);
  });

  // ───────── 경로 ─────────
  // #home · #explore · #quiz[/review] · #me[/saved|marked|missed] · #topic/<주제>/<장>
  // 이전 버전의 주소(#exam, #review, #concepts…)는 새 주소로 바꿔 준다.
  function legacyTarget([head, second, third]) {
    if (head === 'exam') return '#quiz';
    if (head === 'review') return '#quiz/review';
    if (head !== 'concepts') return null;
    if (second === 'saved') return '#me/saved';
    const topic = topicById.get(second);
    return topic ? topicHref(topic, Math.max(0, cardIds(topic).indexOf(third))) : '#explore';
  }

  function route() {
    const parts = location.hash.slice(1).split('/');
    const legacy = legacyTarget(parts);
    if (legacy) { location.replace(legacy); return; }
    routesHandled += 1;
    const [head, second, third, scope] = parts;

    if (head === 'topic') {
      const topic = topicById.get(second);
      if (!topic) { location.replace('#explore'); return; }
      if (!reels.open) scrollTop[currentTab] = window.scrollY;
      if (!view.hasChildNodes()) renderTab(currentTab);
      openViewer(topic, Number(third), scope === 'era');
      return;
    }

    const tab = Object.hasOwn(TABS, head) ? head : 'home';
    if (head && tab !== head) history.replaceState(null, '', '#home'); // 모르는 주소는 홈으로 정리한다.
    if (tab === 'quiz') {
      // 다른 화면에서 틀린 문제로 들어올 때는 그사이 새로 틀린 문제까지 담아 목록을 다시 만든다.
      if (second === 'review' && currentTab !== 'quiz') quiz.deck = null;
      setQuizMode(second === 'review' ? 'review' : 'all');
    }
    if (tab === 'me' && second === 'marked') {
      meTab = 'saved';
      history.replaceState(null, '', '#me/saved');
    } else if (tab === 'me' && ME_TABS.includes(second)) meTab = second;
    if (reels.open) {
      hideViewer();
      renderTab(tab, { scroll: tab === currentTab ? 'restore' : 'top' });
      view.focus({ preventScroll: true });
      return;
    }
    if (view.hasChildNodes()) scrollTop[currentTab] = window.scrollY;
    renderTab(tab, { scroll: 'restore' });
  }

  window.addEventListener('hashchange', route);
  // 자정을 넘기거나 다른 탭에서 풀고 돌아왔을 때 오늘 기록을 다시 읽는다.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && !reels.open && (currentTab === 'home' || currentTab === 'me')) renderTab(currentTab);
  });
  applyTheme();
  applyWallpaper();
  route();
})();
