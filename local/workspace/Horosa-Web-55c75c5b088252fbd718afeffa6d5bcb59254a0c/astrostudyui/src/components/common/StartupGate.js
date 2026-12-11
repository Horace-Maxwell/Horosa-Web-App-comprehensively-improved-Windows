import React from 'react';
import { isDesktopBridgeAvailable, getDesktopInvokeApi } from '../../utils/aiAnalysisDesktop';
import { ServerRoot } from '../../utils/constants';
import { markServiceOnline } from '../../utils/serviceStatus';
import { renegotiateLocalServerRoot } from '../../utils/backendIdentity';
import { bootContext } from '../../utils/backendBootGate';   // 壳送来的启动上下文(early / 更新后首启 / 壳启动时刻)
import { invokeLightServiceRestart } from '../../utils/serviceRecovery';
import { renderArmillary } from './startupArmillary';
import glyphMask from '../../assets/horosa-glyph-mask.png';

// 2026-07-04 事故复盘:探测地址必须每次从活绑定 ServerRoot 现算——旧版 useMemo 把 URL 冻结,
// 服务地址自愈换根后本组件仍对旧(毒)端口无限轮询。
function currentProbeUrl() {
  return ServerRoot ? `${String(ServerRoot).replace(/\/$/, '')}/heartbeat` : '';
}

// 「重启后端」结果 → 页面上的一句话(纯函数,可单测)。
// 启动流程还在进行时壳侧会拒绝重启(两条引导互杀),这里如实告诉用户「还在启动,稍候」,不再点了没反应。
function restartErrorText(err) {
  if (!err) return '';
  if (typeof err === 'string') return err;
  if (err && typeof err.message === 'string') return err.message;
  try { return String(err); } catch (_) { return ''; }
}

export function describeStartupRestartOutcome(mode, err) {
  if (mode === 'light') return '已重启本地服务，正在重新连接…';
  if (mode === 'full') return '已开始修复本地组件，完成后会自动进入主界面…';
  const text = restartErrorText(err);
  if (/正在进行|仍在启动|尚未建立/.test(text)) {
    return '应用仍在启动中，暂时不能重启后端，请再稍候片刻；若长时间没有变化，可稍后点「诊断」查看日志。';
  }
  // 中文原因照写(壳层已译好的,如「磁盘已满」);英文 / 系统原文不进界面,留在控制台与诊断信息里
  const readable = !!text && /[\u4e00-\u9fff]/.test(text) && !/[A-Za-z]{4,}/.test(text);
  if (text && !readable && typeof console !== 'undefined' && console.warn) { console.warn('[StartupGate] restart failed:', text); }
  return '重启没有成功' + (readable ? '：' + text : '') + '。可稍后再试，或打开「诊断」查看日志' + (text && !readable ? '（原始错误在诊断信息里）' : '') + '。';
}

// 「重启后端」:与横幅、状态灯、排盘失败弹窗走同一个入口(先轻量重启,只在老版本壳没有该命令时回退修复),
// 结果经 onMessage 交给页面显示。恒不抛。
export async function runStartupRestart(api, onMessage) {
  const say = typeof onMessage === 'function' ? onMessage : () => {};
  try {
    const mode = await invokeLightServiceRestart(api);
    say(describeStartupRestartOutcome(mode, null));
    return mode;
  } catch (err) {
    say(describeStartupRestartOutcome(null, err));
    return null;
  }
}

