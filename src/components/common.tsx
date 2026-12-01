// 여러 화면이 함께 쓰는 조각.
import type { ReactNode } from 'react';
import { ALL_ERAS, GOAL, cardIds, eraKey, eraShort } from '../lib/content';
import { cardDone, progressLabel, todayCount, topicDone, topicHref } from '../lib/progress';
import { useAppState } from '../store';
import type { Question, Topic } from '../types';
import { Icon, type IconName } from './Icon';

/** 주제 카드 진도를 칸으로 보여 준다. */
export function Segments({ topic }: { topic: Topic }) {
  const concept = useAppState((state) => state.concept);
  return (
    <span className="segments" aria-hidden="true">
      {cardIds(topic).map((id) => <span key={id} className={'seg' + (cardDone(concept, id) ? ' is-done' : '')} />)}
    </span>
  );
}

export function TopicRow({ topic }: { topic: Topic }) {
  const concept = useAppState((state) => state.concept);
  const done = topicDone(concept, topic);
  return (
    <li>
      <a className="row" href={topicHref(concept, topic)} data-era={eraKey(topic.era)}>
        <span className="era-badge" aria-hidden="true">{eraShort(topic.era)}</span>
        <span className="row-main"><strong>{topic.title}</strong><span>{topic.summary}</span></span>
        <span className={'row-meta num' + (done ? ' is-done' : '')}>{done && <Icon name="check" className="icon-sm" />}{progressLabel(concept, topic)}</span>
      </a>
    </li>
  );
}

export function GoalCard() {
  const count = useAppState((state) => todayCount(state.record));
  const shown = Math.min(count, GOAL);
  return (
    <section className="goal" aria-label="오늘의 목표">
      <div className="goal-row"><strong>오늘의 목표</strong><span className="goal-num num"><b>{shown}</b>/ {GOAL}문제</span></div>
      <div className="bar" role="progressbar" aria-label="오늘 푼 문제" aria-valuemin={0} aria-valuemax={GOAL} aria-valuenow={shown}>
        <span style={{ width: Math.min(100, count / GOAL * 100) + '%' }} />
      </div>
      <p>{count >= GOAL ? '오늘의 목표를 달성했어요.' : '퀴즈 ' + (GOAL - count) + '문제만 더 풀면 오늘 목표를 채워요.'}</p>
      <a className="btn btn-primary" href="#quiz">퀴즈 풀기</a>
    </section>
  );
}

export function EraChips({ eras, selected, label, onSelect }: { eras: string[]; selected: string; label: string; onSelect: (era: string) => void }) {
  return (
    <div className="chips" role="group" aria-label={label}>
      {[ALL_ERAS, ...eras].map((era) => (
        <button key={era} type="button" className="chip" aria-pressed={era === selected} onClick={() => onSelect(era)}>{era}</button>
      ))}
    </div>
  );
}

export function Empty({ icon, title, text, children }: { icon: IconName; title: string; text: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <Icon name={icon} />
      <h2 tabIndex={-1}>{title}</h2>
      <p>{text}</p>
      {children}
    </div>
  );
}

/** 보기 버튼. 답을 고른 뒤에는 정답과 내 답을 표시하고 잠근다. */
export function Options({ item, onChoose }: { item: Question; onChoose: (index: number) => void }) {
  const choice = useAppState((state) => state.answers).get(item.id);
  const answered = choice !== undefined;
  const mark = (name: IconName, label: string) => (
    <span className="option-mark"><Icon name={name} />{item.original ? <span className="sr-only">{label}</span> : label}</span>
  );
  return (
    <div className={'options' + (item.original ? ' exam-choices' : '')} role="group" aria-label="보기">
      {item.options.map((option, index) => {
        const right = answered && index === item.correct;
        const wrong = answered && index === choice && !right;
        return (
          <button key={index} type="button" className={'option' + (right ? ' is-right' : wrong ? ' is-wrong' : '')} disabled={answered} onClick={() => onChoose(index)}>
            <span className="option-num num" aria-hidden="true">{index + 1}</span>
            <span className={item.original ? 'sr-only' : 'option-text'}>{option}</span>
            {right ? mark('check', '정답') : wrong ? mark('x', '내 답') : null}
          </button>
        );
      })}
    </div>
  );
}

/** 답을 고른 뒤의 정답·해설. children은 아래에 붙는 링크 버튼이다. */
export function Feedback({ item, children }: { item: Question; children: ReactNode }) {
  const choice = useAppState((state) => state.answers).get(item.id);
  if (choice === undefined) return null;
  const ok = choice === item.correct;
  return (
    <div className={'feedback ' + (ok ? 'is-ok' : 'is-bad')} tabIndex={-1}>
      <h3>
        <Icon name={ok ? 'check' : 'x'} />
        {ok ? '정답이에요' : '정답은 ' + (item.original ? item.options[item.correct] : (item.correct + 1) + '번 ' + item.options[item.correct])}
      </h3>
      <p>{item.explanation}</p>
      <div className="feedback-links">{children}</div>
    </div>
  );
}

/** 탭 화면 안에서 요소에 초점을 옮기고 보이게 한다. */
export function focusIn(selector: string) {
  const target = document.getElementById('view')?.querySelector<HTMLElement>(selector);
  if (!target) return;
  target.focus({ preventScroll: true });
  target.scrollIntoView({ block: 'nearest' });
}
