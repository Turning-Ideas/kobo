// 絵記号(設計書 第4版 1-4)。どの押す所も icon(名前) でここから引く。
// 絵は Lucide(https://github.com/lucide-icons/lucide)の SVG。線のデータを PATHS に写してある(出どころ: icons/出どころ.md)。
// 今のサーバーは .svg のファイルを配れない(404)ので、ファイルでなく、この表から createElementNS で組み立てる(innerHTML は使わない)。
//   PATHS[名前] = [[タグ, {属性…}], …]。タグは path・circle・rect・line・polyline・polygon・ellipse だけ。属性は ATTRS の中だけ(それ以外は例外)。
//
// ライセンス(public/v4/icons/LICENSE の全文):
// ISC License
//
// Copyright (c) 2026 Lucide Icons and Contributors
//
// Permission to use, copy, modify, and/or distribute this software for any
// purpose with or without fee is hereby granted, provided that the above
// copyright notice and this permission notice appear in all copies.
//
// THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES
// WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF
// MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR
// ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES
// WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN
// ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF
// OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.
//
// ---
//
// The following Lucide icons are derived from the Feather project:
//
// airplay, alert-circle, alert-octagon, alert-triangle, aperture, arrow-down-circle, arrow-down-left, arrow-down-right, arrow-down, arrow-left-circle, arrow-left, arrow-right-circle, arrow-right, arrow-up-circle, arrow-up-left, arrow-up-right, arrow-up, at-sign, calendar, cast, check, chevron-down, chevron-left, chevron-right, chevron-up, chevrons-down, chevrons-left, chevrons-right, chevrons-up, circle, clipboard, clock, code, columns, command, compass, corner-down-left, corner-down-right, corner-left-down, corner-left-up, corner-right-down, corner-right-up, corner-up-left, corner-up-right, crosshair, database, divide-circle, divide-square, dollar-sign, download, external-link, feather, frown, hash, headphones, help-circle, info, italic, key, layout, life-buoy, link-2, link, loader, lock, log-in, log-out, maximize, meh, minimize, minimize-2, minus-circle, minus-square, minus, monitor, moon, more-horizontal, more-vertical, move, music, navigation-2, navigation, octagon, pause-circle, percent, plus-circle, plus-square, plus, power, radio, rss, search, server, share, shopping-bag, sidebar, smartphone, smile, square, table-2, tablet, target, terminal, trash-2, trash, triangle, tv, type, upload, x-circle, x-octagon, x-square, x, zoom-in, zoom-out
//
// The MIT License (MIT) (for the icons listed above)
//
// Copyright (c) 2013-present Cole Bemis
//
// Permission is hereby granted, free of charge, to any person obtaining a copy
// of this software and associated documentation files (the "Software"), to deal
// in the Software without restriction, including without limitation the rights
// to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
// copies of the Software, and to permit persons to whom the Software is
// furnished to do so, subject to the following conditions:
//
// The above copyright notice and this permission notice shall be included in all
// copies or substantial portions of the Software.
//
// THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
// IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
// FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
// AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
// LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
// OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
// SOFTWARE.

const SVG_NS = 'http://www.w3.org/2000/svg';
const TAGS = new Set(['path', 'circle', 'rect', 'line', 'polyline', 'polygon', 'ellipse']);
const ATTRS = new Set(['d', 'cx', 'cy', 'r', 'rx', 'ry', 'x', 'y', 'x1', 'y1', 'x2', 'y2', 'width', 'height', 'points']);

// 名前(キー=words.mjs の NAMES と同じ ASCII のキー)→ 使った Lucide の名前。
export const ICONS = {
  add: { lucide: 'plus' },
  pages: { lucide: 'file' },
  layers: { lucide: 'layers' },
  assets: { lucide: 'image' },
  templates: { lucide: 'layout-template' },
  menu: { lucide: 'menu' },
  pc: { lucide: 'monitor' },
  tablet: { lucide: 'tablet' },
  phone: { lucide: 'smartphone' },
  undo: { lucide: 'undo-2' },
  redo: { lucide: 'redo-2' },
  preview: { lucide: 'eye' },
  export: { lucide: 'upload' },
  look: { lucide: 'paintbrush' },
  motion: { lucide: 'activity' },
  close: { lucide: 'x' },
  play: { lucide: 'play' },
  flow: { lucide: 'columns-3' },
  free: { lucide: 'move' },
  resetWidth: { lucide: 'arrow-left' },
  alignLeft: { lucide: 'text-align-start' },
  alignCenter: { lucide: 'text-align-center' },
  alignRight: { lucide: 'text-align-end' },
  stackV: { lucide: 'align-vertical-distribute-center' },
  stackH: { lucide: 'align-horizontal-distribute-center' },
  duplicate: { lucide: 'copy' },
  copy: { lucide: 'clipboard-copy' },
  paste: { lucide: 'clipboard-paste' },
  cut: { lucide: 'scissors' },
  remove: { lucide: 'trash' },
  group: { lucide: 'group' },
  ungroup: { lucide: 'ungroup' },
  front: { lucide: 'bring-to-front' },
  back: { lucide: 'send-to-back' },
  up: { lucide: 'arrow-up' },
  down: { lucide: 'arrow-down' },
  box: { lucide: 'square' },
  text: { lucide: 'type' },
  button: { lucide: 'rectangle-horizontal' },
  part: { lucide: 'puzzle' },
  warn: { lucide: 'info' },
  selectParent: { lucide: 'corner-left-up' },
};

