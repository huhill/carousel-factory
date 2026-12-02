"""app.js 를 역할별 모듈로 나누는 1회용 스크립트 (코드 내용은 그대로, 위치만 옮김).

사용법 (저장소 루트):  python tools/split_app.py
"""
import pathlib
import re

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC = ROOT / 'js' / 'app.js'
text = SRC.read_text(encoding='utf-8')
lines = text.split('\n')

# ── 1. 파일 맨 위 import 문 읽기: 이름 → (원래 import 경로) ──
header_end = 0
imports = {}
buf = ''
for i, line in enumerate(lines):
    if line.startswith('import') or buf:
        buf += line + '\n'
        if ';' in line:
            m = re.match(r"import\s*\{([^}]*)\}\s*from\s*'([^']+)';", buf.replace('\n', ' ').strip())
            assert m, buf
            for name in m.group(1).split(','):
                name = name.strip()
                if name:
                    imports[name] = m.group(2)
            buf = ''
            header_end = i + 1
        continue
    if line.strip() == '':
        continue
    break

# ── 2. 최상위 덩어리 나누기 (앞에 붙은 주석·빈 줄은 다음 선언에 포함) ──
TOP = re.compile(r"^(?:(?:async\s+)?function\s+([\w$]+)|(?:const|let)\s+([\w$]+)|(window|document)\.|(main)\(\);)")
chunks = []  # (name, kind, [lines])
pending = []
cur = None
for line in lines[header_end:]:
    m = TOP.match(line)
    if m:
        if cur:
            chunks.append(cur)
        name = m.group(1) or m.group(2) or m.group(3) or m.group(4)
        kind = 'call' if m.group(4) else ('stmt' if m.group(3) else 'decl')
        cur = [name, kind, pending + [line]]
        pending = []
    if not m:
        if cur is None:
            pending.append(line)
        else:
            cur[2].append(line)
if cur:
    chunks.append(cur)

# 덩어리 끝에 붙은 "다음 선언용 주석·빈 줄"을 다음 덩어리 앞으로 옮김
for idx in range(len(chunks) - 1):
    body = chunks[idx][2]
    tail = []
    while body and (body[-1].strip() == '' or body[-1].startswith(('//', '/**', ' *', ' */'))):
        # 함수 본문 안이 아니라 최상위 주석인지: 들여쓰기 없는 줄만
        if body[-1] and body[-1][0] == ' ' and not body[-1].startswith((' *', ' */')):
            break
        tail.insert(0, body.pop())
    # 주석 블록 중간에서 끊기지 않게: tail 이 ' *' 로 시작하면 '/**' 까지 포함되었는지 확인
    chunks[idx + 1][2] = tail + chunks[idx + 1][2]

