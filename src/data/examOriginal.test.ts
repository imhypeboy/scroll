/// <reference types="node" />
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { examOriginal } from './examOriginal';

describe('81회 공식 문제지와 정답표 가져오기', () => {
  const round = examOriginal.filter((q) => q.round === 81);
  it('50문항을 중복 없이 포함하고 배점이 100점이다', () => {
    expect(examOriginal).toHaveLength(700);
    expect(new Set(examOriginal.map((q) => q.id)).size).toBe(700);
    expect(round.map((q) => q.number)).toEqual(Array.from({ length: 50 }, (_, i) => i + 1));
    expect(round.reduce((sum, q) => sum + (q.points ?? 0), 0)).toBe(100);
  });
  it('공식 정답표의 1~50번 순서와 일치한다', () => {
    const answers = [4,5,4,2,3,1,2,5,4,3,2,5,2,2,4,2,3,1,2,3,2,5,1,1,3,5,4,4,3,5,5,4,5,1,1,4,4,5,5,1,3,3,1,3,3,5,2,3,4,2];
    expect(round.map((q) => q.correct + 1)).toEqual(answers);
  });
  it('문제 이미지 전부가 존재하고 WebP 헤더와 크기가 유효하다', () => {
    for (const q of round) {
      const path = resolve('public', q.image!);
      expect(existsSync(path), q.id).toBe(true);
      expect(readFileSync(path).subarray(8, 12).toString(), q.id).toBe('WEBP');
      expect(q.width).toBeGreaterThanOrEqual(1270);
      expect(q.height).toBeGreaterThan(100);
      expect(q.era).toBeTruthy();
    }
  });
  it('시대를 가로지르는 인물·지역 문제는 시대 종합으로 분류한다', () => {
    expect(round.filter((q) => q.era === '시대 종합').map((q) => q.number)).toEqual([14, 50]);
  });
});