// P0 启动稳健化:本地后端就绪前的全屏「正在连接本地服务」覆盖层,取代「白屏 / 进不去主界面」。
//
// 纯增量、安全回退(铁律⑦):
//  · 后端正常时——首次探测即通过 → 立刻 return null、零 DOM、对正常启动零观感影响;
//  · 后端未就绪时——显示覆盖层并**持续自动退避重试**,任意 HTTP 响应(含 4xx/超时=后端在世)都立即放行,
//    仅「网络层不可达(TypeError/连接被拒)」才继续等;**永不永久 hang**——一直重试 + 提供「重试」按钮与重启提示;
//  · 不依赖、不改动既有 request.js / chartFetch / 离线横幅逻辑;无有效后端地址(纯网页托管)时不拦截。
//
// Mac issue #12 增强:
//  · 分阶段文案(10s / 30s / 60s 不同提示信息);
//  · Tauri 环境下加「打开诊断中心」「重启后端」操作按钮;
//  · 长时间未就绪时显示后端地址,便于用户检查。
export default function StartupGate() {
  const [ready, setReady] = React.useState(false);
  // 桌面壳提前导航时「已用时」从壳启动时刻起算(URL boot=epoch 毫秒),页面挂载前那段也算进去;
  // 更新后首启(firstLaunch=1)从 t=0 就给出「更新已完成,正在恢复启动」的明确文案,不再等 6 s 阈值。
  const bootCtxRef = React.useRef(bootContext());
  const startRef = React.useRef(bootCtxRef.current.bootStartedAtMs || Date.now());
  const [elapsed, setElapsed] = React.useState(() => Math.max(0, Math.floor((Date.now() - startRef.current) / 1000))); // 秒

  React.useEffect(() => {
    if (!currentProbeUrl() || typeof fetch !== 'function') { setReady(true); return undefined; }
    let cancelled = false;
    let timer = null;
    const ticker = setInterval(() => {
      if (!cancelled) setElapsed(Math.floor((Date.now() - startRef.current) / 1000));
    }, 1000);

    const pass = () => { if (cancelled) return; markServiceOnline(); setReady(true); };

    const probe = (attempt) => {
      if (cancelled) return;
      let abortTimer = null;
      try {
        const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
        if (ctrl) abortTimer = setTimeout(() => { try { ctrl.abort(); } catch (e) { /* noop */ } }, 2500);
        // 每次现算探测地址(活绑定):自愈换根后下一次探测自动落在新根。
        fetch(currentProbeUrl(), { method: 'GET', cache: 'no-store', signal: ctrl ? ctrl.signal : undefined })
          .then(() => { if (abortTimer) clearTimeout(abortTimer); pass(); })
          .catch((err) => {
            if (abortTimer) clearTimeout(abortTimer);
            if (cancelled) return;
            // 超时/中断 = 后端在世只是慢 → 放行,避免卡在慢启动。
            if (err && (err.name === 'AbortError' || err.name === 'TimeoutError')) { pass(); return; }
            // 连败若干次 → 触发一次服务地址再协商(单飞+节流,便宜):
            // 地址可疑(端口被占/存储陈旧)时,换到已验证的根后本环自动跟上。
            if (attempt > 0 && attempt % 4 === 0) {
              try {
                const p = renegotiateLocalServerRoot('startup-gate');
                if (p && p.catch) { p.catch(() => {}); }
              } catch (e) { /* 自愈失败不影响重试环 */ }
            }
            // 网络层不可达:退避重试(上限 2.5s),永不放弃。
            timer = setTimeout(() => probe(attempt + 1), Math.min(2500, 300 + attempt * 300));
          });
      } catch (e) {
        timer = setTimeout(() => probe(attempt + 1), 800);
      }
    };
    probe(0);
    return () => { cancelled = true; if (timer) clearTimeout(timer); clearInterval(ticker); };
  }, []);

  const manualRetry = () => {
    if (!currentProbeUrl()) { setReady(true); return; }
    // 手动重试先自愈再探测(等价 ChartServiceErrorModal 的「立即重试」语义)。
    Promise.resolve()
      .then(() => renegotiateLocalServerRoot('startup-gate-manual'))
      .catch(() => null)
      .then(() => fetch(currentProbeUrl(), { method: 'GET', cache: 'no-store' }))
      .then(() => { markServiceOnline(); setReady(true); })
      .catch(() => { /* 仍不可达,继续显示 */ });
  };

  const hasTauri = isDesktopBridgeAvailable();   // 打包版无 window.__TAURI__,只探它=按钮永不出现
  const [restartMsg, setRestartMsg] = React.useState('');
  const [restarting, setRestarting] = React.useState(false);
  const mountedRef = React.useRef(true);
  React.useEffect(() => () => { mountedRef.current = false; }, []);
  const restartBackend = () => {
    if (!hasTauri || restarting) return;
    const api = getDesktopInvokeApi();
    setRestarting(true);
    setRestartMsg('正在请求重启本地服务…');
    runStartupRestart(api, (msg) => { if (mountedRef.current) setRestartMsg(msg); })
      .then(() => { if (mountedRef.current) setRestarting(false); });
  };
  const openDiagnostics = () => {
    if (!hasTauri) return;
    try {
      const api = getDesktopInvokeApi();
      if (api && api.invoke) api.invoke('open_diagnostics_window_command');
    } catch (_) { /* swallow */ }
  };

  if (ready) return null;

  // 分阶段文案:6 秒内正常等;6–15 秒提示在准备;15–30 秒提示首启较慢;30 秒以上提示可以重启本地服务
  const firstLaunch = !!bootCtxRef.current.firstLaunch;
  let mainMsg = firstLaunch && elapsed < 15
    ? '更新已完成，正在恢复启动，通常十秒左右。'   // 更新后首启:壳以前把这句写在启动页上,现在提前进界面,由本层顶着同一句
    : '正在连接本地排盘服务，通常十秒左右。';
  let extraMsg = null;
  if (elapsed >= 30) {
    mainMsg = '本地服务一直没有就绪（已等 ' + elapsed + ' 秒）。';
    extraMsg = '点「重启本地服务」让星阙重新启动它；还不行就打开「诊断」看看日志，或退出星阙再打开。';
  } else if (elapsed >= 15) {
    mainMsg = '这次启动比平时慢（已等 ' + elapsed + ' 秒）。';
    extraMsg = '首次安装或刚升级时要解压运行环境（约 2GB），20 到 60 秒都算正常；一直没反应可以点「重启本地服务」。';
  } else if (elapsed >= 6) {
    mainMsg = '正在准备本地服务（已等 ' + elapsed + ' 秒）。';
    extraMsg = '超过 30 秒还没好，可以点「重试」或「重启本地服务」。';
  }

  return (
    <StartupGateView
      firstLaunch={firstLaunch}
      mainMsg={mainMsg}
      extraMsg={extraMsg}
      elapsed={elapsed}
      showElapsed={!!bootCtxRef.current.early}
      hasTauri={hasTauri}
      restarting={restarting}
      restartMsg={restartMsg}
      probeUrl={elapsed >= 30 ? currentProbeUrl() : ''}
      onRetry={manualRetry}
      onRestart={restartBackend}
      onDiagnostics={openDiagnostics}
    />
  );
}

