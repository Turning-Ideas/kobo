# 試し/字の束/比べる.py : 今の細かい枚と、作った束を比べる(設計書_字の束.md 6 章 C2・C3・C4)。読むだけ。違いが 1 つでもあれば終わりの番号 1。
# 試し/字を束にする.mjs が、束を public/ に入れる前に自動で呼ぶ。動かすのは 出力/字の道具/venv の python。
#   python 比べる.py <頼みの json>
#   頼み: { 古い: [{名前, 道, 範囲}], 新しい: [{名前, 道, 範囲, 元: [古い名前…], 見本: bool}], 上限: {範囲の長さ, 大きさ} }
import sys, json, os, hashlib
import fontTools
from fontTools.ttLib import TTFont
from fontTools.pens.recordingPen import DecomposingRecordingPen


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
        return set()
    return {r.FeatureTag for r in t[tag].table.FeatureList.FeatureRecord}


def metrics(t):
    m = {'unitsPerEm': t['head'].unitsPerEm, 'head.created': t['head'].created, 'head.modified': t['head'].modified, 'head.fontRevision': t['head'].fontRevision}
    for k in ('ascent', 'descent', 'lineGap'):
        m['hhea.' + k] = getattr(t['hhea'], k)
    o = t['OS/2']
    for k in ('sTypoAscender', 'sTypoDescender', 'sTypoLineGap', 'usWinAscent', 'usWinDescent', 'fsSelection', 'usWeightClass', 'usWidthClass', 'version'):
        m['OS/2.' + k] = getattr(o, k, None)
    if 'vhea' in t:
        for k in ('ascent', 'descent', 'lineGap'):
            m['vhea.' + k] = getattr(t['vhea'], k)
    m['post.formatType'] = t['post'].formatType
    m['post.italicAngle'] = t['post'].italicAngle
    m['post.underlinePosition'] = t['post'].underlinePosition
    m['hinting'] = sorted(k for k in ('fpgm', 'prep', 'cvt ') if k in t)
    return m


def names(t):
    return sorted((n.nameID, n.platformID, n.platEncID, n.langID, str(n)) for n in t['name'].names)


class Face:
    def __init__(self, p):
        self.t = TTFont(p)
        self.gs = self.t.getGlyphSet()
        self.cmap = self.t.getBestCmap()
        self.hm = self.t['hmtx']
        self.vm = self.t['vmtx'] if 'vmtx' in self.t else None
        self._sig = {}

    def sig(self, cp):
        g = self.cmap[cp]
        if g not in self._sig:
            pen = DecomposingRecordingPen(self.gs)
            self.gs[g].draw(pen)
            v = self.vm[g] if self.vm is not None else None
            self._sig[g] = hashlib.sha1((repr(pen.value) + '|' + repr(self.hm[g]) + '|' + repr(v)).encode()).hexdigest()
        return self._sig[g]


