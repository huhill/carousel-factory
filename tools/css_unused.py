"""style.css 에서 HTML·JS 어디에도 나오지 않는 클래스/ID 를 쓰는 규칙을 찾아 지움.

사용법 (저장소 루트):
  python tools/css_unused.py          # 지울 대상만 보여줌
  python tools/css_unused.py --apply  # 실제로 지움
"""
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
CSS = ROOT / 'css' / 'style.css'

# HTML·JS 에 나오는 모든 단어 (클래스 이름은 문자열·템플릿 안에 있으므로 단어 단위로 수집)
words = set()
for f in [ROOT / 'index.html', *sorted((ROOT / 'js').rglob('*.js'))]:
    words |= set(re.findall(r'[A-Za-z][\w-]*', f.read_text(encoding='utf-8')))

css = CSS.read_text(encoding='utf-8')


# 단어는 코드에 남아 있지만(변수 이름 등) 실제로 그 클래스를 가진 요소가 없는 선택자
KNOWN_DEAD = {
    '.layout': '왼쪽 패널 화면의 2단 배치 (지금은 .workspace)',
    '.editor': '왼쪽 입력 패널 (지금은 카드에서 바로 작성)',
    '.slide-meta .label': '장 번호는 카드 위 도구 막대(.card-tools)로 옮겨짐',
    '.workspace > .settings-drawer': '설정 창은 이제 상단 바(.actions) 안에 있음',
}


def selector_dead(sel):
    if sel in KNOWN_DEAD:
        return [KNOWN_DEAD[sel]]
    names = re.findall(r'[.#]([A-Za-z][\w-]*)', re.sub(r'\[[^\]]*\]', '', sel))
    return [n for n in names if n not in words]


out = []
removed = []
i = 0
n = len(css)


def parse_block(start, depth=0):
    """start 위치부터 닫는 } 전까지 규칙들을 처리해 남길 텍스트를 돌려줌"""
    res = []
    pos = start
    while pos < n:
        # 주석·공백은 그대로
        m = re.compile(r'\s+|/\*.*?\*/', re.S).match(css, pos)
        if m:
            res.append(m.group(0))
            pos = m.end()
            continue
        if css[pos] == '}':
            return ''.join(res), pos + 1
        brace = css.index('{', pos)
        prelude = css[pos:brace]
        if prelude.strip().startswith('@'):
            inner, end = parse_block(brace + 1, depth + 1)
            if inner.strip():
                res.append(prelude + '{' + inner + '}')
            else:
                removed.append(prelude.strip() + ' { (비게 됨) }')
            pos = end
            continue
        close = css.index('}', brace)
        body = css[brace + 1:close]
        sels = [s.strip() for s in prelude.split(',')]
        keep = [s for s in sels if not selector_dead(s)]
        dead = [s for s in sels if selector_dead(s)]
        for s in dead:
            removed.append(f'{s}   ← 없음: {", ".join(selector_dead(s))}')
        if keep:
            lead = prelude[:len(prelude) - len(prelude.lstrip())]
            res.append(lead + ', '.join(keep) + (' ' if prelude.endswith(' ') else '') + '{' + body + '}')
        pos = close + 1
    return ''.join(res), pos


result, _ = parse_block(0)
result = re.sub(r'\n{3,}', '\n\n', result)
print(f'지울 선택자 {len(removed)}개')
for r in removed:
    print('  -', r)
if '--apply' in sys.argv:
    CSS.write_text(result, encoding='utf-8', newline='')
    print('적용함')
