// 학습 콘텐츠: 기후 설명과 나라 이름

// 학교에서 배우는 14가지 기후 구분
// 쾨펜 기후 자료(31가지)를 아래처럼 묶고, 해발 약 2,000m 이상(극지방 빙설 제외)은 고산 기후로 나눠요.
const CLIMATES = [
  {id:"Af", ko:"열대 우림 기후", color:"#2e9b55", rule:"가장 추운 달 18℃ 이상, 1년 내내 비가 많아요", d:"1년 내내 덥고 비가 많아요. 오후마다 소나기(스콜)가 내리고 키 큰 나무가 빽빽한 밀림이 펼쳐져요."},
  {id:"Am", ko:"열대 몬순 기후", color:"#4fb86a", rule:"짧은 건기가 있지만 1년 강수량이 아주 많아요", d:"짧은 건기가 있지만 계절풍(몬순)이 불 때 엄청난 비가 내려요. 벼농사가 활발해요."},
  {id:"Aw", ko:"열대 사바나 기후", color:"#b3d65a", rule:"우기와 건기가 뚜렷해요", d:"우기와 건기가 뚜렷해요. 키 큰 풀 사이로 나무가 드문드문 서 있고 야생 동물이 풀과 물을 따라 이동해요."},
  {id:"BW", ko:"사막 기후", color:"#f3d27c", rule:"1년 강수량이 약 250mm보다 적어요", d:"비가 거의 오지 않고 낮과 밤의 기온 차가 커요. 모래·자갈·암석 사막이 펼쳐지고 오아시스 둘레에서 농사를 지어요."},
  {id:"BS", ko:"스텝 기후", color:"#e0b36a", rule:"1년 강수량이 약 250~500mm예요", d:"사막보다 비가 조금 더 와서 짧은 풀이 자라는 초원이에요. 유목이나 대규모 밀 농사가 이루어져요."},
  {id:"Cs", ko:"지중해성 기후", color:"#e6df6e", rule:"여름은 건조하고 겨울에 비가 와요", d:"여름은 덥고 건조하며 겨울은 온화하고 비가 와요. 올리브·포도 같은 나무 작물을 기르는 수목 농업이 발달해요."},
  {id:"Cfb", ko:"서안 해양성 기후", color:"#4fa58f", rule:"비가 고르게 오고 여름이 선선해요(가장 따뜻한 달 22℃ 미만)", d:"편서풍과 난류 덕에 겨울은 온화하고 여름은 선선해요. 비가 1년 내내 조금씩 자주 와서 목초지가 늘 푸르러요."},
  {id:"Cw", ko:"온대 겨울 건조 기후", color:"#9ed98c", rule:"겨울은 건조하고 여름에 비가 많아요", d:"계절풍 때문에 여름은 덥고 비가 많으며 겨울은 건조해요. 벼농사가 활발해요."},
  {id:"Cfa", ko:"온난 습윤 기후", color:"#6cc9a0", rule:"비가 고르게 오고 여름이 무더워요(가장 따뜻한 달 22℃ 이상)", d:"여름은 무덥고 비가 1년 내내 고르게 와요. 대륙 동쪽 해안에 많이 나타나요."},
  {id:"Dw", ko:"냉대 겨울 건조 기후", color:"#94aee6", rule:"겨울이 길고 춥고 매우 건조해요", d:"겨울이 길고 매우 춥고 건조하며, 여름에 비가 몰려 와요. 시베리아 동부·만주·한반도 북부에 나타나요."},
  {id:"Df", ko:"냉대 습윤 기후", color:"#63b7c7", rule:"겨울이 길고 춥지만 1년 내내 비나 눈이 와요", d:"1년 내내 비나 눈이 고르게 와요. 바늘잎나무 숲(타이가)이 넓게 펼쳐져 임업이 발달해요."},
  {id:"ET", ko:"툰드라 기후", color:"#b9c3cc", rule:"가장 따뜻한 달 평균 0~10℃", d:"짧은 여름에 땅 표면만 녹아 이끼와 풀이 자라요. 나무가 자라지 못해 순록 유목과 사냥을 해요."},
  {id:"EF", ko:"빙설 기후", color:"#f2f8fc", rule:"가장 따뜻한 달 평균 0℃ 미만", d:"1년 내내 두꺼운 얼음과 눈으로 덮여 있어요. 사람이 살기 어려워 연구 기지만 있어요."},
  {id:"H", ko:"고산 기후", color:"#b49ad6", rule:"해발 고도가 높아(약 2,000m 이상) 같은 위도보다 서늘해요", d:"높이 올라갈수록 기온이 낮아져요. 열대의 고산 지역은 1년 내내 봄처럼 선선한 상춘 기후가 나타나 고산 도시가 발달했어요. 낮과 밤의 기온 차가 커요."}
];
const CLIMATE = Object.fromEntries(CLIMATES.map((c) => [c.id, c]));
const climateGroup = (id) => (id === "H" ? "H" : id[0]);
const HIGHLAND_M = 2000;
const KOPPEN_TO_CLIMATE = {Af:"Af", Am:"Am", Aw:"Aw", As:"Aw", BWh:"BW", BWk:"BW", BSh:"BS", BSk:"BS", Csa:"Cs", Csb:"Cs", Csc:"Cs", Cwa:"Cw", Cwb:"Cw", Cwc:"Cw", Cfa:"Cfa", Cfb:"Cfb", Cfc:"Cfb", ET:"ET", EF:"EF"};
for (const a of "swf") for (const b of "abcd") KOPPEN_TO_CLIMATE["D" + a + b] = a === "w" ? "Dw" : "Df";

