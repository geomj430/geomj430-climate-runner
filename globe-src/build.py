#!/usr/bin/env python3
"""globe-src/ 의 파일을 모아 저장소 최상위에 globe.html(독립 실행 파일)을 만들어요.

필요: globe-src/three.min.js (three@0.159.0, npm 패키지의 build/three.min.js)
      없으면 npm 레지스트리에서 내려받아요.
      globe-src/gltf-loader.js (three@0.159.0 의 GLTFLoader 를 전역 THREE 에 붙여 묶은 파일)
      globe-src/fonts/ (이름표·제목 글꼴 주아. npm @fontsource/jua 6.0.0 의 한글 전체·라틴 woff2, SIL OFL 1.1)
      globe-src/character/student.glb (주인공 캐릭터, character/build_student.py 로 블렌더에서 만들어요)
"""
import base64, io, json, os, sys, tarfile, urllib.request
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
THREE_VER = '0.159.0'

def three_js():
    cache = os.path.join(HERE, '.cache', f'three-{THREE_VER}.min.js')
    if not os.path.exists(cache):
        os.makedirs(os.path.dirname(cache), exist_ok=True)
        url = f'https://registry.npmjs.org/three/-/three-{THREE_VER}.tgz'
        data = urllib.request.urlopen(url).read()
        with tarfile.open(fileobj=io.BytesIO(data)) as t:
            js = t.extractfile('package/build/three.min.js').read()
        open(cache, 'wb').write(js)
    return open(cache, encoding='utf-8').read()

def font_css():
    # 주아를 통째로 넣어요. 구글 글꼴은 한글을 100여 조각으로 나눠 그때그때 받아서,
    # 한 번만 그리는 캔버스 이름표에서는 아직 못 받은 글자만 다른 글꼴로 그려졌어요.
    def face(name, extra=''):
        b = base64.b64encode(open(os.path.join(HERE, 'fonts', name), 'rb').read()).decode()
        return f'@font-face{{font-family:"Jua";font-style:normal;font-weight:400;font-display:block;src:url(data:font/woff2;base64,{b}) format("woff2");{extra}}}'
    return face('jua-korean.woff2') + '\n' + face('jua-latin.woff2', 'unicode-range:U+20-5F,U+61-7E,U+A0,U+201C-201D')

def main():
    tpl = open(os.path.join(HERE, 'template.html'), encoding='utf-8').read()
    png = base64.b64encode(open(os.path.join(HERE, 'world.png'), 'rb').read()).decode()
    meta = json.load(open(os.path.join(HERE, 'meta.json'), encoding='utf-8'))
    lc = base64.b64encode(open(os.path.join(HERE, 'landcover.png'), 'rb').read()).decode()
    hw = base64.b64encode(open(os.path.join(HERE, 'hawaii.png'), 'rb').read()).decode()
    wd = base64.b64encode(open(os.path.join(HERE, 'wetdry.png'), 'rb').read()).decode()
    rivers = open(os.path.join(HERE, 'rivers.json'), encoding='utf-8').read()
    glb = base64.b64encode(open(os.path.join(HERE, 'character', 'student.glb'), 'rb').read()).decode()
    data = f'const WORLD_PNG="data:image/png;base64,{png}";\nconst LANDCOVER_PNG="data:image/png;base64,{lc}";\nconst WETDRY_PNG="data:image/png;base64,{wd}";\nconst HAWAII_PNG="data:image/png;base64,{hw}";\nconst WORLD_META={json.dumps(meta, ensure_ascii=False)};\nconst RIVERS={rivers};\nconst STUDENT_GLB="{glb}";'
    content = open(os.path.join(HERE, 'content.js'), encoding='utf-8').read()
    game = open(os.path.join(HERE, 'game.js'), encoding='utf-8').read()
    music = open(os.path.join(HERE, 'music.js'), encoding='utf-8').read()
    animals = open(os.path.join(HERE, 'animals.js'), encoding='utf-8').read()
    trees = open(os.path.join(HERE, 'trees.js'), encoding='utf-8').read()
    npc = open(os.path.join(HERE, 'npc.js'), encoding='utf-8').read()
    assert '/*FONTS*/' in tpl
    tpl = tpl.replace('/*FONTS*/', font_css(), 1)
    three = three_js()
    gltf = open(os.path.join(HERE, 'gltf-loader.js'), encoding='utf-8').read()
    for name, body in (('THREE', three), ('GLTF', gltf), ('DATA', data), ('MUSIC', music), ('CONTENT', content), ('ANIMALS', animals), ('NPC', npc), ('TREES', trees), ('GAME', game)):
        assert '</script' not in body.lower(), name
        tpl = tpl.replace(f'<script>/*{name}*/</script>', f'<script>\n{body}\n</script>', 1)
    out = os.path.join(ROOT, 'globe.html')
    open(out, 'w', encoding='utf-8').write(tpl)
    print(out, os.path.getsize(out) // 1024, 'KB')

if __name__ == '__main__':
    main()
