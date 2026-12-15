#!/usr/bin/env python3
"""globe-src/ 의 파일을 모아 저장소 최상위에 globe.html(지구본 탐험대)과 explorer.html(WORLD EXPLORER, RPG 포함)을 만들어요.
둘 다 인터넷 없이 열리는 독립 실행 파일이에요.

필요: globe-src/three.min.js (three@0.159.0, npm 패키지의 build/three.min.js)
      없으면 npm 레지스트리에서 내려받아요.
      globe-src/gltf-loader.js (three@0.159.0 의 GLTFLoader 를 전역 THREE 에 붙여 묶은 파일)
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

# explorer.html(WORLD EXPLORER)에만 들어가는 RPG 파일. 이 순서대로 이어 붙여요
RPG_FILES = ['core.js']
EXPLORER_CONF = {'saveKey': 'world-explorer-v1', 'importKey': 'globe-explorer-v1', 'title': 'WORLD EXPLORER'}

def build(tpl, parts, out):
    for name, body in parts:
        assert '</script' not in body.lower(), name
        tag = f'<script>/*{name}*/</script>'
        # 내용이 없는 자리(globe.html의 CONF·RPG)는 줄째 지워요
        tpl = tpl.replace(tag, f'<script>\n{body}\n</script>', 1) if body else tpl.replace(tag + '\n', '', 1)
    open(out, 'w', encoding='utf-8').write(tpl)
    print(out, os.path.getsize(out) // 1024, 'KB')

def main():
    tpl = open(os.path.join(HERE, 'template.html'), encoding='utf-8').read()
    png = base64.b64encode(open(os.path.join(HERE, 'world.png'), 'rb').read()).decode()
    meta = json.load(open(os.path.join(HERE, 'meta.json'), encoding='utf-8'))
    lc = base64.b64encode(open(os.path.join(HERE, 'landcover.png'), 'rb').read()).decode()
    rivers = open(os.path.join(HERE, 'rivers.json'), encoding='utf-8').read()
    glb = base64.b64encode(open(os.path.join(HERE, 'character', 'student.glb'), 'rb').read()).decode()
    data = f'const WORLD_PNG="data:image/png;base64,{png}";\nconst LANDCOVER_PNG="data:image/png;base64,{lc}";\nconst WORLD_META={json.dumps(meta, ensure_ascii=False)};\nconst RIVERS={rivers};\nconst STUDENT_GLB="{glb}";'
    content = open(os.path.join(HERE, 'content.js'), encoding='utf-8').read()
    game = open(os.path.join(HERE, 'game.js'), encoding='utf-8').read()
    music = open(os.path.join(HERE, 'music.js'), encoding='utf-8').read()
    three = three_js()
    gltf = open(os.path.join(HERE, 'gltf-loader.js'), encoding='utf-8').read()
    common = [('THREE', three), ('GLTF', gltf), ('DATA', data), ('MUSIC', music), ('CONTENT', content), ('GAME', game)]
    # 1) 지구본 탐험대: 예전과 같은 게임(RPG 없음)
    build(tpl, [('CONF', '')] + common + [('RPG', '')], os.path.join(ROOT, 'globe.html'))
    # 2) WORLD EXPLORER: 같은 엔진 + RPG. 저장 칸이 따로라서 지구본 탐험대 기록을 고치지 않아요
    rpg = '\n'.join(open(os.path.join(HERE, 'rpg', f), encoding='utf-8').read() for f in RPG_FILES)
    conf = f'window.GAME_CONF = {json.dumps(EXPLORER_CONF, ensure_ascii=False)};'
    etpl = tpl.replace('<title>지구본 탐험대</title>', f"<title>{EXPLORER_CONF['title']}</title>", 1).replace('href="globe.webmanifest"', 'href="explorer.webmanifest"', 1)
    etpl = etpl.replace('<h1>지구본 탐험대</h1>', '<h1>WORLD EXPLORER</h1>', 1)
    build(etpl, [('CONF', conf)] + common + [('RPG', rpg)], os.path.join(ROOT, 'explorer.html'))

if __name__ == '__main__':
    main()
