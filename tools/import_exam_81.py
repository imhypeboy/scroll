"""Import all 50 original questions and the official answer/point pairs.

Usage: python tools/import_exam_81.py question.pdf answers.pdf
Requires pdfplumber and Pillow. Source PDFs stay outside the repository.
"""
import hashlib
import json
import re
import sys
from pathlib import Path

import pdfplumber
from PIL import Image, ImageChops, ImageDraw

ROOT = Path(__file__).resolve().parents[1]
ERAS = [0] * 3 + [1] * 4 + [2] * 3 + [3] * 3 + [8] + [3] * 4 + [4] * 9 + [5] * 7 + [6] * 9 + [7] * 6 + [8]


def main(question_path, answer_path):
    answers = {}
    with pdfplumber.open(answer_path) as pdf:
        for page in pdf.pages:
            for number, answer, points in re.findall(r'\b(\d{1,2})\s+([①②③④⑤])\s+([123])\b', page.extract_text()):
                number = int(number)
                if number in answers:
                    raise ValueError(f'Duplicate answer: {number}')
                answers[number] = ('①②③④⑤'.index(answer) + 1, int(points))
    assert set(answers) == set(range(1, 51)), 'Must have exactly 50 answers'
    assert sum(points for _, points in answers.values()) == 100
    assert len(ERAS) == 50
    dest = ROOT / 'public/exam-images/81'
    dest.mkdir(parents=True, exist_ok=True)
    rows = {}
    texts = {}
    with pdfplumber.open(question_path) as pdf:
        for page_no, page in enumerate(pdf.pages, 1):
            words = page.extract_words()
            starts = [w for w in words if re.fullmatch(r'\d{1,2}\.', w['text'])
                      and min(abs(w['x0'] - 42.5197), abs(w['x0'] - 374.1732)) < 1
                      and abs(w['height'] - 18) < 1]
            # PDF 벡터 글자를 4배(288dpi)로 직접 렌더링한다. 기존 WebP를 확대하지 않는다.
            image = page.to_image(resolution=288).original.convert('RGB')
            scale = image.width / page.width
            for w in starts:
                n = int(w['text'][:-1])
                assert n not in rows
                x0, x1 = (39, 357) if w['x0'] < 300 else (371, 692)
                following = [s['top'] - 12 for s in starts if abs(s['x0'] - w['x0']) < 1 and s['top'] > w['top'] + 1]
                y0, y1 = w['top'] - 6, min(following + [975])
                crop = image.crop(tuple(round(v * scale) for v in (x0, y0, x1, y1)))
                mask = ImageChops.difference(crop, Image.new('RGB', crop.size, 'white')).convert('L').point(lambda v: 255 if v > 18 else 0)
                bbox = mask.getbbox()
                assert bbox and crop.height > 100
                crop = crop.crop((0, 0, crop.width, min(crop.height, bbox[3] + 12)))
                crop.save(dest / f'{n}.webp', 'WEBP', quality=94, method=6)
                answer, points = answers[n]
                rows[n] = [ERAS[n-1], answer, points, page_no, crop.width, crop.height]
                text = page.crop((x0, y0, x1, y1)).extract_text()
                assert re.match(rf'{n}\.', text), f'Missing header: {n}'
                assert all(c in text for c in '①②③④⑤'), f'Missing options: {n}'
                texts[n] = text
    assert set(rows) == set(range(1, 51)), 'Must export all 50 questions'
    target = ROOT / 'src/data/examOriginal.ts'
    source = target.read_text(encoding='utf8')
    block = '  81: [\n' + ''.join(f'    {json.dumps(rows[n])}, // {n}번\n' for n in range(1, 51)) + '  ],\n'
    source = source.replace('68~80회', '68~81회')
    if re.search(r'^  81:', source, re.M):
        source, count = re.subn(r'^  81: \[\n.*?^  \],\n', lambda _: block, source, count=1, flags=re.M | re.S)
        assert count == 1
    else:
        source = source.replace('\n};\n\nconst examAnswerOptions', '\n' + block + '};\n\nconst examAnswerOptions')
    target.write_text(source, encoding='utf8')
    tmp = ROOT / 'tmp/pdfs'
    tmp.mkdir(parents=True, exist_ok=True)
    (tmp / '81-questions.json').write_text(json.dumps(texts, ensure_ascii=False, indent=2), encoding='utf8')
    thumbs = Image.new('RGB', (5 * 220, 10 * 320), '#ddd')
    for n in range(1, 51):
        thumb = Image.open(dest / f'{n}.webp').convert('RGB')
        thumb.thumbnail((210, 292))
        x, y = ((n-1) % 5)*220, ((n-1)//5)*320
        thumbs.paste(thumb, (x, y+20))
        ImageDraw.Draw(thumbs).text((x+4, y+2), str(n), fill='black')
    thumbs.save(tmp / '81-contact.jpg', quality=90)
    manifest = {'round': 81, 'count': 50, 'points': 100, 'render_dpi': 288, 'webp_quality': 94, 'question_sha256': hashlib.sha256(Path(question_path).read_bytes()).hexdigest(), 'answers_sha256': hashlib.sha256(Path(answer_path).read_bytes()).hexdigest(), 'era_counts': {str(e): ERAS.count(e) for e in set(ERAS)}}
    (ROOT / 'docs/exam-81-import.json').write_text(json.dumps(manifest, indent=2) + '\n', encoding='utf8')
    print(json.dumps(manifest))


if __name__ == '__main__':
    main(*sys.argv[1:])
