// 해시 주소.
// #home · #explore · #quiz[/review] · #me[/saved|marked|missed|backgrounds] · #topic/<주제>/<장>[/era]
// 이전 버전의 주소(#exam, #review, #concepts…)는 새 주소로 바꿔 준다.
import { cardIds, topicById } from './content';
import { topicHref } from './progress';
import type { ConceptState } from './storage';

export const TAB_NAMES = ['home', 'explore', 'quiz', 'me'] as const;
export type TabName = (typeof TAB_NAMES)[number];
export const ME_TABS = ['saved', 'missed', 'backgrounds'] as const;
export type MeTab = (typeof ME_TABS)[number];

export type Route =
  | { kind: 'redirect'; to: string }
  /** page는 1부터 센다. 숫자가 아니면 NaN이고, 이어 볼 장으로 연다. scoped면 그 시대 안에서만 넘긴다. */
  | { kind: 'topic'; topicId: string; page: number; scoped: boolean }
  /** known이 false면 모르는 주소라서 홈으로 정리한다. */
  | { kind: 'tab'; tab: TabName; sub?: string; known: boolean };

export const isTab = (value: string): value is TabName => (TAB_NAMES as readonly string[]).includes(value);
export const isMeTab = (value: string | undefined): value is MeTab => (ME_TABS as readonly string[]).includes(value ?? '');

function legacyTarget(concept: ConceptState, [head, second, third]: string[]): string | null {
  if (head === 'exam') return '#quiz';
  if (head === 'review') return '#quiz/review';
  if (head !== 'concepts') return null;
  if (second === 'saved') return '#me/saved';
  const topic = topicById.get(second);
  return topic ? topicHref(concept, topic, Math.max(0, cardIds(topic).indexOf(third))) : '#explore';
}

export function parseHash(hash: string, concept: ConceptState): Route {
  const parts = hash.replace(/^#/, '').split('/');
  const legacy = legacyTarget(concept, parts);
  if (legacy) return { kind: 'redirect', to: legacy };
  const [head, second, third, scope] = parts;
  if (head === 'topic') {
    if (!topicById.has(second)) return { kind: 'redirect', to: '#explore' };
    return { kind: 'topic', topicId: second, page: Number(third), scoped: scope === 'era' };
  }
  const tab = isTab(head) ? head : 'home';
  return { kind: 'tab', tab, sub: second, known: !head || tab === head };
}
