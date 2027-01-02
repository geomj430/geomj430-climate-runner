#!/usr/bin/env python3
"""러너의 픽셀 그림 코드(이 폴더의 *.js)와 픽셀 글꼴을 index.html, climate-runner.html에 넣는다.
사용: python3 runner-src/build.py   (두 파일의 PX-BEGIN ~ PX-END, PXFONT 사이만 바꾼다)"""
import base64, pathlib, re
D = pathlib.Path(__file__).parent; R = D.parent; rd = lambda n: (D / n).read_text(encoding='utf-8').rstrip()
art = '\n'.join(rd(n) for n in ('kit.js', 'sprites.js', 'scenes.js', 'actors.js', 'build-art.js'))
js = ('/*PX-BEGIN*/\n/* ---------- 픽셀 그림: runner-src/ 에서 만든 코드라 여기서 고치지 말고 runner-src/build.py 로 다시 넣기 ---------- */\n'
      'const PX = (() => {\nconst ART = () => {\n' + art + '\n};\nconst A = ART();\n' + rd('view.js') + '\n})();\n/*PX-END*/')
font = 'runner-src/galmuri11.woff2'; b64 = base64.b64encode((R / font).read_bytes()).decode()
for name, url in (('index.html', font), ('climate-runner.html', 'data:font/woff2;base64,' + b64)):
    p = R / name; s = p.read_text(encoding='utf-8')
    s, n = re.subn(r'/\*PX-BEGIN\*/.*?/\*PX-END\*/', lambda m: js, s, flags=re.S); assert n == 1, name
    s, n = re.subn(r'<style id="pxfont">.*?</style>', lambda m: '<style id="pxfont">/* 갈무리11 © 2019–2025 Lee Minseo (quiple@quiple.dev), SIL Open Font License 1.1 */\n@font-face{font-family:Galmuri11;font-display:swap;src:url(' + url + ') format("woff2")}</style>', s, flags=re.S); assert n == 1, name
    p.write_text(s, encoding='utf-8'); print(name, len(s) // 1024, 'KB')