def main(job):
    probs = []
    lim = job['上限']
    old = {c['名前']: c for c in job['古い']}
    oldf = {n: Face(c['道']) for n, c in old.items()}
    checked = 0
    used = []
    band_cps = set()
    for b in job['新しい']:
        nf = Face(b['道'])
        mem = [oldf[n] for n in b['元']]
        if not b.get('見本'):
            used += b['元']
        # C2: 字の形・幅・縦の幅
        want = set()
        for n in b['元']:
            want |= set(oldf[n].cmap.keys()) if not b.get('見本') else (parse(b['範囲']) & set(oldf[n].cmap.keys()))
        for cp in sorted(want):
            src = next(f for f in mem if cp in f.cmap)
            checked += 1
            if cp not in nf.cmap:
                probs.append(f'{b["名前"]}: 字 U+{cp:04X} がありません')
            elif nf.sig(cp) != src.sig(cp):
                probs.append(f'{b["名前"]}: 字 U+{cp:04X} の形か幅が違います')
        # C3: 行の値・名前・表・機能
        m0 = metrics(mem[0].t)
        for f in mem[1:]:
            if metrics(f.t) != m0:
                probs.append(f'{b["名前"]}: 元の枚どうしで行の値が違う(比べられない)')
        mn = metrics(nf.t)
        for k in m0:
            if m0[k] != mn.get(k):
                probs.append(f'{b["名前"]}: {k} が違います(今 {m0[k]} / 束 {mn.get(k)})')
        if names(nf.t) != names(mem[0].t):
            probs.append(f'{b["名前"]}: 名前の表が違います')
        tables_old = set().union(*[set(f.t.keys()) for f in mem]) - {'GlyphOrder'}
        tables_new = set(nf.t.keys()) - {'GlyphOrder'}
        if tables_old != tables_new:
            probs.append(f'{b["名前"]}: 表が違います(今だけ {sorted(tables_old - tables_new)} / 束だけ {sorted(tables_new - tables_old)})')
        for tag in ('GSUB', 'GPOS'):
            fo = set().union(*[feats(f.t, tag) for f in mem])
            fn = feats(nf.t, tag)
            if b.get('見本'):
                if not fn <= fo:
                    probs.append(f'{b["名前"]}: 見本の {tag} に今に無い機能 {sorted(fn - fo)}')
            elif fo != fn:
                probs.append(f'{b["名前"]}: {tag} の機能が違います(今 {sorted(fo)} / 束 {sorted(fn)})')
        # C4: 束が名乗る範囲の字のうち、元の枚が「範囲に書いて、中にも持っていた」字は、全部その束の中にある(ブラウザは範囲を見て束を選ぶ)。
        # Google の範囲には、その字の形に無い字も書いてある(例 U+FF0D)。それは前も今も、範囲にあって中に無い(同じ動き)ので数えない。
        # 束の字は、元の枚の字のほかに無い
        have = set(nf.cmap.keys())
        member_cps = set().union(*[set(f.cmap.keys()) for f in mem])
        member_had = set().union(*[parse(old[n]['範囲']) & set(oldf[n].cmap.keys()) for n in b['元']])
        lack = (parse(b['範囲']) & member_had) - have
        if lack:
            probs.append(f'{b["名前"]}: 範囲に書いた字が {len(lack)} 字、束の中にありません(例 U+{min(lack):04X})')
        extra = have - member_cps
        if extra:
            probs.append(f'{b["名前"]}: 元の枚に無い字が {len(extra)} 字あります(例 U+{min(extra):04X})')
        if not b.get('見本'):
            band_cps.update(have)
        # C4: 大きさ・範囲の長さ
        if os.path.getsize(b['道']) > lim['大きさ']:
            probs.append(f'{b["名前"]}: 大きさ {os.path.getsize(b["道"])} が上限を越えます')
        if len(b['範囲']) > lim['範囲の長さ']:
            probs.append(f'{b["名前"]}: 範囲の文字列 {len(b["範囲"])} 字が上限を越えます')
    # C4: 範囲の和と重なり(見本は除く)
    bands = [b for b in job['新しい'] if not b.get('見本')]
    all_old = set().union(*[parse(c['範囲']) for c in job['古い']])
    seen = set()
    over = 0
    for b in bands:
        s = parse(b['範囲'])
        over += len(s & seen)
        seen |= s
    if seen != all_old:
        probs.append(f'範囲の和が違います(今だけ {len(all_old - seen)} 字 / 束だけ {len(seen - all_old)} 字)')
    if over:
        probs.append(f'束どうしの範囲の重なりが {over} 字あります')
    old_cps = set().union(*[set(f.cmap.keys()) for f in oldf.values()])
    if band_cps != old_cps:
        probs.append(f'束の中の字の和が、今の枚の字の和と違います(今だけ {len(old_cps - band_cps)} 字 / 束だけ {len(band_cps - old_cps)} 字)')
    if sorted(used) != sorted(old.keys()):
        probs.append('元の枚が、ちょうど 1 回ずつ使われていません')
    print(json.dumps({'比べた字': checked, '違い': len(probs), '例': probs[:20]}, ensure_ascii=False))
    return 1 if probs else 0


if __name__ == '__main__':
    if fontTools.version != '4.69.1':
        print(f'止めました: fonttools の版が {fontTools.version} です(4.69.1 を使う)', file=sys.stderr)
        sys.exit(2)
    with open(sys.argv[1], encoding='utf-8') as f:
        sys.exit(main(json.load(f)))
