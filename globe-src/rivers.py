#!/usr/bin/env python3
"""rivers.json: 대륙별 주요 하천의 물길 좌표를 만들어요.

원본: Natural Earth 1:50m·1:10m rivers_lake_centerlines (공공 저작물)
  github.com/nvkelso/natural-earth-vector 의 geojson/ne_50m_rivers_lake_centerlines.geojson, ne_10m_...
사용법: python3 rivers.py <50m geojson> <10m geojson>
"""
import json, os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
# 영어 이름(조각) → 한국어 강 이름, 굵기(1 큰 강, 2 보통)
NAMES = {
  '나일강': (1, ['Nile', 'Victoria Nile', 'Albert Nile', 'Bahr el Jebel', 'El Bahr el Abyad', 'Rosetta Branch', 'Damietta Branch', 'Kagera']),
  '청나일강': (2, ['El Bahr el Azraq', 'Abay']),
  '아마존강': (1, ['Amazonas', 'Ucayali', 'Marañón']),
  '네그루강': (2, ['Negro']), '마데이라강': (2, ['Madeira', 'Mamoré', 'Guaporé']),
  '파라나강': (1, ['Paraná', 'Paranaíba']), '오리노코강': (2, ['Orinoco']), '상프란시스쿠강': (2, ['São  Francisco']),
  '양쯔강(창장)': (1, ['Chang Jiang', 'Yangtze', 'Jinsha', 'Tongtian', 'Tuotuo']), '황허강': (1, ['Huang']),
  '메콩강': (1, ['Mekong', 'Lancang']), '시장강': (2, ['Xi']), '홍강': (2, ['Hong']),
  '미시시피강': (1, ['Mississippi']), '미주리강': (1, ['Missouri', 'Madison']), '오하이오강': (2, ['Ohio']),
  '리오그란데강': (2, ['Rio Grande']), '콜로라도강': (2, ['Colorado']), '컬럼비아강': (2, ['Columbia']),
  '세인트로렌스강': (2, ['St. Lawrence']), '허드슨강': (2, ['Hudson']), '매켄지강': (1, ['Mackenzie', 'Slave', 'Peace']), '유콘강': (2, ['Yukon']),
  '콩고강': (1, ['Congo', 'Lualaba']), '니제르강': (1, ['Niger']), '잠베지강': (2, ['Zambezi']), '오렌지강': (2, ['Orange']),
  '림포포강': (2, ['Limpopo']), '세네갈강': (2, ['Sénégal']),
  '도나우강(다뉴브강)': (1, ['Danube', 'Donau', 'Borcea', 'Bratul Chillia', 'Bratul Sulina', 'Bratul Sfintu Gheorghe']),
  '라인강': (2, ['Rhine', 'Rhein', 'Rhin', 'Waal', 'Lek', 'Nederrijn']), '볼가강': (1, ['Volga']), '드니프로강': (2, ['Dnipro', 'Dnepre']),
  '돈강': (2, ['Don']), '엘베강': (2, ['Elbe']), '센강': (2, ['Seine']), '템스강': (2, ['Thames']), '루아르강': (2, ['Loire']),
  '포강': (2, ['Po']), '론강': (2, ['Rhône']), '비스와강': (2, ['Vistula']), '우랄강': (2, ['Ural']),
  '오비강': (1, ['Ob']), '이르티시강': (2, ['Irtysh', 'Ertis', 'Ertix']), '예니세이강': (1, ['Yenisey', 'Verkhniy Yenisey', 'Malyy Yenisey']),
  '레나강': (1, ['Lena', 'Bykovskaya Protoka', 'Olenekskaya Protoka', 'Trofimovskaya Protoka', 'Tumatskaya Protoka']),
  '앙가라강': (2, ['Angara']), '아무르강(헤이룽강)': (1, ['Amur', 'Heilong Jiang', 'Argun’']), '콜리마강': (2, ['Kolyma']), '셀렝가강': (2, ['Selenge (Selenga)']),
  '갠지스강': (1, ['Ganges']), '브라마푸트라강': (2, ['Brahmaputra', 'Yarlung', 'Dihang']), '인더스강': (2, ['Indus', 'Shiquan']),
  '에야와디강': (2, ['Ayeyarwady', 'Irrawaddy Delta', 'Nmai']), '살윈강(누강)': (2, ['Salween', 'Nu']),
  '유프라테스강': (2, ['Euphrates', 'Al Furat', 'Firat']), '티그리스강': (2, ['Tigris', 'Dicle']), '샤트알아랍강': (2, ['Shatt al Arab']),
  '아무다리야강': (2, ['Amu  Darya', 'Panj']), '시르다리야강': (2, ['Syr Darya', 'Naryn']), '타림강': (2, ['Tarim']), '요르단강': (2, ['Jordan']),
  '머리강': (2, ['Murray']), '달링강': (2, ['Darling', 'Barwon']),
}
# Natural Earth에 없는 강: 지도를 보고 대략적인 물길을 직접 넣었어요 (위도, 경도)
MANUAL = {
  '대동강': (2, [[[40.05, 126.95], [39.88, 126.7], [39.75, 126.32], [39.55, 126.05], [39.43, 125.93], [39.2, 125.8], [39.02, 125.75], [38.9, 125.62], [38.78, 125.5], [38.72, 125.38]]]),
}
KOREA = {'한강': (2, ['Han', 'Namhan']), '낙동강': (2, ['Nakdong']), '압록강': (2, ['Yalu']), '두만강': (2, ['Tumen'])}
def lines_of(g):
    if g is None: return []
    return [g['coordinates']] if g['type'] == 'LineString' else g['coordinates']
