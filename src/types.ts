// 콘텐츠 데이터(src/data)와 화면 로직이 함께 쓰는 타입.

/** 설명 카드 본문. 문자열은 문단, 배열은 "라벨｜설명" 형식의 요점 목록이다. */
export type LessonBody = string | string[];

/** 개념 카드 묶음(주제). 설명 카드 여러 장 뒤에 확인 퀴즈 한 장이 붙는다. */
export interface Topic {
  id: string;
  era: string;
  title: string;
  summary: string;
  /** 원본 요약노트의 PDF 쪽 번호(표지 포함). */
  pages: number[];
  /** 요약노트 외에 참고한 자료. */
  sources?: string[];
  lessons: [title: string, body: LessonBody][];
  quiz: [prompt: string, options: string[], correct: number, explanation: string];
}

/** 퀴즈 탭, 릴스 확인 퀴즈, 오답 복습이 함께 쓰는 문항. */
export interface Question {
  id: string;
  era: string;
  topic: string;
  prompt: string;
  options: string[];
  /** 0부터 시작하는 정답 위치. */
  correct: number;
  explanation: string;
  theme?: string;
  clue?: string;
  source?: string;
  /** 릴스 확인 퀴즈라면 해당 주제 id. */
  topicId?: string;
  /** 한능검 회차와 문항 번호. */
  round?: number;
  number?: number;
  points?: number;
  page?: number;
  /** 원문 이미지를 보여 주는 기출 문항. */
  original?: boolean;
  image?: string;
  width?: number;
  height?: number;
}

export interface Wallpaper {
  id: string;
  title: string;
  path: string;
  thumb: string;
  /** 사진 위·아래 가장자리에서 뽑은 색. 사진 밖 여백을 채운다. */
  top: string;
  bottom: string;
  /** 보상 배경이면 시대와 열리는 데 필요한 기출 문제 수. 기본 배경은 없다. */
  era?: string;
  required?: number;
}