const GROUP_INFO = {
  A:{name:"열대 기후", emoji:"🌴", rule:"가장 추운 달 평균 기온 18℃ 이상", life:"1년 내내 더워요. 바람이 잘 통하는 집, 얇은 옷, 쌀·카사바 같은 작물이 많아요."},
  B:{name:"건조 기후", emoji:"🏜️", rule:"1년 강수량보다 증발량이 많음", life:"물이 귀해요. 흙벽돌 집, 온몸을 가리는 헐렁한 옷, 유목과 오아시스 농업이 발달해요."},
  C:{name:"온대 기후", emoji:"🌸", rule:"가장 추운 달 평균 -3℃~18℃", life:"사계절이 비교적 뚜렷하고 살기 좋아 인구가 많이 모여 살아요."},
  D:{name:"냉대 기후", emoji:"🌲", rule:"가장 추운 달 -3℃ 미만, 가장 따뜻한 달 10℃ 이상", life:"겨울이 길고 추워요. 바늘잎나무(타이가) 숲, 두꺼운 옷과 이중창이 필요해요."},
  E:{name:"한대 기후", emoji:"🧊", rule:"가장 따뜻한 달 평균 기온 10℃ 미만", life:"나무가 자라지 못해요. 사냥과 순록 유목, 털가죽 옷으로 추위를 견뎌요."},
  H:{name:"고산 기후", emoji:"🏔️", rule:"해발 고도가 높은 곳", life:"공기가 희박하고 일교차가 커요. 라마·야크를 기르고, 판초처럼 입고 벗기 쉬운 옷을 입어요."}
};

