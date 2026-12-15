// ---------------------------------------------------------------- WORLD EXPLORER: RPG 데이터 (선생님이 직접 고칠 수 있는 내용)
// 숫자·문구만 바꾸면 게임에 바로 반영돼요. id는 저장 기록에 남으니 한번 정한 뒤에는 바꾸지 말아 주세요.

// 능력치: 지금은 경험치 보너스에 쓰이고, 5단계(생존)·3단계(NPC 대화)부터 실제 판정에 더 쓰여요
const RPG_STATS = [
  { id: 'body', name: '체력', icon: '💪', d: '오래 걷고 험한 환경을 버티는 힘이에요. 생존 시스템에서 더위·추위·고산 피로를 덜 받게 돼요.' },
  { id: 'eye', name: '관찰', icon: '🔍', d: '새로운 곳을 알아보는 눈이에요. 1점마다 발견 경험치가 2%씩 늘어요.' },
  { id: 'mind', name: '지식', icon: '📚', d: '지리 개념을 이해하는 힘이에요. 1점마다 도감·퀘스트 경험치가 2%씩 늘어요(도감·퀘스트 단계부터).' },
  { id: 'talk', name: '교섭', icon: '🤝', d: '주민과 이야기하고 거래하는 힘이에요. NPC 대화와 퀘스트 보상에 쓰여요(3단계부터).' },
  { id: 'tech', name: '기술', icon: '🛠️', d: '장비를 다루는 솜씨예요. 장비 효과를 더 크게 받아요(5단계부터).' },
];

// 직업: 시작 능력치와 레벨이 오를 때 자라는 능력치, 특수 능력
// perk.kind: speed(걷기 속도 배율) · boatSpeed(배 속도 배율) · xp(그 종류 발견 경험치 배율)
const RPG_JOBS = [
  { id: 'explorer', name: '탐험가', icon: '🧭', base: { body: 3, eye: 2, mind: 1, talk: 1, tech: 1 }, grow: 'body',
    d: '어디든 먼저 가 보는 국제지리탐사대의 기본 직업이에요.',
    perk: { name: '강행군', d: '걷는 속도가 10% 빨라요.', kind: 'speed', mul: 1.1 } },
  { id: 'geographer', name: '지리학자', icon: '🗺️', base: { body: 1, eye: 2, mind: 3, talk: 1, tech: 1 }, grow: 'mind',
    d: '산맥·사막·하천·호수 같은 지형을 읽어 내는 전문가예요.',
    perk: { name: '지형 판독', d: '새 지형(산맥·사막·하천·호수·고원·화산·최고봉)을 발견하면 경험치가 50% 더 많아요.', kind: 'xp', on: 'geo', mul: 1.5 } },
  { id: 'meteorologist', name: '기상학자', icon: '🌦️', base: { body: 1, eye: 2, mind: 2, talk: 1, tech: 2 }, grow: 'mind',
    d: '기후와 날씨를 분석해 위험을 미리 알아채요. 자연재해 단계에서 경보를 먼저 받게 돼요.',
    perk: { name: '기후 분석', d: '새 기후 지역에 처음 들어가면 경험치가 50% 더 많아요.', kind: 'xp', on: 'climate', mul: 1.5 } },
  { id: 'ecologist', name: '생태학자', icon: '🌿', base: { body: 2, eye: 3, mind: 1, talk: 1, tech: 1 }, grow: 'eye',
    d: '식생과 생태계를 조사하고 보호하는 전문가예요.',
    perk: { name: '생태 조사', d: '기후 카드를 얻으면 경험치가 50% 더 많아요.', kind: 'xp', on: 'card', mul: 1.5 } },
  { id: 'diplomat', name: '외교관', icon: '🤝', base: { body: 1, eye: 1, mind: 2, talk: 3, tech: 1 }, grow: 'talk',
    d: '여러 나라 사람들과 이야기하며 문제를 풀어요. NPC 대화에서 더 많은 선택지를 얻게 돼요.',
    perk: { name: '국제 감각', d: '새 나라에 처음 들어가면 경험치가 50% 더 많아요.', kind: 'xp', on: 'country', mul: 1.5 } },
  { id: 'engineer', name: '기술자', icon: '⚙️', base: { body: 2, eye: 1, mind: 1, talk: 1, tech: 3 }, grow: 'tech',
    d: '장비와 교통수단을 손보는 전문가예요. 도시 건설 단계에서 시설을 더 싸게 지어요.',
    perk: { name: '엔진 정비', d: '배의 속도가 20% 빨라요.', kind: 'boatSpeed', mul: 1.2 } },
];