// ── 视觉:与壳启动窗口「请稍候」那一态同款(浑天仪居中 · 黑金 · 跟随系统明暗) ──
// 壳的提前导航在后端就绪【之前】就把窗口切进主界面(温启提速的关键),壳启动窗口只闪约半秒,余下十秒左右由本层顶着;
// 两边必须长得一样,否则用户看到的就是「画面跳了」。浑天仪画法与壳同一份(startupArmillary.js,对拍测试锁住),
// 配色取壳 style.css 的同一组色值,版面比例(仪器宽 = 窗高 × 0.5 等)也照壳那页。
// 此时主界面主题样式还没就绪,所以不读主题变量,按系统明暗(prefers-color-scheme)取色 —— 与壳启动窗口同一个依据。
const STEP_NAMES = ['检查程序', '本机组件', '排盘服务', '进入主界面'];
export const PALETTE = {
  dark: { rn: '#c7a26a', rf: '#3a3022' },
  light: { rn: '#8a6a3c', rf: '#ddd0b6' },
};
// 样式:接收标志蒙版地址(打包时是资源地址;HTML 模板里的启动骨架内联 data URI)
export const sgStyle = (glyphUrl) => `
.horosa-sg {
  --sg-bg: #f6f2e9; --sg-fg: #1f1a14; --sg-mut: #6b6257; --sg-line: rgba(31,26,20,.14); --sg-line-strong: rgba(31,26,20,.32);
  --sg-well: rgba(31,26,20,.05); --sg-acc: #94631f; --sg-acc-text: #7a541c; --sg-on-acc: #ffffff; --sg-good: #3f7a3a; --sg-warn: #8f5310;
  --sg-trk: #cbbb9c; --sg-prog: #a4661a; --sg-cap: #6e4f22; --sg-glyph: #7a541c;
  --arm-trk: var(--sg-trk);   /* 引擎给外圈暗轨写的是 var(--arm-trk)(与壳启动窗口同名) */
  position: fixed; top: 0; left: 0; right: 0; bottom: 0; z-index: var(--horosa-z-startup);
  display: flex; align-items: center; justify-content: center;
  background: var(--sg-bg); color: var(--sg-fg);
  font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", "Hiragino Sans GB", sans-serif;
  letter-spacing: 0; -webkit-font-smoothing: antialiased;
}
@media (prefers-color-scheme: dark) {
  .horosa-sg {
    --sg-bg: #0f0e0c; --sg-fg: #efe4d2; --sg-mut: #a39a8e; --sg-line: rgba(239,228,210,.14); --sg-line-strong: rgba(239,228,210,.3);
    --sg-well: rgba(239,228,210,.06); --sg-acc: #e7bd75; --sg-acc-text: #f2cf91; --sg-on-acc: #1a1408; --sg-good: #9fcf9a; --sg-warn: #e8a35c;
    --sg-trk: #3d3429; --sg-prog: #f4cb80; --sg-cap: #e9c890; --sg-glyph: #efe4d2;
  }
}
.horosa-sg-tools { position: absolute; top: 12px; right: 16px; display: flex; gap: 4px; }
.horosa-sg-tool { display: inline-flex; align-items: center; gap: 6px; min-height: 32px; padding: 0 10px; border: 0; border-radius: 7px;
  background: none; color: var(--sg-mut); font: inherit; font-size: 12.5px; cursor: pointer; }
.horosa-sg-tool:hover { color: var(--sg-fg); background: var(--sg-well); }
.horosa-sg-tool svg { width: 15px; height: 15px; }
.horosa-sg-stage { display: grid; justify-items: center; align-content: center; grid-template-areas: "art" "main" "steps"; padding: 0 32px; }
.horosa-sg[data-layout="row"] .horosa-sg-stage { grid-template-areas: "art main" "art steps"; grid-template-columns: auto minmax(0, 460px);
  align-items: center; column-gap: 44px; }
.horosa-sg[data-layout="row"] .horosa-sg-main { align-items: flex-start; text-align: left; align-self: end; justify-self: start; }
.horosa-sg[data-layout="row"] .horosa-sg-steps { justify-content: flex-start; justify-self: start; align-self: start; }
.horosa-sg[data-layout="row"] .horosa-sg-kicker { margin-top: 0; }
.horosa-sg-art { grid-area: art; position: relative; aspect-ratio: 360 / 340; }
.horosa-sg-art .lx-arm-svg, .horosa-sg-art .lx-arm-over { position: absolute; top: 0; left: 0; width: 100%; height: 100%; overflow: visible; }
/* horosa_sg_orbit_compositor_v1: the gold arc orbits as a compositor-only rotation of the overlay layer (the instrument's centre is the box centre); the instrument itself is rastered once on its own layer */
.horosa-sg-art .lx-arm-svg, .horosa-sg-art .lx-arm-over { will-change: transform; }
.horosa-sg-art .lx-arm-over { transform-origin: 50% 50%; animation: horosa-sg-orbit 2.2s linear infinite; }
@keyframes horosa-sg-orbit { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) { .horosa-sg-art .lx-arm-over { animation: none; } }
.horosa-sg-art .ag { fill: none; stroke: var(--sg-bg); stroke-linecap: butt; }
.horosa-sg-art .al { fill: none; stroke-linecap: butt; }
.horosa-sg-art .ag.tip, .horosa-sg-art .al.tip { stroke-linecap: round; }
.horosa-sg-art .acap { fill: var(--sg-cap); stroke: var(--sg-bg); }
.horosa-sg-art .lx-arc { fill: none; stroke: var(--sg-prog); stroke-dasharray: 20 100; }
.horosa-sg-art .lx-head, .horosa-sg-art .lx-stop { display: none; }
.horosa-sg-art .lx-glyph { position: absolute; display: block; background: var(--sg-glyph);
  -webkit-mask: url("${glyphUrl}") center / contain no-repeat; mask: url("${glyphUrl}") center / contain no-repeat; }
.horosa-sg-main { grid-area: main; display: flex; flex-direction: column; align-items: center; text-align: center; min-width: 0; max-width: 640px; }
.horosa-sg-kicker { margin-top: 16px; font-size: 12.5px; letter-spacing: .28em; color: var(--sg-acc-text); }
.horosa-sg-title { margin: 6px 0 8px; font-weight: 500; line-height: 1.3; font-family: "Songti SC", "STSong", "Noto Serif SC", serif;
  letter-spacing: .08em; color: var(--sg-fg); }
.horosa-sg-num { font-weight: 400; line-height: 1.3; font-family: "Songti SC", "STSong", "Noto Serif SC", serif; letter-spacing: .12em; color: var(--sg-fg); }
.horosa-sg-sub { margin: 8px 0 0; max-width: 46ch; font-size: 13.5px; line-height: 1.65; color: var(--sg-mut); white-space: pre-line; }
.horosa-sg-note { margin: 10px 0 0; max-width: 46ch; display: flex; gap: 8px; align-items: baseline; font-size: 12.5px; line-height: 1.6; color: var(--sg-warn); text-align: left; }
.horosa-sg-note::before { content: ""; flex: none; width: 6px; height: 6px; border-radius: 50%; background: currentColor; transform: translateY(-1px); }
.horosa-sg-acts { display: flex; flex-wrap: wrap; justify-content: center; gap: 10px; margin-top: 14px; }
.horosa-sg[data-layout="row"] .horosa-sg-acts { justify-content: flex-start; }
.horosa-sg-btn { display: inline-flex; align-items: center; justify-content: center; min-height: 36px; padding: 0 16px; border-radius: 8px;
  border: 1px solid var(--sg-line-strong); background: none; color: var(--sg-fg); font: inherit; font-size: 13.5px; font-weight: 500; cursor: pointer; white-space: nowrap; }
.horosa-sg-btn:hover { border-color: var(--sg-acc); }
.horosa-sg-btn--pri { background: var(--sg-acc); border-color: var(--sg-acc); color: var(--sg-on-acc); }
.horosa-sg-btn:disabled { opacity: .5; cursor: default; }
.horosa-sg-msg { margin: 10px 0 0; max-width: 46ch; font-size: 12.5px; line-height: 1.6; color: var(--sg-mut); }
.horosa-sg-addr { margin: 10px 0 0; font: 11.5px/1.5 "SF Mono", ui-monospace, Menlo, monospace; color: var(--sg-mut); word-break: break-all; }
.horosa-sg-steps { grid-area: steps; list-style: none; margin: 14px 0 0; padding: 4px 0; display: flex; flex-wrap: wrap; justify-content: center; gap: 10px 24px; }
.horosa-sg-step { display: flex; align-items: center; gap: 9px; font-size: 13.5px; color: var(--sg-mut); white-space: nowrap; }
.horosa-sg-mark { flex: none; width: 18px; height: 18px; border-radius: 50%; border: 1.5px solid var(--sg-line-strong); display: grid; place-items: center; color: var(--sg-on-acc); }
.horosa-sg-mark svg { width: 11px; height: 11px; }
.horosa-sg-step.is-done { color: var(--sg-fg); } .horosa-sg-step.is-done .horosa-sg-mark { background: var(--sg-acc); border-color: var(--sg-acc); }
.horosa-sg-step.is-active { color: var(--sg-fg); }
.horosa-sg-step.is-active .horosa-sg-mark { border-color: var(--sg-acc); box-shadow: inset 0 0 0 3px var(--sg-bg), inset 0 0 0 9px var(--sg-acc); }
.horosa-sg-foot { position: absolute; left: 22px; bottom: 12px; display: flex; align-items: center; gap: 8px; margin: 0; font-size: 12.5px; color: var(--sg-mut); }
.horosa-sg-foot svg { flex: none; width: 15px; height: 15px; color: var(--sg-good); }
.horosa-sg :focus-visible { outline: 2px solid var(--sg-acc); outline-offset: 2px; }
`;