export const ICON_IDS = Object.keys(ICONS);

export const PATHS = {
  add: [
    ["path", { d: "M5 12h14" }],
    ["path", { d: "M12 5v14" }],
  ],
  pages: [
    ["path", { d: "M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z" }],
    ["path", { d: "M14 2v5a1 1 0 0 0 1 1h5" }],
  ],
  layers: [
    ["path", { d: "M12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83z" }],
    ["path", { d: "M2 12a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 12" }],
    ["path", { d: "M2 17a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 17" }],
  ],
  assets: [
    ["rect", { width: 18, height: 18, x: 3, y: 3, rx: 2, ry: 2 }],
    ["circle", { cx: 9, cy: 9, r: 2 }],
    ["path", { d: "m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21" }],
  ],
  templates: [
    ["rect", { width: 18, height: 7, x: 3, y: 3, rx: 1 }],
    ["rect", { width: 9, height: 7, x: 3, y: 14, rx: 1 }],
    ["rect", { width: 5, height: 7, x: 16, y: 14, rx: 1 }],
  ],
  menu: [
    ["path", { d: "M4 5h16" }],
    ["path", { d: "M4 12h16" }],
    ["path", { d: "M4 19h16" }],
  ],
  pc: [
    ["rect", { width: 20, height: 14, x: 2, y: 3, rx: 2 }],
    ["line", { x1: 8, x2: 16, y1: 21, y2: 21 }],
    ["line", { x1: 12, x2: 12, y1: 17, y2: 21 }],
  ],
  tablet: [
    ["rect", { width: 16, height: 20, x: 4, y: 2, rx: 2, ry: 2 }],
    ["line", { x1: 12, x2: 12.01, y1: 18, y2: 18 }],
  ],
  phone: [
    ["rect", { x: 6, y: 2, width: 12, height: 20, rx: 2, ry: 2 }],
    ["path", { d: "M12 18h.01" }],
  ],
  undo: [
    ["path", { d: "M9 14 4 9l5-5" }],
    ["path", { d: "M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5 5.5 5.5 0 0 1-5.5 5.5H11" }],
  ],
  redo: [
    ["path", { d: "m15 14 5-5-5-5" }],
    ["path", { d: "M20 9H9.5A5.5 5.5 0 0 0 4 14.5 5.5 5.5 0 0 0 9.5 20H13" }],
  ],
  preview: [
    ["path", { d: "M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0" }],
    ["circle", { cx: 12, cy: 12, r: 3 }],
  ],
  export: [
    ["path", { d: "M12 3v12" }],
    ["path", { d: "m17 8-5-5-5 5" }],
    ["path", { d: "M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" }],
  ],
  look: [
    ["path", { d: "m14.622 17.897-10.68-2.913" }],
    ["path", { d: "M18.376 2.622a1 1 0 1 1 3.002 3.002L17.36 9.643a.5.5 0 0 0 0 .707l.944.944a2.41 2.41 0 0 1 0 3.408l-.944.944a.5.5 0 0 1-.707 0L8.354 7.348a.5.5 0 0 1 0-.707l.944-.944a2.41 2.41 0 0 1 3.408 0l.944.944a.5.5 0 0 0 .707 0z" }],
    ["path", { d: "M9 8c-1.804 2.71-3.97 3.46-6.583 3.948a.507.507 0 0 0-.302.819l7.32 8.883a1 1 0 0 0 1.185.204C12.735 20.405 16 16.792 16 15" }],
  ],
  motion: [
    ["path", { d: "M22 12h-2.48a2 2 0 0 0-1.93 1.46l-2.35 8.36a.25.25 0 0 1-.48 0L9.24 2.18a.25.25 0 0 0-.48 0l-2.35 8.36A2 2 0 0 1 4.49 12H2" }],
  ],
  close: [
    ["path", { d: "M18 6 6 18" }],
    ["path", { d: "m6 6 12 12" }],
  ],
  play: [
    ["path", { d: "M5 5a2 2 0 0 1 3.008-1.728l11.997 6.998a2 2 0 0 1 .003 3.458l-12 7A2 2 0 0 1 5 19z" }],
  ],
  flow: [
    ["rect", { width: 18, height: 18, x: 3, y: 3, rx: 2 }],
    ["path", { d: "M9 3v18" }],
    ["path", { d: "M15 3v18" }],
  ],
  free: [
    ["path", { d: "M12 2v20" }],
    ["path", { d: "m15 19-3 3-3-3" }],
    ["path", { d: "m19 9 3 3-3 3" }],
    ["path", { d: "M2 12h20" }],
    ["path", { d: "m5 9-3 3 3 3" }],
    ["path", { d: "m9 5 3-3 3 3" }],
  ],
  resetWidth: [
    ["path", { d: "m12 19-7-7 7-7" }],
    ["path", { d: "M19 12H5" }],
  ],
  alignLeft: [
    ["path", { d: "M21 5H3" }],
    ["path", { d: "M15 12H3" }],
    ["path", { d: "M17 19H3" }],
  ],
  alignCenter: [
    ["path", { d: "M21 5H3" }],
    ["path", { d: "M17 12H7" }],
    ["path", { d: "M19 19H5" }],
  ],
  alignRight: [
    ["path", { d: "M21 5H3" }],
    ["path", { d: "M21 12H9" }],
    ["path", { d: "M21 19H7" }],
  ],
  stackV: [
    ["path", { d: "M22 17h-3" }],
    ["path", { d: "M22 7h-5" }],
    ["path", { d: "M5 17H2" }],
    ["path", { d: "M7 7H2" }],
    ["rect", { x: 5, y: 14, width: 14, height: 6, rx: 2 }],
    ["rect", { x: 7, y: 4, width: 10, height: 6, rx: 2 }],
  ],
  stackH: [
    ["rect", { width: 6, height: 14, x: 4, y: 5, rx: 2 }],
    ["rect", { width: 6, height: 10, x: 14, y: 7, rx: 2 }],
    ["path", { d: "M17 22v-5" }],
    ["path", { d: "M17 7V2" }],
    ["path", { d: "M7 22v-3" }],
    ["path", { d: "M7 5V2" }],
  ],
  duplicate: [
    ["rect", { width: 14, height: 14, x: 8, y: 8, rx: 2, ry: 2 }],
    ["path", { d: "M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" }],
  ],
  copy: [
    ["path", { d: "m15 11-3 3 3 3" }],
    ["path", { d: "M16 4h2a2 2 0 0 1 2 2v4" }],
    ["path", { d: "M20 14h-8" }],
    ["path", { d: "M8 4H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" }],
    ["rect", { x: 8, y: 2, width: 8, height: 4, rx: 1 }],
  ],
  paste: [
    ["path", { d: "M12 14h8" }],
    ["path", { d: "M16 4h2a2 2 0 0 1 2 2v2.37" }],
    ["path", { d: "m17 17 3-3-3-3" }],
    ["path", { d: "M8 4H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-.37" }],
    ["rect", { x: 8, y: 2, width: 8, height: 4, rx: 1 }],
  ],
  cut: [
    ["circle", { cx: 6, cy: 6, r: 3 }],
    ["path", { d: "M8.12 8.12 12 12" }],
    ["path", { d: "M20 4 8.12 15.88" }],
    ["circle", { cx: 6, cy: 18, r: 3 }],
    ["path", { d: "M14.8 14.8 20 20" }],
  ],
  remove: [
    ["path", { d: "M10 11v6" }],
    ["path", { d: "M14 11v6" }],
    ["path", { d: "M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" }],
    ["path", { d: "M3 6h18" }],
    ["path", { d: "M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" }],
  ],
  group: [
    ["path", { d: "M3 7V5c0-1.1.9-2 2-2h2" }],
    ["path", { d: "M17 3h2c1.1 0 2 .9 2 2v2" }],
    ["path", { d: "M21 17v2c0 1.1-.9 2-2 2h-2" }],
    ["path", { d: "M7 21H5c-1.1 0-2-.9-2-2v-2" }],
    ["rect", { width: 7, height: 5, x: 7, y: 7, rx: 1 }],
    ["rect", { width: 7, height: 5, x: 10, y: 12, rx: 1 }],
  ],
  ungroup: [
    ["rect", { x: 11, y: 14, width: 10, height: 7, rx: 2 }],
    ["rect", { x: 3, y: 3, width: 10, height: 7, rx: 2 }],
  ],
  front: [
    ["rect", { x: 8, y: 8, width: 8, height: 8, rx: 2 }],
    ["path", { d: "M4 10a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2" }],
    ["path", { d: "M14 20a2 2 0 0 0 2 2h4a2 2 0 0 0 2-2v-4a2 2 0 0 0-2-2" }],
  ],
  back: [
    ["rect", { x: 14, y: 14, width: 8, height: 8, rx: 2 }],
    ["rect", { x: 2, y: 2, width: 8, height: 8, rx: 2 }],
    ["path", { d: "M7 14v1a2 2 0 0 0 2 2h1" }],
    ["path", { d: "M14 7h1a2 2 0 0 1 2 2v1" }],
  ],
  up: [
    ["path", { d: "m5 12 7-7 7 7" }],
    ["path", { d: "M12 19V5" }],
  ],
  down: [
    ["path", { d: "M12 5v14" }],
    ["path", { d: "m19 12-7 7-7-7" }],
  ],
  box: [
    ["rect", { width: 18, height: 18, x: 3, y: 3, rx: 2 }],
  ],
  text: [
    ["path", { d: "M12 4v16" }],
    ["path", { d: "M4 7V5a1 1 0 0 1 1-1h14a1 1 0 0 1 1 1v2" }],
    ["path", { d: "M9 20h6" }],
  ],
  button: [
    ["rect", { x: 2, y: 5, width: 20, height: 14, rx: 2 }],
  ],
  part: [
    ["path", { d: "M15.39 4.39a1 1 0 0 0 1.68-.474 2.5 2.5 0 1 1 3.014 3.015 1 1 0 0 0-.474 1.68l1.683 1.682a2.414 2.414 0 0 1 0 3.414L19.61 15.39a1 1 0 0 1-1.68-.474 2.5 2.5 0 1 0-3.014 3.015 1 1 0 0 1 .474 1.68l-1.683 1.682a2.414 2.414 0 0 1-3.414 0L8.61 19.61a1 1 0 0 0-1.68.474 2.5 2.5 0 1 1-3.014-3.015 1 1 0 0 0 .474-1.68l-1.683-1.682a2.414 2.414 0 0 1 0-3.414L4.39 8.61a1 1 0 0 1 1.68.474 2.5 2.5 0 1 0 3.014-3.015 1 1 0 0 1-.474-1.68l1.683-1.682a2.414 2.414 0 0 1 3.414 0z" }],
  ],
  warn: [
    ["circle", { cx: 12, cy: 12, r: 10 }],
    ["path", { d: "M12 16v-4" }],
    ["path", { d: "M12 8h.01" }],
  ],
  selectParent: [
    ["path", { d: "M14 9 9 4 4 9" }],
    ["path", { d: "M20 20h-7a4 4 0 0 1-4-4V4" }],
  ],
};

