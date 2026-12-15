#!/usr/bin/env python3
"""explorer-src/ 의 파일을 모아 저장소 최상위에 explorer.html(WORLD EXPLORER)을 만들어요. 인터넷 없이 열리는 독립 실행 파일이에요.

지구본 탐험대(globe.html, globe-src/)는 그대로 두고, WORLD EXPLORER는 이 폴더에서만 고쳐요.
2026-12-15 지구본 탐험대 원본에서 갈라져 나왔어요(엔진 game.js 등은 이 폴더의 복사본).
주인공 모델만 globe-src/character/student.glb 를 읽기만 해서 같이 써요.

필요: three@0.159.0 의 build/three.min.js (없으면 npm 레지스트리에서 내려받아 .cache/ 에 둬요)
"""
import base64, io, json, os, sys, tarfile, urllib.request
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
THREE_VER = '0.159.0'
GLB = os.path.join(ROOT, 'globe-src', 'character', 'student.glb')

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

# RPG 파일. 이 순서대로 이어 붙여요
RPG_FILES = ['data.js', 'quests-data.js', 'codex-data.js', 'core.js', 'character.js', 'inventory.js', 'quest.js', 'npc.js', 'dialogue.js', 'codex.js', 'ui.js']
CONF = {'saveKey': 'world-explorer-v1', 'importKey': 'globe-explorer-v1', 'title': 'WORLD EXPLORER'}

def main():
    tpl = open(os.path.join(HERE, 'template.html'), encoding='utf-8').read()
    rd = lambda f: open(os.path.join(HERE, f), encoding='utf-8').read()
    b64 = lambda p: base64.b64encode(open(p, 'rb').read()).decode()
    png, lc, glb = b64(os.path.join(HERE, 'world.png')), b64(os.path.join(HERE, 'landcover.png')), b64(GLB)
    meta = json.loads(rd('meta.json'))
    data = f'const WORLD_PNG="data:image/png;base64,{png}";\nconst LANDCOVER_PNG="data:image/png;base64,{lc}";\nconst WORLD_META={json.dumps(meta, ensure_ascii=False)};\nconst RIVERS={rd("rivers.json")};\nconst STUDENT_GLB="{glb}";'
    rpg = '\n'.join(rd(os.path.join('rpg', f)) for f in RPG_FILES)
    conf = f'window.GAME_CONF = {json.dumps(CONF, ensure_ascii=False)};'
    parts = [('THREE', three_js()), ('GLTF', rd('gltf-loader.js')), ('DATA', data), ('MUSIC', rd('music.js')), ('CONTENT', rd('content.js')),
             ('CONF', conf), ('GAME', rd('game.js')), ('RPG', rpg)]
    for name, body in parts:
        assert '</script' not in body.lower(), name
        tag = f'<script>/*{name}*/</script>'
        assert tpl.count(tag) == 1, name
        tpl = tpl.replace(tag, f'<script>\n{body}\n</script>', 1)
    out = os.path.join(ROOT, 'explorer.html')
    open(out, 'w', encoding='utf-8').write(tpl)
    print(out, os.path.getsize(out) // 1024, 'KB')

if __name__ == '__main__':
    main()
