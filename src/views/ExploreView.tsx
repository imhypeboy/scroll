import { flushSync } from 'react-dom';
import { EraChips, Segments, focusIn } from '../components/common';
import { Icon } from '../components/Icon';
import { ALL_ERAS, eraKey, topicEras, topics } from '../lib/content';
import { topicDone, topicHref } from '../lib/progress';
import { setExploreEra, useAppState } from '../store';
import type { Topic } from '../types';

export function ExploreView() {
  const concept = useAppState((state) => state.concept);
  const all = concept.era === ALL_ERAS;
  const eras = all ? topicEras : [concept.era];
  const doneCount = (list: Topic[]) => list.filter((topic) => topicDone(concept, topic)).length;

  const select = (era: string) => {
    flushSync(() => setExploreEra(era));
    focusIn('.chip[aria-pressed="true"]');
  };

  return (
    <>
      <header className="page-head"><h1>릴스</h1><span className="num">주제 {doneCount(topics)} / {topics.length} 완료</span></header>
      <EraChips eras={topicEras} selected={concept.era} label="시대 선택" onSelect={select} />
      {eras.map((era) => {
        const list = topics.filter((topic) => topic.era === era);
        return (
          <section key={era} aria-label={era}>
            <div className="section-head is-strong" data-era={eraKey(era)}>
              <h2><span className="era-dot" aria-hidden="true" />{era}</h2>
              <span className="num">{doneCount(list)}/{list.length}</span>
            </div>
            <ul className="tiles">
              {list.map((topic) => (
                <li key={topic.id}>
                  {/* 시대를 골랐으면 릴스도 그 시대 안에서만 넘긴다. */}
                  <a className="tile" href={topicHref(concept, topic) + (all ? '' : '/era')} data-era={eraKey(topic.era)}>
                    <strong className="tile-title">{topic.title}</strong>
                    <span className="tile-sub">{topic.summary}</span>
                    <span className="tile-foot">
                      <Segments topic={topic} />
                      {topicDone(concept, topic) && <><Icon name="check" /><span className="sr-only">완료</span></>}
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </>
  );
}
