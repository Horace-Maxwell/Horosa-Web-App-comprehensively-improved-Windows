// 启动等待层(StartupGate)用的浑天仪 —— 与壳启动窗口 Horosa_Desktop_Installer/web/launcher_armillary.js 同一份画法。
// 两处必须逐字节画出同样的东西:__tests__/startupArmillaryParity.test.js 把壳那份载进来对比输出,改一处不改另一处即红。
// (壳页面是独立静态文件、前端是打包产物,两边无法 import 同一个模块,故以对拍测试保证单一画法;
//  下面整段从壳那份原样搬来、连缩进都不动 —— 模板字符串里的空格也是输出的一部分。)
  const D = Math.PI / 180;
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const norm = (v) => { const l = Math.hypot(v[0], v[1], v[2]); return [v[0] / l, v[1] / l, v[2] / l]; };
  const mul = (v, k) => [v[0] * k, v[1] * k, v[2] * k];
  const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  const f = (n) => n.toFixed(1);
  const hex = (c) => {
    const m = String(c || '').trim().replace('#', '');
    const full = m.length === 3 ? m.split('').map((x) => x + x).join('') : m;
    const n = parseInt(full, 16);
    return Number.isFinite(n) && full.length === 6 ? [(n >> 16) & 255, (n >> 8) & 255, n & 255] : [128, 128, 128];
  };
  const mixHex = (a, b, t) => {
    const k = Math.max(0, Math.min(1, t));
    return `rgb(${[0, 1, 2].map((i) => Math.round(a[i] * k + b[i] * (1 - k))).join(',')})`;
  };

  // 视图盒固定,外面用 CSS 等比缩放
  const VIEW = { w: 360, h: 340, cx: 180, cy: 170, R: 128 };

  function render(options) {
    const o = options || {};
    const uid = o.uid || 'lx';
    const { w: S, h: H0, cx, cy, R } = VIEW;
    const C = [0.3, -0.38];                         // 斜投影:东向 → 屏幕方向
    const pj = (p) => [cx + R * (p[0] + C[0] * p[2]), cy - R * (p[1] + C[1] * p[2]), p[2]];
    const phi = 40 * D;
    const P = [-Math.cos(phi), Math.sin(phi), 0];   // 天轴(北极朝左上)
    const X = [1, 0, 0];
    const Y = [0, 1, 0];
    const Z = [0, 0, 1];
    const U = norm(cross(P, Z));
    const k = 0.65;
    const W = (tier) => R * k * ({ 1: 0.088, 2: 0.07, 4: 0.042 }[tier]);
    const GAP = Math.max(2, R * 0.016);
    const WM = Math.max(2.5, R * 0.018);           // 外圈(进度环)是一道细线
    const ZMAX = 1.12;
    const rings = [
      { key: 'mer', tier: 1, u: Y, v: X },
      { key: 'hor', tier: 1, u: X, v: Z },
      { key: 'equ', tier: 2, u: U, v: Z, bias: 0.08 }
    ];
    const ringPt = (rg, a) => add(mul(rg.u, Math.cos(a * D)), mul(rg.v, Math.sin(a * D)));
    const tzOf = (z) => (z / ZMAX + 1) / 2;         // 0 = 最远 … 1 = 最近
    const near = hex((o.palette && o.palette.rn) || '#c7a26a');
    const far = hex((o.palette && o.palette.rf) || '#3a3022');
    const ringCol = (tz) => mixHex(near, far, Math.pow(tz, 0.85));
    const seg = (p0, p1) => `M${f(p0[0])} ${f(p0[1])}L${f(p1[0])} ${f(p1[1])}`;
    const items = [];
    const N = 100;
    const step = 360 / N;

    rings.forEach((rg) => {
      for (let i = 0; i < N; i += 1) {
        const a0 = i * step;
        const a1 = a0 + step;
        const am = (a0 + a1) / 2;
        const z = ringPt(rg, am)[2];
        const tz = tzOf(z);
        const e = step * 0.5;
        const wr = rg.key === 'mer' ? WM : W(rg.tier) * (0.62 + 0.38 * tz);
        const lim = 1 - Math.max(0, wr - WM) / 2 / R;
        const cl = (q) => {
          if (rg.key === 'mer') return q;
          const ux = (q[0] - cx) / R;
          const uy = (q[1] - cy) / R;
          const rr = Math.hypot(ux, uy);
          return rr > lim ? [cx + (ux / rr) * lim * R, cy + (uy / rr) * lim * R, q[2]] : q;
        };
        const g0 = cl(pj(ringPt(rg, a0 - e * 0.7)));
        const g1 = cl(pj(ringPt(rg, a1 + e * 0.7)));
        const c0 = cl(pj(ringPt(rg, a0 - e)));
        const c1 = cl(pj(ringPt(rg, a1 + e)));
        const pm = pj(ringPt(rg, am));
        const rrm = Math.hypot((pm[0] - cx) / R, (pm[1] - cy) / R);
        const under = rg.key !== 'mer' && (1 - rrm) * R < WM / 2 + wr / 2 + GAP * 2.2 + R * 0.015;
        const col = rg.key === 'mer' ? 'var(--arm-trk)' : ringCol(tz);
        let html = tz > 0.12 && !under ? `<path class="ag" d="${seg(g0, g1)}" style="stroke-width:${f(wr + GAP * 2)}"/>` : '';
        html += `<path class="al" d="${seg(c0, c1)}" style="stroke:${col};stroke-width:${f(wr)}"/>`;
        items.push({ z: under ? z - 3 : z + (rg.bias || 0), html });
      }
    });

    // 天轴:两极之间分段,两头穿过子午环再戳出去一截,端头圆
    const AL = 1.2;
    const NA = 32;
    for (let i = 0; i < NA; i += 1) {
      const s0 = -AL + (2 * AL * i) / NA;
      const s1 = -AL + (2 * AL * (i + 1)) / NA;
      const ex = AL / NA;
      const z = mul(P, (s0 + s1) / 2)[2];
      const wa = W(4);
      const g0 = pj(mul(P, Math.max(-AL, s0 - ex * 0.3)));
      const g1 = pj(mul(P, Math.min(AL, s1 + ex * 0.3)));
      const c0 = pj(mul(P, Math.max(-AL, s0 - ex)));
      const c1 = pj(mul(P, Math.min(AL, s1 + ex)));
      const tip = i === 0 || i === NA - 1 ? ' tip' : '';
      items.push({
        z: z - 0.12,
        html: `<path class="ag${tip}" d="${seg(g0, g1)}" style="stroke-width:${f(wa + GAP * 2)}"/><path class="al${tip}" d="${seg(c0, c1)}" style="stroke:${ringCol(tzOf(z))};stroke-width:${f(wa)}"/>`
      });
    }
    // 枢钉:天轴穿过子午环的两处
    [P, mul(P, -1)].forEach((p3) => {
      const p = pj(p3);
      items.push({
        z: p3[2] + 0.002,
        html: `<circle class="acap" cx="${f(p[0])}" cy="${f(p[1])}" r="${f(Math.max(W(4) * 1.4, R * 0.022))}" style="stroke-width:${f(GAP * 0.9)}"/>`
      });
    });
    items.sort((a, b) => a.z - b.z);

    // 正中星阙标志的净空:圈内不画线(天轴从标志背后穿过)
    const gs = R * 0.46;
    const rc = gs * 0.5 + GAP + 1;
    const br = Math.max(W(1) * 1.25, R * 0.05);
    const pctX = (v) => ((v / S) * 100).toFixed(3);
    const pctY = (v) => ((v / H0) * 100).toFixed(3);
    return `<svg class="lx-arm-svg" viewBox="0 0 ${S} ${H0}" aria-hidden="true" focusable="false">
  <defs><mask id="${uid}-clear" maskUnits="userSpaceOnUse" x="0" y="0" width="${S}" height="${H0}"><rect width="${S}" height="${H0}" fill="#fff"/><circle cx="${cx}" cy="${cy}" r="${f(rc)}" fill="#000"/></mask></defs>
  <g class="lx-arm-inst"><g mask="url(#${uid}-clear)">${items.map((x) => x.html).join('')}</g></g>
</svg><svg class="lx-arm-over" viewBox="0 0 ${S} ${H0}" aria-hidden="true" focusable="false">
  <g class="lx-arc-g"><circle class="lx-arc" cx="${cx}" cy="${cy}" r="${R}" pathLength="100" transform="rotate(-90 ${cx} ${cy})" style="stroke-width:${f(WM)}"/><animateTransform class="lx-orbit" attributeName="transform" type="rotate" values="0 ${cx} ${cy};360 ${cx} ${cy}" dur="2.2s" repeatCount="indefinite" begin="indefinite"/></g>
  <g class="lx-head"><circle class="lx-head-halo" cx="${cx}" cy="${cy - R}" r="${f(br * 1.65)}"/><circle class="lx-head-dot" cx="${cx}" cy="${cy - R}" r="${f(br)}" style="stroke-width:${f(GAP)}"/></g>
  <g class="lx-stop"><circle class="lx-stop-dot" cx="${cx}" cy="${cy - R}" r="${f(Math.max(6, R * 0.05))}" style="stroke-width:${f(Math.max(2.5, R * 0.02))}"/></g>
</svg><span class="lx-glyph" style="left:${pctX(cx - gs / 2)}%;top:${pctY(cy - gs / 2)}%;width:${pctX(gs)}%;height:${pctY(gs)}%"></span>`;
  }

export const ARMILLARY_VIEW = VIEW;
export function renderArmillary(options) {
  return render(options);
}
