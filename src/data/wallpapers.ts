// The last two values are the muted colors sampled from each photo’s top and bottom.
// [시대, id, 제목, 필요한 문제 수, 위쪽 색, 아래쪽 색]
export type WallpaperEntry = [era: string, id: string, title: string, milestone: number, top: string, bottom: string];

export const homeWallpapers: WallpaperEntry[] = [
  ["선사·여러 나라","neolithic-potter","신석기 마을의 토기 장인",5,"#1b1c1c","#332e29"],
  ["선사·여러 나라","dolmen","고인돌을 세우는 사람들",15,"#3d3c3e","#333029"],
  ["고대","goguryeo-mural","고구려 고분 벽화를 그리다",5,"#161310","#312c27"],
  ["고대","mireuksa","미륵사에 사리를 봉안하다",15,"#373a40","#413d3a"],
  ["남북국","cheonghaejin","청해진의 아침",5,"#24262a","#282523"],
  ["남북국","balhae","발해 건국을 앞두고",15,"#25272c","#151412"],
  ["고려","gwiju","귀주에서 전열을 살피는 강감찬",5,"#373c43","#242323"],
  ["고려","sambyeolcho","삼별초, 제주 해안을 지키다",15,"#373b43","#171616"],
  ["고려","sambyeolcho-battle","삼별초의 해안 전투",15,"#3b3b3f","#1b1918"],
  ["조선","hunminjeongeum","세종과 훈민정음",5,"#171210","#1d1b1a"],
  ["조선","joseon-navy","이순신과 조선 수군",15,"#393c41","#1b1a1a"],
  ["개화기","bobingsa","항구에 선 보빙사",5,"#333a48","#191919"],
  ["개화기","korean-empire","대한제국의 황제 의례",15,"#333a48","#383432"],
  ["일제강점기","march-first","탑골공원의 만세 함성",5,"#323233","#181817"],
  ["일제강점기","provisional-government","대한민국 임시정부의 기록",15,"#161210","#1b1714"],
  ["대한민국","republic-1948","1948년, 대한민국 정부 수립",5,"#30394a","#302d2d"],
  ["대한민국","dabudong","1950년, 다부동 전투",10,"#2f364b","#332f2b"],
  ["대한민국","seoul-recapture","1950년, 9·28 서울 수복",15,"#373c43","#242322"],
  ["대한민국","gwanghwamun-2026","2026년, 광화문의 가을 저녁",20,"#333a47","#282727"],
  ["대한민국","world-cup-friends","2002년, 친구들과 시청 앞에서",25,"#131314","#262425"],
  ["대한민국","world-cup-crowd","2002년, 서울 도심의 붉은 함성",25,"#111016","#2d2423"],
];