// 발견 경험치(직업 보너스·관찰 보너스를 곱하기 전)
const RPG_XP = { country: 20, climate: 30, geo: 15, ocean: 10, card: 100, landmark: 80, airport: 25, equator: 40, tropic: 25, polar: 60 };
// 레벨 n → n+1에 필요한 경험치
const rpgXpNeed = (lv) => 100 + (lv - 1) * 60;
const RPG_MAX_LEVEL = 30;

// 장비 칸
const RPG_SLOTS = [
  { id: 'head', name: '머리', icon: '🧢' },
  { id: 'body', name: '옷', icon: '🧥' },
  { id: 'feet', name: '신발', icon: '🥾' },
  { id: 'tool', name: '도구', icon: '🧭' },
  { id: 'pack', name: '보조', icon: '🎒' },
];

// 아이템. slot이 있으면 장비, use가 있으면 소모품. env: 효과가 필요한 환경(5단계 생존 시스템에서 실제로 적용돼요)
const RPG_ITEMS = [
  { id: 'compass', name: '탐험용 나침반', icon: '🧭', slot: 'tool', env: '어디서나', d: '방위를 알려 줘요. 목적지 화살표의 기본 도구예요.', geo: '방위와 위도·경도' },
  { id: 'map', name: '세계 지도', icon: '🗺️', slot: 'pack', env: '어디서나', d: '미니맵의 바탕이 되는 지도예요.', geo: '지도의 투영법과 축척' },
  { id: 'canteen', name: '사막 탐험용 물통', icon: '🫗', slot: 'pack', env: '건조 기후(BW·BS)', d: '증발량이 강수량보다 많은 건조 기후에서 수분이 줄어드는 속도를 늦춰 줘요.', geo: '건조 기후와 오아시스' },
  { id: 'sunhat', name: '챙 넓은 모자', icon: '👒', slot: 'head', env: '사막·열대', d: '강한 햇볕을 가려 체온이 오르는 것을 막아요. 사막 사람들이 온몸을 가리는 헐렁한 옷을 입는 까닭과 같아요.', geo: '건조 기후의 의복' },
  { id: 'raincoat', name: '우비', icon: '🧥', slot: 'body', env: '열대 우림·몬순(Af·Am)', d: '오후마다 쏟아지는 스콜과 우기의 큰비 속에서 체온과 이동 속도를 지켜 줘요.', geo: '열대 기후의 강수 특성' },
  { id: 'parka', name: '극지방 방한복', icon: '🧥', slot: 'body', env: '냉대·한대(Dw·Df·ET·EF)', d: '영하 수십 ℃의 추위에서 체온을 지켜 줘요. 시베리아와 극지방 탐험의 필수품이에요.', geo: '냉대·한대 기후와 의복' },
  { id: 'boots', name: '산악 등반화', icon: '🥾', slot: 'feet', env: '산지·고산(H)', d: '가파른 비탈에서 덜 미끄러지고 덜 느려져요.', geo: '산지 지형과 경사' },
  { id: 'climbkit', name: '산악 등반 장비', icon: '🧗', slot: 'tool', env: '고산(H)', d: '로프와 피켈이에요. 험한 고산 지대를 오를 때 필요해요.', geo: '신기 습곡 산지' },
  { id: 'oxygen', name: '산소통', icon: '🫁', slot: 'pack', env: '해발 약 3,000m 이상', d: '공기가 희박한 고산에서 숨쉬기를 도와줘요. 고도가 높을수록 기압과 산소가 줄어들어요.', geo: '고도와 기압·기온' },
  { id: 'gps', name: 'GPS 장비', icon: '📡', slot: 'tool', env: '어디서나', d: '인공위성 신호로 지금 위치의 위도·경도를 정확히 알려 줘요.', geo: '위치와 지리 정보 체계(GIS)' },
  { id: 'ration', name: '비상 식량', icon: '🥫', use: 'food', stack: true, d: '배고픔을 달래 줘요. 생존 시스템에서 체력을 회복해요.', geo: '지역별 주식과 식생활' },
  { id: 'medkit', name: '구급상자', icon: '🩹', use: 'heal', stack: true, d: '다쳤을 때 체력을 회복해요. 재난 현장에서 주민을 도울 때도 써요.', geo: '자연재해와 대피' },
];

