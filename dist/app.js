const $ = (id) => document.getElementById(id);
const icons = {
  coffee: '<path d="M4 8h13v6a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5zm13 1h2a2 2 0 1 1 0 4h-2M3 22h17M8 5V2m5 3V2"/>',
  flame: '<path d="M12 22a7 7 0 0 0 7-7c0-4-3-7-4-8 0 3-2 4-2 4 0-5-3-8-3-8 0 4-5 7-5 12a7 7 0 0 0 7 7z"/>',
  up: '<path d="m6 15 6-6 6 6"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  left: '<path d="m14 6-6 6 6 6"/>',
  arrow: '<path d="M5 12h14m-6-6 6 6-6 6"/>',
  target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
  mouse: '<rect x="6" y="3" width="12" height="18" rx="6"/><path d="M12 7v4"/>',
  filter: '<path d="M4 7h16M7 12h10m-7 5h4"/>',
  book: '<path d="M12 6v14M3 5h4c3 0 5 1 5 3 0-2 2-3 5-3h4v13h-4c-2 0-4 1-5 2-1-1-3-2-5-2H3z"/>',
};
document.querySelectorAll('[data-icon]').forEach((slot) => {
  slot.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + icons[slot.dataset.icon] + '</svg>';
});

const storageKey = 'history-cafe-study-v1';
const emptyRecord = { missed: {}, days: {} };
let record = emptyRecord;
try {
  const stored = JSON.parse(localStorage.getItem(storageKey));
  if (stored?.missed && stored.days) record = stored;
} catch { /* Browser storage can be disabled. */ }

const modes = {
  exam: ['한국사 기출풀기', '한능검 유형 연습'],
  concepts: ['헷갈리는 개념 공부', '시대별 개념 카드'],
  review: ['자주 틀린 문제만', '오답 복습'],
};
const eras = ['전체', ...new Set(questions.map((item) => item.era))];
const reel = $('reel');
const answers = new Map();
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
let mode = 'home';
let era = '전체';
let items = [];
let active = 0;
let trackingFrame = 0;

function saveRecord() {
  try { localStorage.setItem(storageKey, JSON.stringify(record)); } catch { /* Keep the current session usable. */ }
}

function updateProgress() {
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' }).format();
  const total = (record.days[today] ?? []).length;
  const percentage = Math.min(100, total * 20);
  $('streak').textContent = '오늘 ' + total + '문제';
  $('today-count').textContent = total;
  $('progress').value = total;
  $('progress-text').textContent = percentage + '%';
  $('progress-note').textContent = total >= 5 ? '오늘의 목표를 달성했어요.' : '오늘의 목표는 5문제예요.';
  return today;
}

function sourceLink(item) {
  if (item.pdfPages) return '<span>공부돼지 2026 요약노트 · PDF ' + item.pdfPages.join(', ') + '쪽</span>';
  return '<a href="' + item.source + '" target="_blank" rel="noopener noreferrer">우리역사넷에서 더 보기 ↗</a>';
}

function questionMarkup(item) {
  const choice = answers.get(item.id);
  const answered = choice !== undefined;
  const options = item.options.map((option, index) => {
    const correct = answered && index === item.correct;
    const incorrect = answered && index === choice && index !== item.correct;
    const className = correct ? ' correct' : incorrect ? ' incorrect' : '';
    const mark = correct ? '정답' : incorrect ? '내 답' : '';
    return '<button type="button" class="option' + className + '" data-option="' + index + '"' + (answered ? ' disabled' : '') + '><span>' + (index + 1) + '</span><span>' + option + '</span>' + (mark ? '<span class="answer-mark">' + mark + '</span>' : '') + '</button>';
  }).join('');
  const feedback = answered ? '<details class="feedback" open><summary>' + (choice === item.correct ? '정답이에요' : '해설 보기') + '</summary><p>' + item.explanation + '</p>' + sourceLink(item) + '<button type="button" class="retry" data-retry>다시 풀기</button></details>' : '';
  return '<h3>' + item.prompt + '</h3><p class="clue">' + item.clue + '</p><div class="options" aria-label="답안">' + options + '</div>' + feedback;
}