const SG_STYLE = sgStyle(glyphMask);

// 版面量:由覆盖层实测的布局宽高(不经缩放换算)算出版式与尺寸 —— 与壳启动窗口同一组比例
// (仪器宽 = 窗高 × 0.5,夹在 220–520;窄 / 矮窗口改左右排)。HTML 模板里的启动骨架直接内联本函数源码,同一份算法。
export function sgMetrics(w, h) {
  var row = h < 640 || w < 1000;
  return {
    row: row,
    artW: row ? Math.max(170, Math.min(340, h * 0.56, w * 0.34)) : Math.max(220, Math.min(520, h * 0.5)),
    titleSize: Math.max(22, Math.min(34, h * 0.03)),
    numSize: Math.max(28, Math.min(44, h * 0.04))
  };
}

function prefersDark() {
  try { return !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches); } catch (_) { return true; }
}

// 具名导出只为离屏截图与单测(把各阶段的样子单独渲染出来看);页面里只经 StartupGate 使用
export function StartupGateView(props) {
  const { firstLaunch, mainMsg, extraMsg, elapsed, showElapsed, hasTauri, restarting, restartMsg, probeUrl, onRetry, onRestart, onDiagnostics } = props;
  const rootRef = React.useRef(null);
  const artRef = React.useRef(null);
  const [dark, setDark] = React.useState(prefersDark);
  const [box, setBox] = React.useState({ w: 1480, h: 960 });

  // 版面尺寸直接量覆盖层本身(position:fixed 铺满 = 布局空间),不经缩放换算
  React.useEffect(() => {
    const measure = () => {
      const el = rootRef.current;
      if (el && el.offsetWidth > 0 && el.offsetHeight > 0) setBox({ w: el.offsetWidth, h: el.offsetHeight });
    };
    measure();
    window.addEventListener('resize', measure);
    let mq = null;
    const onScheme = () => setDark(prefersDark());
    try { mq = window.matchMedia('(prefers-color-scheme: dark)'); if (mq.addEventListener) mq.addEventListener('change', onScheme); } catch (_) { mq = null; }
    return () => {
      window.removeEventListener('resize', measure);
      if (mq && mq.removeEventListener) mq.removeEventListener('change', onScheme);
    };
  }, []);

  const armHtml = React.useMemo(() => renderArmillary({ uid: 'sg', palette: dark ? PALETTE.dark : PALETTE.light }), [dark]);

  // [Windows 侧修,建议上游化] horosa_sg_orbit_compositor_v1:外圈一段金光绕圈流动改由样式里的旋转动画驱动(见 sgStyle),
  // 不再起 SVG 自带动画。SVG 自带动画每一帧都在页面主线程上算一次并重画;而这一层正盖在主界面启动的那两三秒上 ——
  // 页面主线程此刻在挂载整个应用,本机服务也在同时启动,实测它把温启到就绪拖慢 6%(进主界面晚约 0.2 秒)。
  // 样式旋转只动合成层:不占主线程、不重画仪器。系统设了「减少动态效果」时由样式里的媒体查询停在原处。

  const { row, artW, titleSize, numSize } = sgMetrics(box.w, box.h);
  const sub = showElapsed ? `${mainMsg}\n已用时 ${elapsed} 秒` : mainMsg;

  return (
    <div className="horosa-sg" ref={rootRef} data-horosa-startup-gate="" data-layout={row ? 'row' : 'column'} role="status" aria-live="polite">
      <style>{SG_STYLE}</style>
      {hasTauri ? (
        <div className="horosa-sg-tools">
          <button type="button" className="horosa-sg-tool" onClick={onDiagnostics}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12h4l2-5 4 10 2-5h6" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" /></svg>
            <span>诊断</span>
          </button>
        </div>
      ) : null}
      <div className="horosa-sg-stage">
        <div className="horosa-sg-art" ref={artRef} style={{ width: artW }} aria-hidden="true" dangerouslySetInnerHTML={{ __html: armHtml }} />
        <div className="horosa-sg-main">
          <div className="horosa-sg-kicker">{firstLaunch ? '版本更新' : '日常启动'}</div>
          <h1 className="horosa-sg-title" style={{ fontSize: titleSize }}>{firstLaunch ? '正在恢复启动' : '正在打开星阙'}</h1>
          <div className="horosa-sg-num" style={{ fontSize: numSize }}>请稍候</div>
          <p className="horosa-sg-sub">{sub}</p>
          {extraMsg ? <p className="horosa-sg-note">{extraMsg}</p> : null}
          {elapsed >= 6 ? (
            <div className="horosa-sg-acts">
              <button type="button" className="horosa-sg-btn horosa-sg-btn--pri" onClick={onRetry}>重试</button>
              {hasTauri && elapsed >= 15 ? (
                <button type="button" className="horosa-sg-btn" onClick={onRestart} disabled={restarting}>重启本地服务</button>
              ) : null}
            </div>
          ) : null}
          {restartMsg ? <p className="horosa-sg-msg">{restartMsg}</p> : null}
          {probeUrl ? <p className="horosa-sg-addr">后端地址：{probeUrl}</p> : null}
        </div>
        <ol className="horosa-sg-steps" aria-label="启动步骤">
          {STEP_NAMES.map((name, i) => (
            <li key={name} className={`horosa-sg-step${i < 2 ? ' is-done' : i === 2 ? ' is-active' : ''}`} aria-current={i === 2 ? 'step' : undefined}>
              <span className="horosa-sg-mark" aria-hidden="true">
                {i < 2 ? <svg viewBox="0 0 10 10"><path d="M2 5.2 4 7 8 3" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg> : null}
              </span>
              <span>{name}</span>
            </li>
          ))}
        </ol>
      </div>
      <p className="horosa-sg-foot">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.5 19 6v5.2c0 4.4-2.7 7.5-7 9.3-4.3-1.8-7-4.9-7-9.3V6l7-2.5Z" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" /><path d="m8.8 12 2.1 2.1 4.5-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>
        <span>只做检查，不改动你的命盘、事盘和设置。</span>
      </p>
    </div>
  );
}
