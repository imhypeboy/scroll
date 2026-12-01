// 홈 배경 보상. 같은 시대의 기출을 일정 수 이상 풀면 그 시대의 배경이 열린다.
import { homeWallpapers } from '../data/wallpapers';
import { examOriginal } from './content';
import { solvedIds } from './progress';
import type { StudyRecord } from './storage';
import type { Wallpaper } from '../types';

export const defaultWallpaper: Wallpaper = { id: 'palace', title: '가을 궁궐', path: 'palace-clear.webp', thumb: 'palace-clear.webp', top: '#42383b', bottom: '#39383a' };

const examTotals = new Map<string, number>();
for (const item of examOriginal) examTotals.set(item.era, (examTotals.get(item.era) ?? 0) + 1);

export const wallpapersByEra = new Map<string, Wallpaper[]>();
export const wallpaperById = new Map<string, Wallpaper>([[defaultWallpaper.id, defaultWallpaper]]);
for (const [era, id, title, milestone, top, bottom] of homeWallpapers) {
  const total = examTotals.get(era);
  if (!total) continue;
  const wallpaper: Wallpaper = {
    era, id, title, top, bottom, required: Math.min(milestone, total),
    path: 'wallpapers/' + id + '.webp',
    thumb: 'wallpapers/' + id + '-thumb.webp',
  };
  if (!wallpapersByEra.has(era)) wallpapersByEra.set(era, []);
  wallpapersByEra.get(era)!.push(wallpaper);
  wallpaperById.set(id, wallpaper);
}

/** 시대별로 푼 기출 문항 수. 문제마다 한 번만 센다. */
export function wallpaperProgress(record: StudyRecord) {
  const solved = solvedIds(record);
  const progress = new Map<string, number>();
  for (const item of examOriginal) {
    if (solved.has(item.id)) progress.set(item.era, (progress.get(item.era) ?? 0) + 1);
  }
  return progress;
}

export const isUnlocked = (wallpaper: Wallpaper, progress: Map<string, number>) =>
  !wallpaper.era || (progress.get(wallpaper.era) ?? 0) >= (wallpaper.required ?? 0);
