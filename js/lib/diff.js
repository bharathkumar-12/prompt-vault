/*
 * diff.js — line diff used by the version history view.
 * Classic longest-common-subsequence table; fine for prompt-sized text.
 */
(function (root) {
  'use strict';
  const PV = (root.PV = root.PV || {});

  const MAX_CELLS = 250000;

  /**
   * @returns {{type: 'same'|'add'|'del', text: string}[]}
   * Falls back to "everything removed, everything added" for very large inputs
   * rather than freezing the page on an O(n*m) table.
   */
  function diffLines(before, after) {
    const a = String(before == null ? '' : before).split('\n');
    const b = String(after == null ? '' : after).split('\n');
    const n = a.length;
    const m = b.length;

    if (n * m > MAX_CELLS) {
      return a.map((text) => ({ type: 'del', text })).concat(b.map((text) => ({ type: 'add', text })));
    }

    // lcs[i][j] = length of the LCS of a[i..] and b[j..]
    const lcs = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
    for (let i = n - 1; i >= 0; i--) {
      for (let j = m - 1; j >= 0; j--) {
        lcs[i][j] = a[i] === b[j] ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
      }
    }

    const out = [];
    let i = 0;
    let j = 0;
    while (i < n && j < m) {
      if (a[i] === b[j]) {
        out.push({ type: 'same', text: a[i] });
        i++;
        j++;
      } else if (lcs[i + 1][j] >= lcs[i][j + 1]) {
        out.push({ type: 'del', text: a[i++] });
      } else {
        out.push({ type: 'add', text: b[j++] });
      }
    }
    while (i < n) out.push({ type: 'del', text: a[i++] });
    while (j < m) out.push({ type: 'add', text: b[j++] });
    return out;
  }

  function diffStats(lines) {
    let added = 0;
    let removed = 0;
    for (const l of lines) {
      if (l.type === 'add') added++;
      else if (l.type === 'del') removed++;
    }
    return { added, removed, changed: added + removed > 0 };
  }

  PV.diff = { diffLines, diffStats };
})(globalThis);
