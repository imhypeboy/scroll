import { describe, expect, it } from 'vitest';
import { parseHash } from './router';
import { parseConcept } from './storage';

const concept = parseConcept(null);

describe('parseHash', () => {
  it('reads tab routes', () => {
    expect(parseHash('', concept)).toEqual({ kind: 'tab', tab: 'home', sub: undefined, known: true });
    expect(parseHash('#quiz/review', concept)).toEqual({ kind: 'tab', tab: 'quiz', sub: 'review', known: true });
    expect(parseHash('#nope', concept)).toMatchObject({ kind: 'tab', tab: 'home', known: false });
  });

  it('reads viewer routes', () => {
    expect(parseHash('#topic/prehistoric/3/era', concept)).toEqual({ kind: 'topic', topicId: 'prehistoric', page: 3, scoped: true });
    expect(parseHash('#topic/prehistoric', concept)).toMatchObject({ kind: 'topic', scoped: false });
    expect(parseHash('#topic/unknown/1', concept)).toEqual({ kind: 'redirect', to: '#explore' });
  });

  it('redirects addresses from earlier versions', () => {
    expect(parseHash('#exam', concept)).toEqual({ kind: 'redirect', to: '#quiz' });
    expect(parseHash('#review', concept)).toEqual({ kind: 'redirect', to: '#quiz/review' });
    expect(parseHash('#concepts/saved', concept)).toEqual({ kind: 'redirect', to: '#me/saved' });
    expect(parseHash('#concepts/prehistoric/prehistoric-lesson-3', concept)).toEqual({ kind: 'redirect', to: '#topic/prehistoric/3' });
    expect(parseHash('#concepts/unknown', concept)).toEqual({ kind: 'redirect', to: '#explore' });
  });
});
