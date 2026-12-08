import { beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('./analytics', () => ({ track: vi.fn() }));
const store = await import('./store');
const { CONCEPT_KEY, scopedStudyKey } = await import('./lib/storage');
const { examOriginal } = await import('./lib/content');
const { defaultWallpaper, wallpapersByEra } = await import('./lib/wallpapers');

beforeEach(() => {
  store.switchStudyOwner(null);
  localStorage.clear();
  store.resetState();
});

describe('계정별 브라우저 기록', () => {
  it('기존 비회원 기록을 보존하고 로그인 계정에 자동 복사하지 않는다', () => {
    store.toggleSaved('prehistoric-lesson-1');
    const legacy = localStorage.getItem(CONCEPT_KEY);
    store.switchStudyOwner('account-a');
    expect(store.getState().concept.saved).toEqual([]);
    expect(localStorage.getItem(CONCEPT_KEY)).toBe(legacy);
    store.toggleSaved('prehistoric-lesson-2');
    store.switchStudyOwner(null);
    expect(store.getState().concept.saved).toEqual(['prehistoric-lesson-1']);
    store.switchStudyOwner('account-a');
    expect(store.getState().concept.saved).toEqual(['prehistoric-lesson-2']);
  });

  it('A·비회원·B 사이에서 저장, 진도, 오답, 답안을 분리한다', () => {
    store.switchStudyOwner('account-a');
    store.toggleSaved('prehistoric-lesson-1');
    store.viewCard('prehistoric', 'prehistoric-lesson-3', false);
    store.answer(examOriginal[0], (examOriginal[0].correct + 1) % 5, 'quiz');
    expect(store.getState().record.missed[examOriginal[0].id]).toBe(1);
    for (const owner of [null, 'account-b']) {
      store.switchStudyOwner(owner);
      expect(store.getState().concept.saved).toEqual([]);
      expect(store.getState().concept.seen).toEqual([]);
      expect(store.getState().record.missed).toEqual({});
      expect(store.getState().answers.size).toBe(0);
      expect(store.getState().quiz.deck).toBeNull();
    }
    store.switchStudyOwner('account-a');
    expect(store.getState().concept.saved).toEqual(['prehistoric-lesson-1']);
    expect(store.getState().concept.seen).toContain('prehistoric-lesson-3');
    expect(store.getState().record.missed[examOriginal[0].id]).toBe(1);
  });

  it('같은 계정의 토큰 갱신은 진행 중 답안을 초기화하지 않는다', () => {
    store.switchStudyOwner('account-a');
    store.answer(examOriginal[0], examOriginal[0].correct, 'quiz');
    const state = store.getState();
    store.switchStudyOwner('account-a');
    expect(store.getState()).toBe(state);
  });

  it('계정의 획득 배경과 선택을 비회원에게 노출하지 않고 재로그인 시 복원한다', () => {
    store.switchStudyOwner('account-a');
    const wallpaper = [...wallpapersByEra.values()][0][0];
    for (const q of examOriginal.filter((q) => q.era === wallpaper.era).slice(0, wallpaper.required)) store.answer(q, q.correct, 'quiz');
    store.selectWallpaper(wallpaper.id);
    expect(store.getState().wallpaper.id).toBe(wallpaper.id);
    store.switchStudyOwner(null);
    expect(store.getState().wallpaper.id).toBe(defaultWallpaper.id);
    store.switchStudyOwner('account-a');
    expect(store.getState().wallpaper.id).toBe(wallpaper.id);
  });

  it('다른 탭에서 현재 계정 기록을 바꾸면 반영하고 다른 계정은 무시한다', () => {
    store.switchStudyOwner('account-a');
    const state = store.getState();
    window.dispatchEvent(new StorageEvent('storage', { key: CONCEPT_KEY + ':user:account-b', storageArea: localStorage }));
    expect(store.getState()).toBe(state);
    localStorage.setItem(scopedStudyKey(CONCEPT_KEY), JSON.stringify({ version: 1, saved: ['prehistoric-lesson-2'] }));
    window.dispatchEvent(new StorageEvent('storage', { key: scopedStudyKey(CONCEPT_KEY), storageArea: localStorage }));
    expect(store.getState().concept.saved).toEqual(['prehistoric-lesson-2']);
  });
});