function svgFrom(doc, name, parts) {
  const svg = doc.createElementNS(SVG_NS, 'svg');
  const set = (el, k, v) => el.setAttribute(k, String(v));
  set(svg, 'viewBox', '0 0 24 24');
  set(svg, 'width', 20);
  set(svg, 'height', 20);
  set(svg, 'fill', 'none');
  set(svg, 'stroke', 'currentColor');
  set(svg, 'stroke-width', 2);
  set(svg, 'stroke-linecap', 'round');
  set(svg, 'stroke-linejoin', 'round');
  set(svg, 'aria-hidden', 'true');
  set(svg, 'class', 'ic ic-svg');
  for (const [tag, attrs] of parts) {
    if (!TAGS.has(tag)) throw new Error(`icons: bad tag ${tag} in ${name}`);
    const el = doc.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (!ATTRS.has(k)) throw new Error(`icons: bad attribute ${k} in ${name}`);
      set(el, k, v);
    }
    (svg.appendChild || svg.append).call(svg, el); // 試験の作り物の DOM は、どちらか片方だけ持つ事がある(ミスの記録 V4-W24b)
  }
  return svg;
}

// 絵記号の要素を返す。doc は document(Node の試験では、作り物を渡せる)。
// 名前の字は付けない(押す所の title と aria-label に words.mjs の tip を付けるのは押す所の側)。
// PATHS に無い名前の落ち先は、何も描かない span。
export function icon(name, doc = globalThis.document) {
  if (!Object.hasOwn(ICONS, name)) throw new Error(`icons: unknown name ${name}`);
  if (!doc) throw new Error('icons: document is required');
  const parts = PATHS[name];
  if (Array.isArray(parts) && parts.length > 0) return svgFrom(doc, name, parts);
  const span = doc.createElement('span');
  span.setAttribute('class', 'ic ic-empty');
  span.setAttribute('aria-hidden', 'true');
  return span;
}