// 아이템 얻는 곳: 시작 물품, 레벨 보상, 기후 카드 보상(그 기후에서 쓰이는 장비)
const RPG_START_ITEMS = [['compass', 1], ['map', 1], ['ration', 3], ['medkit', 1]];
const RPG_LEVEL_ITEMS = { 2: ['canteen'], 3: ['boots'], 4: ['gps'], 5: ['medkit', 'ration'], 6: ['oxygen'], 8: ['climbkit'] };
const RPG_CARD_ITEMS = { BW: 'sunhat', BS: 'canteen', Af: 'raincoat', Am: 'raincoat', Dw: 'parka', Df: 'parka', ET: 'parka', EF: 'parka', H: 'oxygen' };

// 업적: test(s)가 참이 되면 달성. s = { countries, climates, geos, oceans, cards, landmarks, airports, continents, level, equator, polar }
// title이 있으면 칭호를 얻어요
const RPG_ACHIEVEMENTS = [
  { id: 'border5', icon: '🛂', name: '국경을 넘다', d: '나라 5곳을 방문해요.', test: (s) => s.countries >= 5, title: '국경 너머', xp: 50 },
  { id: 'border20', icon: '🌐', name: '세계 여행자', d: '나라 20곳을 방문해요.', test: (s) => s.countries >= 20, title: '세계 여행자', xp: 150 },
  { id: 'climate7', icon: '🌡️', name: '기후 순례', d: '서로 다른 기후 7가지를 지나요.', test: (s) => s.climates >= 7, title: '기후 탐구자', xp: 100 },
  { id: 'climate14', icon: '🎓', name: '기후 박사', d: '14가지 기후를 모두 지나요.', test: (s) => s.climates >= 14, title: '기후 박사', xp: 300 },
  { id: 'cont3', icon: '🧳', name: '대륙을 건너', d: '대륙 3곳을 밟아요.', test: (s) => s.continents >= 3, xp: 80 },
  { id: 'cont6', icon: '🌏', name: '여섯 대륙', d: '남극을 뺀 여섯 대륙을 모두 밟아요.', test: (s) => s.continents6 >= 6, title: '대륙 횡단자', xp: 250 },
  { id: 'geo10', icon: '⛰️', name: '지형 관찰자', d: '산맥·사막·하천·호수 같은 지형 10곳을 지나요.', test: (s) => s.geos >= 10, title: '지형 관찰자', xp: 100 },
  { id: 'ocean5', icon: '⛵', name: '항해사', d: '바다 5곳을 배로 지나요.', test: (s) => s.oceans >= 5, title: '항해사', xp: 100 },
  { id: 'card7', icon: '🃏', name: '카드 수집가', d: '기후 카드 7장을 모아요.', test: (s) => s.cards >= 7, xp: 100 },
  { id: 'lm10', icon: '🏛️', name: '문화 탐방가', d: '랜드마크 10곳을 발견해요.', test: (s) => s.landmarks >= 10, title: '문화 탐방가', xp: 150 },
  { id: 'air3', icon: '✈️', name: '하늘길 개척자', d: '서로 다른 공항 3곳에 내려요.', test: (s) => s.airports >= 3, title: '하늘길 개척자', xp: 80 },
  { id: 'equator', icon: '🟥', name: '적도를 넘다', d: '적도(위도 0°)를 건너 반대쪽 반구로 가요. 남반구와 북반구는 계절이 반대예요.', test: (s) => s.equator, title: '두 반구의 탐험가', xp: 60 },
  { id: 'polar', icon: '🧊', name: '극권 진입', d: '북극권이나 남극권(위도 66.5°)을 넘어가요. 여름엔 해가 지지 않는 백야가 있어요.', test: (s) => s.polar, title: '극지 탐험가', xp: 80 },
  { id: 'lv5', icon: '⭐', name: '숙련 탐험가', d: '레벨 5가 돼요.', test: (s) => s.level >= 5, title: '숙련 탐험가' },
  { id: 'lv10', icon: '🌟', name: '베테랑 탐험가', d: '레벨 10이 돼요.', test: (s) => s.level >= 10, title: '베테랑 탐험가' },
];
const RPG_DEFAULT_TITLE = '신입 탐험가';
