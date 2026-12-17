# 試し/字の束/切り出す.py : 字の束を作る Python の係(設計書_字の束.md 3-3)。試し/字を束にする.mjs が呼ぶ。人が直接は動かさない。
# 動かすのは 工房の 出力/字の道具/venv の python だけ(fonttools 4.69.1・brotli 1.2.1)。外へ通信しない。書くのは頼みに書いた道だけ。
#   python 切り出す.py 記録 <頼みの json>  … 今の細かい枚から、枚ごとの字(cmap)・機能(feature)・名前の番号を記録する
#   python 切り出す.py 作る <頼みの json>  … 元の字(ttf)から、束ごとに字を切り出して woff2 を書く
import sys, json, os
import fontTools
import brotli
from fontTools.ttLib import TTFont
from fontTools import subset

WANT_FONTTOOLS = '4.69.1'
WANT_BROTLI = '1.2.1'  # woff2 を書く部品。版が違うと中身が変わり、指紋がそろわない


def ranges(cps):
    a = sorted(set(cps))
    out = []
    i = 0
    while i < len(a):
        j = i
        while j + 1 < len(a) and a[j + 1] == a[j] + 1:
            j += 1
        out.append(f'U+{a[i]:x}' if i == j else f'U+{a[i]:x}-{a[j]:x}')
        i = j + 1
    return ', '.join(out)


def parse(r):
    s = set()
    for p in r.split(','):
        p = p.strip()
        if not p:
            continue
        p = p[2:] if p[:2].upper() == 'U+' else p
        a, _, b = p.partition('-')
        s.update(range(int(a, 16), int(b or a, 16) + 1))
    return s


def feats(t, tag):
    if tag not in t or not t[tag].table.FeatureList:
        return []
    return sorted({r.FeatureTag for r in t[tag].table.FeatureList.FeatureRecord})


def record(job):
    # job: { 枚: [{名前, 道}], 出す: 道 }
    out = {}
    for c in job['枚']:
        t = TTFont(c['道'])
        out[c['名前']] = {
            'cmap': ranges(t.getBestCmap().keys()),
            'GSUB': feats(t, 'GSUB'),
            'GPOS': feats(t, 'GPOS'),
            '名前の番号': sorted({n.nameID for n in t['name'].names}),
            '表': sorted(k for k in t.keys() if k != 'GlyphOrder'),
        }
    with open(job['出す'], 'w', encoding='utf-8', newline='\n') as f:
        json.dump(out, f, ensure_ascii=False, indent=1)
        f.write('\n')


def make(job):
    # job: { 元: ttf の道, 束: [{ 出す: 道, 字: "U+…", GSUB: [...], GPOS: [...], 名前の番号: [...], 表: [...] }] }
    for b in job['束']:
        font = TTFont(job['元'], recalcTimestamp=False)  # head の時刻を元の字のまま(今の細かい枚と同じ。作るたびに指紋が変わらない)
        opts = subset.Options()
        opts.flavor = 'woff2'
        opts.layout_features = sorted(set(b['GSUB']) | set(b['GPOS']))
        opts.name_IDs = b['名前の番号']
        opts.name_languages = ['*']
        opts.name_legacy = False  # 今の細かい枚(Google の配った枚)は、古い Mac の形の名前(platform 1)を持たない
        opts.notdef_outline = True
        opts.glyph_names = True  # 今の細かい枚は、字の名前を持つ(post の形 2.0)
        opts.hinting = False
        opts.legacy_kern = False
        opts.drop_tables = sorted(set(font.keys()) - set(b['表']) - {'GlyphOrder'}) + subset.Options().drop_tables
        sub = subset.Subsetter(opts)
        sub.populate(unicodes=sorted(parse(b['字'])))
        sub.subset(font)
        font.flavor = 'woff2'
        os.makedirs(os.path.dirname(b['出す']), exist_ok=True)
        font.save(b['出す'], reorderTables=True)


if __name__ == '__main__':
    if fontTools.version != WANT_FONTTOOLS:
        print(f'止めました: fonttools の版が {fontTools.version} です({WANT_FONTTOOLS} を使う)', file=sys.stderr)
        sys.exit(2)
    if brotli.__version__ != WANT_BROTLI:
        print(f'止めました: brotli の版が {brotli.__version__} です({WANT_BROTLI} を使う)', file=sys.stderr)
        sys.exit(2)
    mode, path = sys.argv[1], sys.argv[2]
    with open(path, encoding='utf-8') as f:
        job = json.load(f)
    if mode == '記録':
        record(job)
    elif mode == '作る':
        make(job)
    else:
        print('使い方: 切り出す.py 記録|作る <頼みの json>', file=sys.stderr)
        sys.exit(2)
