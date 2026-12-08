// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
vi.mock('./analytics', () => ({ track: vi.fn() }));
vi.mock('./reels/ReelsViewer', () => ({ ReelsViewer: () => null }));
import { App } from './App';
import { resetState, switchStudyOwner } from './store';

beforeEach(() => {
  switchStudyOwner(null); localStorage.clear(); resetState();
  history.replaceState(null, '', '/#quiz');
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  // jsdom does not implement browser scrolling; keep the real focus logic.
  Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', { configurable: true, value: vi.fn() });
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); Reflect.deleteProperty(HTMLElement.prototype, 'scrollIntoView'); });

it('uses one question navigation bar and brings global tabs back on completion', async () => {
  render(<App />);
  expect(await screen.findByRole('navigation', { name: '문제 이동' })).toBeTruthy();
  expect(screen.queryByRole('navigation', { name: '주요 메뉴' })).toBeNull();
  expect(screen.getByRole('link', { name: '학습 나가기' }).getAttribute('href')).toBe('#home');
  expect((screen.getByRole('button', { name: '이전 문제' }) as HTMLButtonElement).disabled).toBe(true);
  fireEvent.click(screen.getByRole('button', { name: '건너뛰기' }));
  expect((screen.getByRole('button', { name: '이전 문제' }) as HTMLButtonElement).disabled).toBe(false);
  fireEvent.click(screen.getByRole('button', { name: '이전 문제' }));
  expect((screen.getByRole('button', { name: '이전 문제' }) as HTMLButtonElement).disabled).toBe(true);
  for (let i = 0; i < 4; i++) fireEvent.click(screen.getByRole('button', { name: '건너뛰기' }));
  fireEvent.click(screen.getByRole('button', { name: '마무리' }));
  expect(await screen.findByRole('heading', { name: '이번 세트 완료' })).toBeTruthy();
  expect(screen.getByRole('navigation', { name: '주요 메뉴' })).toBeTruthy();
  expect(screen.queryByRole('navigation', { name: '문제 이동' })).toBeNull();
});

it('retains global navigation for an empty review list', async () => {
  history.replaceState(null, '', '/#quiz/review'); render(<App />);
  await waitFor(() => expect(screen.getByRole('heading', { name: '복습할 문제가 없어요' })).toBeTruthy());
  expect(screen.getByRole('navigation', { name: '주요 메뉴' })).toBeTruthy();
  expect(screen.queryByRole('navigation', { name: '문제 이동' })).toBeNull();
});
