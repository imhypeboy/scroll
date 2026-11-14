const questions = [
  {
    id: 'sejong', era: '조선', theme: '문화', topic: '조선의 문자와 학문',
    prompt: '다음 단서에 해당하는 조선의 왕은?',
    clue: '집현전을 정비하고, 백성이 쉽게 익힐 수 있는 새 문자를 만들어 반포했다.',
    options: ['태종', '세종', '성종', '정조'], correct: 1,
    explanation: '세종은 집현전을 정비해 학문 연구를 지원하고, 1443년 훈민정음을 창제해 1446년에 반포했어요.',
    source: 'https://contents.history.go.kr/mobile/kc/view.do?levelId=kc_n305800',
  },
  {
    id: 'jinheung', era: '고대', theme: '정치', topic: '삼국의 영토 경쟁',
    prompt: '다음 단서에 해당하는 신라의 왕은?',
    clue: '한강 유역을 확보하고 새로 넓힌 영토를 돌아보며 북한산 등에 순수비를 세웠다.',
    options: ['지증왕', '법흥왕', '신문왕', '진흥왕'], correct: 3,
    explanation: '진흥왕은 한강 유역을 확보하고 영토를 확장했어요. 북한산 순수비는 그가 새로 확보한 지역을 순수한 사실을 보여 줘요.',
    source: 'https://contents.history.go.kr/mobile/kc/view.do?levelId=kc_n101750',
  },
  {
    id: 'gyujanggak', era: '조선', theme: '정치', topic: '조선 후기의 개혁',
    prompt: '다음 정책을 추진한 왕은?',
    clue: '규장각을 설치하고 초계문신제를 시행해 젊은 문신을 교육했다.',
    options: ['정조', '영조', '숙종', '광해군'], correct: 0,
    explanation: '정조는 규장각을 설치했어요. 초계문신제를 통해 젊은 문신을 선발하고 학문을 교육했어요.',
    source: 'https://contents.history.go.kr/front/hm/view.do?levelId=hm_098_0025',
  },
  {
    id: 'balhae', era: '고대', theme: '정치', topic: '남북국 시대',
    prompt: '다음 단서에 해당하는 나라는?',
    clue: '대조영이 세웠으며, 이후 상경 용천부를 수도로 삼기도 했다.',
    options: ['고구려', '백제', '발해', '고려'], correct: 2,
    explanation: '대조영은 고구려 유민과 말갈인을 모아 발해를 세웠어요. 상경 용천부는 발해의 대표적인 수도예요.',
    source: 'https://contents.history.go.kr/front/hm/view.do?levelId=hm_030_0060',
  },
  {
    id: 'gabo', era: '근현대', theme: '사회', topic: '개항기의 개혁',
    prompt: '갑오개혁기에 추진한 내용은?',
    clue: '1894년, 군국기무처를 중심으로 정치와 사회 제도를 개혁했다.',
    options: ['골품제를 정비했다', '과전법을 실시했다', '양반 중심의 신분제를 폐지했다', '홍문관을 설치했다'], correct: 2,
    explanation: '갑오개혁은 양반 중심의 신분제를 폐지했어요. 이는 차별적인 신분 질서를 바꾸려는 사회 개혁이었어요.',
    source: 'https://contents.history.go.kr/front/ta/print.do?levelId=ta_h52_0040_0030_0030&whereStr=',
  },
  {
    id: 'provisional', era: '근현대', theme: '독립운동', topic: '1919년의 독립운동',
    prompt: '다음 단서에 해당하는 조직은?',
    clue: '3·1 운동을 계기로 1919년 중국 상하이에서 수립되었다.',
    options: ['신민회', '대한민국 임시 정부', '독립협회', '신간회'], correct: 1,
    explanation: '3·1 운동을 계기로 독립운동을 조직적으로 이끌기 위해 상하이에 대한민국 임시 정부가 수립됐어요.',
    source: 'https://contents.history.go.kr/mobile/ta/view.do?levelId=ta_h31_0070_0020_0030',
  },
];

const concepts = [
  {
    id: 'letters', era: '조선', theme: '문화', topic: '훈민정음의 창제와 반포',
    terms: [['창제 · 1443년', '세종이 새 문자를 만들었어요.'], ['반포 · 1446년', '세종이 새 문자를 세상에 알렸어요. 같은 해에 창제 원리를 풀이한 『훈민정음』 해례본이 완성됐어요.']],
    source: 'https://contents.history.go.kr/mobile/kc/view.do?levelId=kc_r300900',
  },
  {
    id: 'kings', era: '고대', theme: '정치', topic: '법흥왕과 진흥왕',
    terms: [['법흥왕', '중앙집권 체제를 정비해 신라의 기반을 다졌어요.'], ['진흥왕', '한강 유역을 차지하고 영토를 넓혔어요. 북한산 순수비는 진흥왕과 연결해 기억해요.']],
    source: 'https://contents.history.go.kr/mobile/kc/view.do?levelId=kc_n101750',
  },
  {
    id: 'march', era: '근현대', theme: '독립운동', topic: '3·1 운동과 대한민국 임시 정부',
    terms: [['3·1 운동 · 1919년 3월', '국내외로 퍼져 나간 독립 만세 운동이에요.'], ['상하이 임시 정부 수립 · 1919년 4월', '3·1 운동을 계기로 조직적인 독립운동을 위한 정부가 세워졌어요.']],
    source: 'https://contents.history.go.kr/mobile/ta/view.do?levelId=ta_h31_0070_0020_0030',
  },
];