def simplify(pts, tol):
    if len(pts) < 3: return pts
    (y0, x0), (y1, x1) = pts[0], pts[-1]; dx, dy = x1 - x0, y1 - y0; L = (dx * dx + dy * dy) ** 0.5 or 1e-9
    i, dm = 0, -1
    for k in range(1, len(pts) - 1):
        d = abs(dy * (pts[k][1] - x0) - dx * (pts[k][0] - y0)) / L
        if d > dm: i, dm = k, d
    if dm <= tol: return [pts[0], pts[-1]]
    return simplify(pts[:i + 1], tol)[:-1] + simplify(pts[i:], tol)
def collect(path, table, out):
    lookup = {en: (ko, rank) for ko, (rank, ens) in table.items() for en in ens}
    for f in json.load(open(path, encoding='utf-8'))['features']:
        nm = f['properties'].get('name')
        if nm not in lookup: continue
        ko, rank = lookup[nm]
        for ln in lines_of(f['geometry']):
            pts = simplify([[round(c[1], 3), round(c[0], 3)] for c in ln], 0.02)
            if len(pts) >= 2: out.setdefault(ko, {'n': ko, 'r': rank, 'l': []})['l'].append(pts)
def main(p50, p10):
    out = {}
    collect(p50, NAMES, out)
    collect(p10, KOREA, out)
    for ko, (rank, lines) in MANUAL.items(): out[ko] = {'n': ko, 'r': rank, 'l': lines}
    # 'Han'이라는 이름은 중국의 한강(한수이, 양쯔강 지류)에도 있어서, 경도 120°보다 서쪽 물길은 따로 나눠요
    han = out.get('한강')
    if han:
        cn = [ln for ln in han['l'] if ln[0][1] < 120]
        han['l'] = [ln for ln in han['l'] if ln[0][1] >= 120]
        if cn: out['한강(한수이)'] = {'n': '한강(한수이)', 'r': han['r'], 'l': cn}
    res = list(out.values())
    path = os.path.join(HERE, 'rivers.json')
    json.dump(res, open(path, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    print(len(res), 'rivers', sum(len(p) for r in res for p in r['l']), 'points', os.path.getsize(path) // 1024, 'KB')
    missing = [k for k in list(NAMES) + list(KOREA) + list(MANUAL) if k not in out]
    if missing: print('missing', missing)
if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