# ── 3. 모듈 배정 ──
MODULES = {
    'app-state': ['$', 'DRAFT_KEY', 'API_KEY_KEY', 'store', 'uid', 'DEFAULT_ALIGN', 'ALIGNS', 'makeSlot', 'CENTER',
                  'UPSCALE_WARN', 'clamp01', 'isTouchDevice', 'layoutById', 'normalizeSchedule', 'makeBody',
                  'CREDIT_LAYOUTS', 'MAX_SCHEDULE_ROWS', 'COLOR_SWATCHES', 'state', 'loadDraft', 'saveTimer',
                  'saveDraft', 'clampSize', 'currentSize', 'slides', 'canHoldImage', 'usesImage', 'isUploaded',
                  'hasContent', 'AUTO_TEXT', 'isAutoColor', 'effectiveColors', 'brandColor', 'toneBase',
                  'currentModel', 'currentFonts'],
    'app-ui': ['notify', 'hideNotice', 'changed'],
    'app-settings': ['initEditor', 'refreshQualityOptions', 'HEAVY_QUALITIES', 'updateQualityNote', 'initFontPickers',
                     'initBrandColors', 'syncBrandColors', 'updateAlignButtons', 'updateFontSample', 'toggleSettings',
                     'updateKeyState'],
    'app-slides': ['openScheduleEditor', 'setBodyLayout', 'addBodySlide', 'enableReorder', 'moveBody', 'removeBody',
                   'addTile', 'getAddTile', 'renderScheduleEditor'],
    'app-cards': ['cards', 'syncCards', 'createCard', 'renderQueued', 'scheduleRender', 'renderNow', 'drawCard',
                  'cardRenderQueue', 'renderCardSoon', 'prepareFonts', 'updateCard', 'positionEditor', '@resize'],
    'app-media': ['MAX_UPLOAD_SIDE', 'hasFiles', 'setUploadedImage', '@dragover', '@drop'],
    'app-generate': ['pendingSlides', 'QUALITY_RANK', 'qualityFor', 'sizeKeyFor', 'usesReference', 'costOf',
                     'costText', 'updateActions', 'generate', 'renderToneStrip', 'reduceMotion', 'showLoader',
                     'updateLoader', 'hideLoader', 'generateOne'],
    'app-export': ['canvasBlob', 'fileName', 'downloadBlob', 'downloadZip'],
    'app-compose': ['initCompose', 'runCompose', 'applyComposition', 'initCaption', 'renderCaption', 'captionForCopy'],
    'app': ['main', '@main()'],
}
DESC = {
    'app-state': '상태 · 저장 · 장 목록 · 색/톤 계산 (다른 모듈이 공통으로 쓰는 값)',
    'app-ui': '알림 · 변경 처리 (저장 + 다시 그리기)',
    'app-settings': '설정 서랍: API 키 · 모델/품질 · 사이즈 · 폰트 · 정렬 · 브랜드 컬러',
    'app-slides': '장 관리: 추가 · 삭제 · 순서 끌기 · 형식 변경 · 일정 공지 편집',
    'app-cards': '카드: 그리기 · 상태 표시 · 카드 위 글자 편집 · 사진 위치/크기 조정',
    'app-media': '직접 넣는 사진: 파일 선택 · 끌어다 놓기',
    'app-generate': 'AI 이미지 생성 · 예상/실제 비용 · 톤 기준 표시 · 로딩 화면',
    'app-export': 'PNG · ZIP 다운로드',
    'app-compose': '원문으로 구성 · 인스타 캡션',
}

# 'window'/'document' 문장은 등장 순서로 이름 붙이기
stmt_names = iter(['@resize', '@dragover', '@drop'])
named = []
for name, kind, body in chunks:
    if kind == 'stmt':
        name = next(stmt_names)
    elif kind == 'call':
        name = '@main()'
    named.append((name, kind, body))

owner = {}
for mod, names in MODULES.items():
    for n in names:
        owner[n] = mod
unassigned = [n for n, _, _ in named if n not in owner]
assert not unassigned, f'배정 안 됨: {unassigned}'
declared = {n for n, k, _ in named if k == 'decl'}
assert declared | {'$'} >= {n for n in owner if not n.startswith('@')}, '목록에 없는 이름'

# ── 4. 모듈별 코드 만들기 ──
WORD = re.compile(r"[A-Za-z_][\w]*")


def uses(code):
    found = set(WORD.findall(code))
    if '$(' in code:
        found.add('$')
    return found


out = {}
for mod in MODULES:
    parts = [(n, k, b) for n, k, b in named if owner[n] == mod]
    code_lines = []
    for n, k, b in parts:
        b = list(b)
        if k == 'decl' and mod != 'app':
            # 첫 선언 줄 앞에 export (주석 줄은 건너뜀)
            for j, line in enumerate(b):
                if TOP.match(line):
                    b[j] = 'export ' + line
                    break
        code_lines += b
    code = '\n'.join(code_lines).strip('\n') + '\n'
    used = uses(code)
    own = {n for n, _, _ in parts}
    # 외부(config·render 등) import
    by_path = {}
    for name, path in imports.items():
        if name in used:
            by_path.setdefault(path, []).append(name)
    # 다른 app 모듈 import
    for name, m in owner.items():
        if name.startswith('@') or m == mod or name in own:
            continue
        if name in used:
            by_path.setdefault(f'./{m}.js', []).append(name)
    header = []
    if mod != 'app':
        header.append(f'// {DESC[mod]}\n')
    for path, names in by_path.items():
        names = sorted(set(names), key=lambda s: (s.lower(), s))
        joined = ', '.join(names)
        if len(joined) > 90:
            inner = ',\n  '.join(names)
            header.append(f"import {{\n  {inner},\n}} from '{path}';")
        else:
            header.append(f"import {{ {joined} }} from '{path}';")
    out[mod] = '\n'.join(header) + '\n\n' + code

for mod, code in out.items():
    (ROOT / 'js' / f'{mod}.js').write_text(code, encoding='utf-8', newline='')
    print(f'{mod}.js: {code.count(chr(10))} lines')