const COUNTRY_KO = {"Afghanistan":"아프가니스탄","Albania":"알바니아","Algeria":"알제리","Angola":"앙골라","Antarctica":"남극","Argentina":"아르헨티나","Armenia":"아르메니아","Australia":"오스트레일리아","Austria":"오스트리아","Azerbaijan":"아제르바이잔","Bahamas":"바하마","Bangladesh":"방글라데시","Belarus":"벨라루스","Belgium":"벨기에","Belize":"벨리즈","Benin":"베냉","Bhutan":"부탄","Bolivia":"볼리비아","Bosnia and Herz.":"보스니아 헤르체고비나","Botswana":"보츠와나","Brazil":"브라질","Brunei":"브루나이","Bulgaria":"불가리아","Burkina Faso":"부르키나파소","Burundi":"부룬디","Cambodia":"캄보디아","Cameroon":"카메룬","Canada":"캐나다","Central African Rep.":"중앙아프리카 공화국","Chad":"차드","Chile":"칠레","China":"중국","Colombia":"콜롬비아","Congo":"콩고","Costa Rica":"코스타리카","Croatia":"크로아티아","Cuba":"쿠바","Cyprus":"키프로스","Czechia":"체코","Côte d'Ivoire":"코트디부아르","Dem. Rep. Congo":"콩고민주공화국","Denmark":"덴마크","Djibouti":"지부티","Dominican Rep.":"도미니카 공화국","Ecuador":"에콰도르","Egypt":"이집트","El Salvador":"엘살바도르","Eq. Guinea":"적도 기니","Eritrea":"에리트레아","Estonia":"에스토니아","Ethiopia":"에티오피아","Falkland Is.":"포클랜드 제도","Fiji":"피지","Finland":"핀란드","Fr. S. Antarctic Lands":"프랑스령 남방 지역","France":"프랑스","Gabon":"가봉","Gambia":"감비아","Georgia":"조지아","Germany":"독일","Ghana":"가나","Greece":"그리스","Greenland":"그린란드","Guatemala":"과테말라","Guinea":"기니","Guinea-Bissau":"기니비사우","Guyana":"가이아나","Haiti":"아이티","Honduras":"온두라스","Hungary":"헝가리","Iceland":"아이슬란드","India":"인도","Indonesia":"인도네시아","Iran":"이란","Iraq":"이라크","Ireland":"아일랜드","Israel":"이스라엘","Italy":"이탈리아","Jamaica":"자메이카","Japan":"일본","Jordan":"요르단","Kazakhstan":"카자흐스탄","Kenya":"케냐","Kosovo":"코소보","Kuwait":"쿠웨이트","Kyrgyzstan":"키르기스스탄","Laos":"라오스","Latvia":"라트비아","Lebanon":"레바논","Lesotho":"레소토","Liberia":"라이베리아","Libya":"리비아","Lithuania":"리투아니아","Luxembourg":"룩셈부르크","Macedonia":"북마케도니아","Madagascar":"마다가스카르","Malawi":"말라위","Malaysia":"말레이시아","Mali":"말리","Mauritania":"모리타니","Mexico":"멕시코","Moldova":"몰도바","Mongolia":"몽골","Montenegro":"몬테네그로","Morocco":"모로코","Mozambique":"모잠비크","Myanmar":"미얀마","N. Cyprus":"북키프로스","Namibia":"나미비아","Nepal":"네팔","Netherlands":"네덜란드","New Caledonia":"누벨칼레도니","New Zealand":"뉴질랜드","Nicaragua":"니카라과","Niger":"니제르","Nigeria":"나이지리아","North Korea":"북한","Norway":"노르웨이","Oman":"오만","Pakistan":"파키스탄","Palestine":"팔레스타인","Panama":"파나마","Papua New Guinea":"파푸아뉴기니","Paraguay":"파라과이","Peru":"페루","Philippines":"필리핀","Poland":"폴란드","Portugal":"포르투갈","Puerto Rico":"푸에르토리코","Qatar":"카타르","Romania":"루마니아","Russia":"러시아","Rwanda":"르완다","S. Sudan":"남수단","Saudi Arabia":"사우디아라비아","Senegal":"세네갈","Serbia":"세르비아","Sierra Leone":"시에라리온","Slovakia":"슬로바키아","Slovenia":"슬로베니아","Solomon Is.":"솔로몬 제도","Somalia":"소말리아","Somaliland":"소말릴란드","South Africa":"남아프리카 공화국","South Korea":"대한민국","Spain":"에스파냐","Sri Lanka":"스리랑카","Sudan":"수단","Suriname":"수리남","Sweden":"스웨덴","Switzerland":"스위스","Syria":"시리아","Taiwan":"타이완","Tajikistan":"타지키스탄","Tanzania":"탄자니아","Thailand":"타이","Timor-Leste":"동티모르","Togo":"토고","Trinidad and Tobago":"트리니다드 토바고","Tunisia":"튀니지","Turkey":"튀르키예","Turkmenistan":"투르크메니스탄","Uganda":"우간다","Ukraine":"우크라이나","United Arab Emirates":"아랍에미리트","United Kingdom":"영국","United States of America":"미국","Uruguay":"우루과이","Uzbekistan":"우즈베키스탄","Vanuatu":"바누아투","Venezuela":"베네수엘라","Vietnam":"베트남","W. Sahara":"서사하라","Yemen":"예멘","Zambia":"잠비아","Zimbabwe":"짐바브웨","eSwatini":"에스와티니"};