function updateControls() {
  const item = items[active];
  $('position').textContent = item ? (active + 1) + ' / ' + items.length : '';
  $('controls').hidden = !item;
  $('swipe').hidden = items.length < 2;
  $('previous').disabled = active === 0;
  $('next').disabled = active >= items.length - 1;
}

function render() {
  const conceptQuestions = historyCurriculum.map((topic) => ({
    id: topic.id + '-quiz', era: topic.era, theme: '개념 확인',
    topic: topic.title, prompt: topic.quiz[0], clue: topic.summary,
    options: topic.quiz[1], correct: topic.quiz[2], explanation: topic.quiz[3], pdfPages: topic.pages,
  }));
  const review = [...questions, ...conceptQuestions].filter((item) => record.missed[item.id] >= 2)
    .sort((a, b) => (record.missed[b.id] ?? 0) - (record.missed[a.id] ?? 0));
  const deck = mode === 'review' ? review : questions;
  items = deck.filter((item) => era === '전체' || era === item.era);
  active = 0;
  const visibleEras = ['전체', ...new Set(deck.map((item) => item.era))];
  $('filters').innerHTML = visibleEras.map((label) => '<button type="button" class="filter" data-era="' + label + '" aria-pressed="' + (label === era) + '">' + label + '</button>').join('');
  const empty = era === '전체' ? '<h2>아직 복습할 문제가 없어요</h2><p>두 번 이상 틀린 문제가 여기에 모여요.</p><a href="#exam">문제 풀러 가기 →</a>' : '<h2>이 시대의 카드가 없어요</h2><button type="button" data-all>전체 보기</button>';
  reel.innerHTML = items.length ? items.map((item, index) => {
    const count = record.missed[item.id] ?? 0;
    const tag = mode === 'review' ? count + '회 오답' : item.theme;
    return '<article class="slide" data-index="' + index + '"><header class="cover"><span class="cover-label">' + item.era + ' · ' + tag + '</span><h2>' + item.topic + '</h2></header><div class="question">' + questionMarkup(item) + '</div></article>';
  }).join('') : '<div class="empty">' + empty + '</div>';
  reel.scrollTop = 0;
  updateControls();
  updateProgress();
}

function route() {
  const path = location.hash.slice(1);
  if (path === 'concepts' || path.startsWith('concepts/')) {
    mode = 'concepts';
    $('home').hidden = true;
    $('learning').hidden = true;
    updateProgress();
    return;
  }
  mode = Object.hasOwn(modes, path) ? path : 'home';
  answers.clear();
  era = '전체';
  $('home').hidden = mode !== 'home';
  $('learning').hidden = mode === 'home';
  updateProgress();
  if (mode !== 'home') {
    [$('heading').textContent, $('kicker').textContent] = modes[mode];
    $('archive').hidden = mode !== 'exam';
    render();
  }
  window.scrollTo(0, 0);
}

function move(index) {
  const slide = reel.children[index];
  if (!slide?.matches('.slide')) return;
  const top = reel.scrollTop + slide.getBoundingClientRect().top - reel.getBoundingClientRect().top;
  reel.scrollTo({ top, behavior: reducedMotion.matches ? 'instant' : 'smooth' });
}

reel.addEventListener('scroll', () => {
  cancelAnimationFrame(trackingFrame);
  trackingFrame = requestAnimationFrame(() => {
    const slides = [...reel.querySelectorAll('.slide')];
    if (!slides.length) return;
    const viewport = reel.getBoundingClientRect();
    const visible = slides.map((slide) => {
      const box = slide.getBoundingClientRect();
      return Math.max(0, Math.min(box.bottom, viewport.bottom) - Math.max(box.top, viewport.top));
    });
    const nearest = visible.indexOf(Math.max(...visible));
    if (active === nearest) return;
    active = nearest;
    updateControls();
  });
}, { passive: true });

