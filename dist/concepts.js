(() => {
  const get = (id) => document.getElementById(id);
  const app = get('concept-app');
  const feed = get('concept-feed');
  const track = get('topic-track');
  const sourceDialog = get('concept-source');
  const key = 'history-cafe-concepts-v1';
  const topicById = new Map(historyCurriculum.map((topic) => [topic.id, topic]));
  const cards = historyCurriculum.flatMap((topic) => [
    ...topic.lessons.map(([title, body], index) => ({
      id: topic.id + '-lesson-' + (index + 1), topicId: topic.id, kind: 'lesson', title, body,
    })),
    { id: topic.id + '-quiz', topicId: topic.id, kind: 'quiz', title: topic.quiz[0] },
  ]);
  const cardById = new Map(cards.map((card) => [card.id, card]));
  const state = { version: 1, era: '전체', topic: historyCurriculum[0].id, last: {}, saved: [], marked: [], seen: [], attempts: {} };
  try {
    const stored = JSON.parse(localStorage.getItem(key));
    if (stored?.version === 1) {
      if (historyCurriculum.some((topic) => topic.era === stored.era)) state.era = stored.era;
      if (topicById.has(stored.topic)) state.topic = stored.topic;
      for (const field of ['saved', 'marked', 'seen']) {
        if (Array.isArray(stored[field])) state[field] = [...new Set(stored[field].filter((id) => cardById.has(id)))];
      }
      for (const topic of historyCurriculum) {
        const last = stored.last?.[topic.id];
        if (cardById.get(last)?.topicId === topic.id) state.last[topic.id] = last;
      }
      for (const card of cards.filter((item) => item.kind === 'quiz')) {
        const count = stored.attempts?.[card.id];
        if (Number.isSafeInteger(count) && count >= 0) state.attempts[card.id] = count;
      }
    }
  } catch { /* A fresh session also works when storage is unavailable. */ }

  const choices = new Map();
  let deck = [];
  let activeIndex = 0;
  let observer;
  let scrollTimer;
  let topicTimer;
  let restoreFrame;
  let pointerStart;
  let suppressClick = false;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const escapeHtml = (text) => String(text).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));

  function persist() {
    try { localStorage.setItem(key, JSON.stringify(state)); }
    catch { get('concept-status').textContent = '이번 방문 중에는 기록이 유지돼요. 브라우저 저장 공간을 확인해 주세요.'; }
  }

  function eligibleTopics() {
    return historyCurriculum.filter((topic) => state.era === '전체' || topic.era === state.era);
  }

  function cardUrl(topic, cardId) {
    return '#concepts/' + topic.id + '/' + (cardId || state.last[topic.id] || topic.id + '-lesson-1');
  }

  function topicCard(topic, card) {
    const title = card ? card.title : topic.title;
    const summary = card ? (card.kind === 'quiz' ? '확인 퀴즈 · 설명과 함께 다시 보기' : '저장한 개념을 이어서 읽어요') : topic.summary;
    const marked = card && state.marked.includes(card.id);
    return '<a class="topic-card" data-topic="' + topic.id + '" href="' + cardUrl(topic, card?.id) + '">' +
      '<div class="topic-meta"><span class="topic-seal">' + topic.era[0] + '</span>' + escapeHtml(topic.era) + '</div>' +
      '<h2>' + escapeHtml(title) + '</h2><p>' + escapeHtml(summary) + '</p>' +
      '<footer><span>' + (card ? (marked ? '헷갈린 카드' : '저장한 카드') : '설명 ' + topic.lessons.length + '장 · 퀴즈 1개') + '</span><span>' + (state.last[topic.id] ? '이어 읽기' : '펼쳐보기') + ' ↗</span></footer></a>';
  }

  function renderBrowser(review) {
    get('topic-browser').hidden = false;
    get('concept-player').hidden = true;
    document.body.classList.remove('reading-concepts');
    get('curriculum-count').textContent = review ? '저장하거나 헷갈림 표시한 카드를 다시 읽어요.' :
      historyCurriculum.length + '개 주제 · ' + cards.length + '장 · 선사부터 현대까지';
    get('topic-browser').querySelector('h1').innerHTML = review ? '다시 보면,<br>더 오래 남아요.' : '어떤 이야기를<br>펼쳐볼까요?';
    const eras = ['전체', ...new Set(historyCurriculum.map((topic) => topic.era))];
    get('topic-eras').innerHTML = eras.map((era) => '<button type="button" data-era="' + era + '" aria-pressed="' + (state.era === era) + '">' + era + '</button>').join('');
    const topics = eligibleTopics();
    const selected = cards.filter((card) => (state.saved.includes(card.id) || state.marked.includes(card.id)) && topics.some((topic) => topic.id === card.topicId));
    track.innerHTML = review ? selected.map((card) => topicCard(topicById.get(card.topicId), card)).join('') : topics.map((topic) => topicCard(topic)).join('');
    if (!track.children.length) track.innerHTML = '<div class="concept-empty"><h2>아직 표시한 카드가 없어요</h2><p>읽다가 저장하거나 헷갈림을 눌러 모아 보세요.</p><a href="#concepts">주제 고르기 →</a></div>';
    cancelAnimationFrame(restoreFrame);
    restoreFrame = requestAnimationFrame(() => {
      const card = [...track.querySelectorAll('.topic-card')].find((item) => item.dataset.topic === state.topic);
      track.scrollLeft = card ? card.offsetLeft - track.offsetLeft - 28 : 0;
      updateTopicControls();
    });
  }

  function updateTopicControls() {
    get('topic-prev').disabled = track.scrollLeft < 8;
    get('topic-next').disabled = track.scrollLeft + track.clientWidth >= track.scrollWidth - 8;
  }

  function moveTopic(direction) {
    const width = track.querySelector('.topic-card')?.getBoundingClientRect().width ?? 350;
    track.scrollBy({ left: (width + 18) * direction, behavior: reduced.matches ? 'instant' : 'smooth' });
  }

  function lessonMarkup(card) {
    return '<span class="card-label">개념 읽기</span><h2>' + escapeHtml(card.title) + '</h2><div class="concept-body">' +
      card.body.split(/(?<=요\.)\s+/).map((paragraph) => '<p>' + escapeHtml(paragraph) + '</p>').join('') + '</div>';
  }

  function quizMarkup(card) {
    const topic = topicById.get(card.topicId);
    const [, options, correct, explanation] = topic.quiz;
    const answer = choices.get(card.id);
    const answered = answer !== undefined;
    return '<span class="card-label">방금 읽은 내용 · 확인 퀴즈</span><h2>' + escapeHtml(card.title) + '</h2><div class="quiz-choices">' +
      options.map((option, index) => {
        const status = answered && index === correct ? 'is-right' : answered && answer === index ? 'is-wrong' : '';
        const label = answered && index === correct ? ' · 정답' : answered && answer === index ? ' · 내 답' : '';
        return '<button type="button" data-answer="' + index + '" class="' + status + '"' + (answered ? ' disabled' : '') + '>' + (index + 1) + '. ' + escapeHtml(option) + label + '</button>';
      }).join('') + '</div>' + (answered ? '<div class="quiz-feedback" tabindex="-1"><strong>' + (answer === correct ? '정답이에요' : '다시 연결해 볼까요?') + '</strong><p>' + escapeHtml(explanation) + '</p><button type="button" data-read="' + topic.id + '-lesson-1">이 개념 다시 읽기</button></div>' : '');
  }

  function renderPlayer(topic, requestedId) {
    get('topic-browser').hidden = true;
    get('concept-player').hidden = false;
    document.body.classList.add('reading-concepts');
    if (state.era !== '전체' && topic.era !== state.era) state.era = '전체';
    deck = cards.filter((card) => eligibleTopics().some((item) => item.id === card.topicId));
    const validId = cardById.get(requestedId)?.topicId === topic.id ? requestedId : state.last[topic.id] || topic.id + '-lesson-1';
    activeIndex = Math.max(0, deck.findIndex((card) => card.id === validId));
    observer?.disconnect();
    feed.innerHTML = deck.map((card, index) => '<article class="concept-slide" data-card="' + card.id + '" data-index="' + index + '"><div class="concept-content">' +
      (card.kind === 'lesson' ? lessonMarkup(card) : quizMarkup(card)) + '</div></article>').join('') +
      '<article class="concept-slide concept-end" data-index="' + deck.length + '"><div class="concept-content"><span class="card-label">마지막 장까지 왔어요</span><h2>오늘 읽은 역사,<br>조금 더 가까이.</h2><p class="concept-body">기억하고 싶은 장은 복습에서 다시 만나요.</p><a href="#concepts">주제 고르기</a> <a href="#concepts/saved">표시한 카드 복습</a></div></article>';
    cancelAnimationFrame(restoreFrame);
    restoreFrame = requestAnimationFrame(() => {
      moveCard(activeIndex, true);
      activate(activeIndex);
      observer = new IntersectionObserver((entries) => {
        const entry = entries.find((item) => item.isIntersecting && item.intersectionRatio >= .6);
        if (entry) activate(Number(entry.target.dataset.index));
      }, { root: feed, threshold: .6 });
      [...feed.children].forEach((slide) => observer.observe(slide));
    });
    syncBackground();
  }

  function activate(index) {
    activeIndex = index;
    const card = deck[index];
    get('card-prev').disabled = index === 0;
    get('card-next').disabled = index >= deck.length;
    get('reader-position').textContent = Math.min(index + 1, deck.length) + ' / ' + deck.length;
    document.querySelector('.reader-actions').hidden = !card;
    if (!card) {
      get('reader-topic').textContent = '학습 마무리';
      get('reader-era').textContent = '';
      return;
    }
    const topic = topicById.get(card.topicId);
    state.topic = topic.id;
    state.last[topic.id] = card.id;
    if (!state.seen.includes(card.id)) state.seen.push(card.id);
    persist();
    get('reader-era').textContent = topic.era;
    get('reader-topic').textContent = topic.title;
    get('card-save').setAttribute('aria-pressed', state.saved.includes(card.id));
    get('card-mark').setAttribute('aria-pressed', state.marked.includes(card.id));
    history.replaceState(null, '', cardUrl(topic, card.id));
  }

  function moveCard(index, instant = false) {
    if (sourceDialog.open) return;
    const slide = feed.children[index];
    if (!slide) return;
    feed.scrollTo({ top: slide.offsetTop - feed.firstElementChild.offsetTop, behavior: instant || reduced.matches ? 'instant' : 'smooth' });
  }

  function syncBackground() {
    const home = get('home');
    const style = getComputedStyle(home);
    const player = get('concept-player');
    player.style.setProperty('--concept-image', style.getPropertyValue('--home-image') || 'url("cafe-photo.png")');
    player.style.setProperty('--concept-position', style.getPropertyValue('--home-position') || 'center');
    player.style.setProperty('--concept-size', style.getPropertyValue('--home-size') || 'cover');
  }

  function navigate() {
    clearTimeout(scrollTimer);
    observer?.disconnect();
    if (sourceDialog.open) sourceDialog.close();
    const parts = location.hash.slice(1).split('/');
    app.hidden = parts[0] !== 'concepts';
    if (app.hidden) {
      document.body.classList.remove('reading-concepts');
      return;
    }
    get('nav-saved').setAttribute('aria-current', parts[1] === 'saved' ? 'page' : 'false');
    get('nav-concepts').setAttribute('aria-current', parts[1] === 'saved' ? 'false' : 'page');
    const topic = topicById.get(parts[1]);
    if (topic) renderPlayer(topic, parts[2]);
    else renderBrowser(parts[1] === 'saved');
  }

  track.addEventListener('pointerdown', (event) => {
    pointerStart = { x: event.clientX, y: event.clientY };
    suppressClick = false;
  });
  track.addEventListener('pointermove', (event) => {
    if (pointerStart && Math.hypot(event.clientX - pointerStart.x, event.clientY - pointerStart.y) > 12) suppressClick = true;
  });
  track.addEventListener('pointercancel', () => { suppressClick = true; pointerStart = null; });
  track.addEventListener('click', (event) => {
    if (event.detail && suppressClick) { event.preventDefault(); return; }
    const anchor = event.target.closest('.topic-card');
    if (anchor) { state.topic = anchor.dataset.topic; choices.clear(); persist(); }
  });
  track.addEventListener('scroll', () => {
    updateTopicControls();
    clearTimeout(topicTimer);
    topicTimer = setTimeout(() => {
      const bounds = track.getBoundingClientRect();
      const nearest = [...track.querySelectorAll('.topic-card')].sort((a, b) =>
        Math.abs(a.getBoundingClientRect().left - bounds.left - 28) - Math.abs(b.getBoundingClientRect().left - bounds.left - 28))[0];
      if (nearest) { state.topic = nearest.dataset.topic; persist(); }
    }, 150);
  }, { passive: true });
  get('topic-prev').addEventListener('click', () => moveTopic(-1));
  get('topic-next').addEventListener('click', () => moveTopic(1));
  get('topic-eras').addEventListener('click', (event) => {
    const button = event.target.closest('[data-era]');
    if (!button) return;
    state.era = button.dataset.era;
    state.topic = eligibleTopics()[0].id;
    persist();
    renderBrowser(location.hash === '#concepts/saved');
    [...get('topic-eras').children].find((item) => item.dataset.era === state.era).focus();
  });
  get('card-prev').addEventListener('click', () => moveCard(activeIndex - 1));
  get('card-next').addEventListener('click', () => moveCard(activeIndex + 1));
  for (const [buttonId, field] of [['card-save', 'saved'], ['card-mark', 'marked']]) {
    get(buttonId).addEventListener('click', () => {
      const card = deck[activeIndex];
      if (!card) return;
      const selected = state[field].includes(card.id);
      state[field] = selected ? state[field].filter((id) => id !== card.id) : [...state[field], card.id];
      persist();
      get(buttonId).setAttribute('aria-pressed', !selected);
      get('concept-status').textContent = selected ? '표시를 해제했어요.' : '복습에 카드를 모았어요.';
    });
  }
  get('card-source').addEventListener('click', () => {
    const card = deck[activeIndex];
    if (!card) return;
    const topic = topicById.get(card.topicId);
    get('source-body').innerHTML = '<p>공부돼지 벼락치기 한능검 2026 요약노트[개정]</p><p>PDF ' + topic.pages.join(', ') + '쪽을 바탕으로 구성한 학습 카드예요.</p>' +
      (topic.sources || []).map((url) => '<a href="' + escapeHtml(url) + '" target="_blank" rel="noopener noreferrer">우리역사넷 · 보충 확인 자료 ↗</a>').join('');
    sourceDialog.showModal();
    feed.style.overflowY = 'hidden';
  });
  sourceDialog.addEventListener('close', () => {
    feed.style.overflowY = '';
    get('card-source').focus({ preventScroll: true });
  });
  feed.addEventListener('click', (event) => {
    const read = event.target.closest('[data-read]');
    if (read) { moveCard(deck.findIndex((card) => card.id === read.dataset.read)); return; }
    const button = event.target.closest('[data-answer]');
    if (!button) return;
    const slide = button.closest('[data-card]');
    const card = cardById.get(slide.dataset.card);
    if (choices.has(card.id)) return;
    const choice = Number(button.dataset.answer);
    const topic = topicById.get(card.topicId);
    choices.set(card.id, choice);
    state.attempts[card.id] = (state.attempts[card.id] || 0) + 1;
    if (choice !== topic.quiz[2] && !state.marked.includes(card.id)) state.marked.push(card.id);
    persist();
    const today = updateProgress();
    const solved = record.days[today] ??= [];
    if (!solved.includes(card.id)) solved.push(card.id);
    if (choice !== topic.quiz[2]) record.missed[card.id] = (record.missed[card.id] || 0) + 1;
    saveRecord();
    updateProgress();
    slide.querySelector('.concept-content').innerHTML = quizMarkup(card);
    slide.querySelector('.quiz-feedback').focus({ preventScroll: false });
    get('card-mark').setAttribute('aria-pressed', state.marked.includes(card.id));
    get('concept-status').textContent = (choice === topic.quiz[2] ? '정답이에요. ' : '정답은 ' + topic.quiz[1][topic.quiz[2]] + '. ') + topic.quiz[3];
  });
  document.addEventListener('keydown', (event) => {
    if (app.hidden || sourceDialog.open || event.altKey || event.ctrlKey || event.metaKey) return;
    if (!get('concept-player').hidden && ['ArrowUp', 'ArrowDown'].includes(event.key)) {
      event.preventDefault();
      moveCard(activeIndex + (event.key === 'ArrowUp' ? -1 : 1));
    } else if (!get('topic-browser').hidden && ['ArrowLeft', 'ArrowRight'].includes(event.key)) {
      event.preventDefault();
      moveTopic(event.key === 'ArrowLeft' ? -1 : 1);
    }
  });
  window.addEventListener('resize', () => {
    clearTimeout(scrollTimer);
    if (!get('concept-player').hidden) scrollTimer = setTimeout(() => moveCard(activeIndex, true), 120);
  });
  window.addEventListener('hashchange', navigate);
  document.addEventListener('backgroundchange', syncBackground);
  navigate();
})();
