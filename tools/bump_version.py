"""배포 전에 실행: 모든 JS/CSS 주소에 ?v=<버전>을 붙여 브라우저 캐시를 무효화합니다.

GitHub Pages는 파일을 10분간 캐시합니다. 버전이 없으면 배포 직후 새 파일과
예전 파일이 섞여 로드되어 페이지가 깨질 수 있습니다.

사용법 (저장소 루트에서):
    python tools/bump_version.py
"""
import pathlib
import re
import time

ROOT = pathlib.Path(__file__).resolve().parent.parent
VERSION = time.strftime("%Y%m%d%H%M%S")

# JS 안의 상대 경로 import:  from './x.js'  /  from '../x.js'  /  import('./x.js')
JS_IMPORT = re.compile(r"""((?:from|import)\s*\(?\s*['"])(\.{1,2}/[^'"?]+\.js)(\?v=[^'"]*)?(['"])""")
# index.html 의 로컬 js/css
HTML_ASSET = re.compile(r"""((?:src|href)=")((?:js|css)/[^"?]+\.(?:js|css))(\?v=[^"]*)?(")""")


def bump(path: pathlib.Path, pattern: re.Pattern) -> int:
    text = path.read_text(encoding="utf-8")
    new, count = pattern.subn(lambda m: f"{m.group(1)}{m.group(2)}?v={VERSION}{m.group(4)}", text)
    if new != text:
        path.write_text(new, encoding="utf-8", newline="")
    return count


total = bump(ROOT / "index.html", HTML_ASSET)
for js in sorted((ROOT / "js").rglob("*.js")):
    total += bump(js, JS_IMPORT)
print(f"version {VERSION}: {total} references updated")