reel.addEventListener('click', (event) => {
  const button = event.target.closest('button');
  if (!button) return;
  if (button.hasAttribute('data-all')) {
    era = '전체';
    render();
    return;
  }
  const slide = button.closest('.slide');
  const item = items[Number(slide?.dataset.index)];
  if (!item) return;
  const question = slide.querySelector('.question');
  if (button.hasAttribute('data-retry')) {
    answers.delete(item.id);
    question.innerHTML = questionMarkup(item);
    question.querySelector('button').focus({ preventScroll: true });
    return;
  }
  if (!button.hasAttribute('data-option') || answers.has(item.id)) return;
  const choice = Number(button.dataset.option);
  answers.set(item.id, choice);
  const today = updateProgress();
  const solved = record.days[today] ??= [];
  if (!solved.includes(item.id)) solved.push(item.id);
  if (choice !== item.correct) record.missed[item.id] = (record.missed[item.id] ?? 0) + 1;
  saveRecord();
  question.innerHTML = questionMarkup(item);
  const summary = question.querySelector('summary');
  summary.focus({ preventScroll: true });
  const bottom = question.querySelector('.feedback').getBoundingClientRect().bottom;
  const extra = bottom - reel.getBoundingClientRect().bottom + 8;
  if (extra > 0) reel.scrollBy({ top: extra, behavior: 'instant' });
  $('status').textContent = (choice === item.correct ? '정답이에요. ' : '정답은 ' + item.options[item.correct] + '입니다. ') + item.explanation;
  updateProgress();
});

$('previous').addEventListener('click', () => move(active - 1));
$('next').addEventListener('click', () => move(active + 1));
$('filters').addEventListener('click', (event) => {
  const button = event.target.closest('[data-era]');
  if (!button) return;
  era = button.dataset.era;
  render();
  $('filters').querySelector('[aria-pressed="true"]').focus({ preventScroll: true });
});
document.addEventListener('keydown', (event) => {
  if (mode === 'home' || mode === 'concepts' || event.altKey || event.ctrlKey || event.metaKey) return;
  if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
    event.preventDefault();
    move(active + (event.key === 'ArrowUp' ? -1 : 1));
  }
});
window.addEventListener('hashchange', route);
window.addEventListener('focus', updateProgress);
route();

const picker = $('background-picker');
const backgroundChoices = [...picker.querySelectorAll('[data-background]')];
const backgroundKey = 'history-cafe-background-v1';
let selection = 'cafe';

function applyBackground(value) {
  const photo = value.startsWith('data:image/jpeg;base64,');
  selection = photo || backgroundChoices.some((button) => button.dataset.background === value) ? value : 'cafe';
  $('home').dataset.background = photo ? 'custom' : selection;
  if (photo) $('home').style.setProperty('--home-image', 'url("' + selection + '")');
  else $('home').style.removeProperty('--home-image');
  backgroundChoices.forEach((button) => button.setAttribute('aria-pressed', button.dataset.background === selection));
  document.dispatchEvent(new Event('backgroundchange'));
}

function selectBackground(value) {
  applyBackground(value);
  try {
    localStorage.setItem(backgroundKey, selection);
    $('background-message').textContent = '배경을 적용했어요.';
  } catch {
    $('background-message').textContent = '이번 방문에 배경을 적용했어요. 이 브라우저에는 사진을 저장할 수 없어요.';
  }
}

try { applyBackground(localStorage.getItem(backgroundKey) ?? 'cafe'); } catch { applyBackground('cafe'); }
$('background-button').addEventListener('click', () => {
  $('background-message').textContent = '';
  picker.showModal();
});
backgroundChoices.forEach((button) => button.addEventListener('click', () => selectBackground(button.dataset.background)));

$('background-file').addEventListener('change', async (event) => {
  const file = event.target.files[0];
  if (!file) return;
  const input = event.target;
  const url = URL.createObjectURL(file);
  input.disabled = true;
  backgroundChoices.forEach((button) => { button.disabled = true; });
  $('background-message').textContent = '사진을 불러오는 중이에요.';
  try {
    const photo = new Image();
    photo.src = url;
    await photo.decode();
    const scale = Math.min(1, 1600 / Math.max(photo.naturalWidth, photo.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(photo.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(photo.naturalHeight * scale));
    const context = canvas.getContext('2d');
    context.fillStyle = '#faf5eb';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(photo, 0, 0, canvas.width, canvas.height);
    selectBackground(canvas.toDataURL('image/jpeg', .82));
  } catch {
    $('background-message').textContent = '이 사진을 열 수 없어요. JPG, PNG 또는 WebP 사진을 골라 주세요.';
  } finally {
    URL.revokeObjectURL(url);
    input.value = '';
    input.disabled = false;
    backgroundChoices.forEach((button) => { button.disabled = false; });
  }
});
