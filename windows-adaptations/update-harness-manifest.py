#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""Regenerate HARNESS_MANIFEST.md — the tracked inventory of GITIGNORED build-harness files.

WHY: the Windows build harness (Electron shell, release scripts, the dev SKILL) is gitignored by
policy (ships inside the exe, not in the public repo). That makes silent loss invisible to git.
This manifest is the tracked record: file list + sha256 + purpose. `release_selfcheck.py`'s
`harness manifest fresh` gate recomputes the hashes and FAILS the release on any drift or missing
file — so a loss is detected, and the content is recoverable from the shipped exe's app.asar
(electron/*) or the release workflow docs.

Run from the repo root after ANY harness change, before release:
    python windows-adaptations/update-harness-manifest.py
"""
import hashlib
import io
import os
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "windows-adaptations", "HARNESS_MANIFEST.md")

# path (repo-relative, forward slashes) -> one-line purpose
FILES = {
    "desktop_installer_bundle/electron/main.js": "Electron main process (bootstrap, updater, windows, Defender-exclusion hook; v3.11.0 desktop bridge wiring: ipc desktop:tauri-invoke, stdio MCP proxy dispatch before the single-instance lock, page-side update-event mirror, stopOnExit arm; v3.12.0: --horosa-cli branch first in the chain, shell script mode menu + dialogs via shell-text, navigation gate, stdio launch approval dialog)",
    "desktop_installer_bundle/electron/service-manager.js": "runtime manager: python/java spawn, readiness gate, uber-jar build, static+dynamic layered CDS, port retry",
    "desktop_installer_bundle/electron/build-uber-jar.py": "fat-jar -> single uber jar merge (classpath.idx first-wins + SPI union + dir entries) enabling fast static CDS",
    "desktop_installer_bundle/electron/defender-exclusion.js": "consented Windows Defender exclusion of the app runtime (~500x on-access I/O tax fix)",
    "desktop_installer_bundle/electron/job-object.js": "Windows Job Object KILL_ON_JOB_CLOSE so children die with the shell",
    "desktop_installer_bundle/electron/logger.js": "shell logger + rotation",
    "desktop_installer_bundle/electron/preload.js": "renderer bridge (window.horosaDesktop + window.__TAURI_INTERNALS__.invoke → ipc desktop:tauri-invoke, the product frontend's desktop-capability probe)",
    "desktop_installer_bundle/electron/desktop-bridge.js": "horosa_desktop_bridge_electron_v1: Electron replica of the upstream Tauri shell command table (54 commands since v3.12.0 — + tool progress, REST switch, terminal shim trio, shell script mode, shadow-store diverged keep/drop; earlier: AI-material file dialogs, diagnostics, runtime restart/repair, backend endpoints+sid, shadow store, safeStorage master key, auto backup, desktop notifications 6/min burst 3 + dedupe, notify hook six gates, scheduler heartbeat, updater trio, agent/MCP server/MCP client commands); unknown/plugin:* rejected like Tauri",
    "desktop_installer_bundle/electron/mcp-core.js": "local MCP protocol core (pure Node): Host→Origin→Bearer→Version gate, constant-time token, dual era (legacy 2024-11-05/2025-03-26/2025-06-18/2025-11-25 + modern 2026-07-28 with header/meta validation and -32020/-32022), read/additive-only tool filter (denied words, ext_ re-export refused), sessions, SSE subscriptions, rate bucket 1..600/min; v3.12.0: completion/complete, cancel registry + tombstones (-32800), progress frames, per-call budget (_meta.timeoutMs), idempotency keys, client identity, inflight 6, REST switch",
    "desktop_installer_bundle/electron/mcp-server.js": "v3.11.0 local MCP HTTP server (127.0.0.1 only, port 39991..+8): /healthz, /mcp POST/GET(SSE)/DELETE, page bridge (dispatch via executeJavaScript → __horosaAgentTool, results via agent_tool_result_command), endpoint file + token file lifecycle (sweep stale by pid, remove on stop), McpState enable/limits/reveal/rotate",
    "desktop_installer_bundle/electron/mcp-client.js": "v3.11.0 external MCP client (outbound): http/stdio transports, server/discover era probe, read-only-only admission vs allow list, ext_ slug (FNV-1a truncation), spec redaction (header values never leave the shell), MAX 16 servers, HOROSA_MCP_CLIENT kill-switch",
    "desktop_installer_bundle/electron/mcp-stdio.js": "v3.11.0 stdio MCP proxy (`Horosa.exe --horosa-mcp-stdio <endpoint>` for Claude Desktop-style clients): one JSON-RPC line in → POST /mcp → one line out, notifications silent, token never printed, -32700/-32600/-32001/-32601 mapping, modern-line three headers",
    "desktop_installer_bundle/electron/mcp.test.js": "node:test suite for the desktop bridge + MCP core/server/client/stdio: mirrors upstream verify_mcp_smoke.sh probes (401/403/405/406/202/400/404/204, capabilities, filtered tools, sessions, SSE, modern era codes, stdio two-lines) and preflight [226]/[236]/[237] shell assertions; bridge contract ① frontend commands ⊆ table + ② return shapes per Rust signatures",
    # SELF-HEAL-R3:两张 harness UI 页此前只被哨兵门守住内容、却不在校验和清单里(silent loss
    # 不可见)。loading.html 现在承载修复屏的可行动按钮与 'restarting' 状态,必须收编。
    "desktop_installer_bundle/electron/loading.html": "startup/repair screen (stepper, retry/repair/open-logs/copy-diag + download-full-installer action, runtime-state renderer)",
    "desktop_installer_bundle/electron/update-progress.html": "update download-progress window UI",
    "desktop_installer_bundle/scripts/e2e_loading_screen.cjs": "SELF-HEAL-R3 E2E: drives the real loading.html through the real preload bridge (button visibility / click routing / BUSY states / crashed-webContents reload contract)",
    "desktop_installer_bundle/electron/update-flow.js": "auto-update flow (sidecar-stop-before-install, progress window)",
    "desktop_installer_bundle/electron/update-signature.js": "Ed25519 update-signature verify",
    "desktop_installer_bundle/electron/update-progress-preload.js": "download-progress window preload",
    "desktop_installer_bundle/electron/service-manager.test.js": "node:test suite for the runtime manager",
    "desktop_installer_bundle/electron/defender-exclusion.test.js": "PERF-R11 T2: node:test suite for the Defender-exclusion state classifier (suspect/verified/failed table incl. the 2026-07-23 real-world marker)",
    "desktop_installer_bundle/scripts/startup_ab.cjs": "PERF-R11 T5a horosa_startup_ab_v1: committed startup acceptance harness (isolated dual-arm, dual-caliber warm/cold, #64 machine fingerprint per sample, budget triplet lockstepped with PERF_BASELINE via check_perf_baseline_evidence)",
    "desktop_installer_bundle/electron/update-flow.test.js": "node:test suite for the update flow",
    "desktop_installer_bundle/electron/update-signature.test.js": "node:test suite for signature verify",
    "desktop_installer_bundle/scripts/release_selfcheck.py": "release gate: sentinels, hashes, feed, signature, THIS manifest",
    "desktop_installer_bundle/scripts/check_docs_lockstep.py": "docs-lockstep gate (gotcha #108): --pre = selfcheck end gate (SKILL 附节门数/gotcha 计数与索引/本版 gotcha+SELFCHECK_LOG 条目/CLAUDE.md 零漂移数字/memory CURRENT); --post = verify_release_live 第 4 件(memory 切换/gotcha RELEASED/发货 sha 落笔/winget/manifest). 文档没更新=没发完。memory 目录按仓库路径现算(HOROSA_CLAUDE_MEMORY_DIR 可覆盖)。",
    "desktop_installer_bundle/scripts/backup_local_only.py": "off-machine snapshot: gitignored harness/docs files (regenerable dirs excluded) + this repo's Claude project memory -> dated zip under %USERPROFILE%/HorosaBackups; refuses credential-looking files; only a copy kept off the machine counts as a backup",
    "desktop_installer_bundle/scripts/release_preflight.py": "pre-release env checks",
    "desktop_installer_bundle/scripts/stage-runtime.cjs": "stages local/workspace/runtime -> build/app-runtime payload",
    "desktop_installer_bundle/scripts/build-renderer.cjs": "frontend build wrapper",
    "desktop_installer_bundle/scripts/sign-update.cjs": "Ed25519 signing of release assets",
    "desktop_installer_bundle/scripts/write-app-update-yml.cjs": "app-update.yml generator (updater feed)",
    "desktop_installer_bundle/scripts/patch-nsis-template.cjs": "PERF-R7 I-1 install-speed: build-time controlled patch of app-builder-lib extractAppPackage.nsh (same-volume move-first instead of the second full-tree copy; version-pinned, exact-anchor, idempotent)",
    "desktop_installer_bundle/scripts/delta-report.py": "DELTA-V2: blockmap differential estimator + payload-manifest diff (powers the differential-efficiency release gate)",
    "desktop_installer_bundle/scripts/hostile_env_smoke.ps1": "PERF-R6 B-1: hostile-env packaged-app smoke (poisoned PYTHON*/JAVA*/proxy/GBK -> ready + /chart 200 + clean logs)",
    "desktop_installer_bundle/scripts/verify_kentang_services.py": "institutional gate: every kentang technique backend (KENTANG_SERVICE_SPECS) imports+resolves+instantiates in the packaged runtime, in BOTH forward and reverse spec order (order-poisoning coverage — the v3.2.0 太乙 404 only reproduced qizheng-before-taiyi); wired into release_selfcheck.py",
    "desktop_installer_bundle/scripts/verify_all_services.py": "institutional gate: launches the packaged chart service and POSTs a REAL request to EVERY mounted python route (eager + kentang) in the post-warmup production state, with a mount-drift check (new service without a probe row = release FAIL); wired into release_selfcheck.py",
    "desktop_installer_bundle/electron/update-splash.js": "detached PowerShell WPF 'installing update' splash for the silent-install minutes (survives the NSIS taskkill of Horosa.exe; self-closes on relaunch/timeout; HOROSA_UPDATE_SPLASH=0)",
    "desktop_installer_bundle/assets/installer.nsh": "NSIS hooks: disk-space gate, uninstall cleanup (v3.12.0: + removes the terminal-command PATH entry on a true uninstall only), OS gate, details-visible install log + phase banners",
    "desktop_installer_bundle/package.json": "the packaging project itself: the whole build:desktop / dist:win / verify script chain + electron-builder config (files, extraResources, nsis, publish); losing it breaks every build",
    "desktop_installer_bundle/package-lock.json": "pins the exact Electron / electron-builder / build-tool versions the release chain was verified with",
    ".claude/skills/horosa-dev/SKILL.md": "the dev/sync/release runbook CORE (rules + runbooks + commands; restructured 2026-07-04)",
    ".claude/skills/horosa-dev/references/gotchas-full.md": "the full numbered institutional gotcha archive (the current count lives only in SKILL.md's header and is machine-checked by docs-lockstep; verbatim history + topic index; new gotchas append HERE, newest-first in the list). ★ Read the topic index first — rows '我方自研改造把产品搞坏的四类'(#79/#84/#83④/#94) / '上游超集收敛/退役我方实现'(#101 五件套 + #86) / '上游护栏在 Windows 假阳'(#86+#96 pathsep 四例) / '验证手段本身不可信'(#71) are the highest-recurrence traps.",
    "docs/SELFCHECK_LOG.md": "per-release local archive of the FULL process detail (root causes, measured numbers, what the gates caught, what was deliberately NOT done and why). gitignored like the skill — losing it loses every release's reasoning, so it is inventoried here for the same reason gotchas-full.md is.",
    "docs/perf-artifacts/INDEX.md": "reading guide for the local raw perf-evidence archive (per-round acceptance JSONs, warm A/B details, diagnostic dumps, full build/test logs). PERF_BASELINE.md holds the CONCLUSION numbers (tracked+gated); this index is the entry point to their per-sample provenance. Losing the archive loses history only, never the guard rails — but losing the index silently orphans the evidence, so it is inventoried.",
    "CLAUDE.md": "repo-root session baseline (paths, red lines, verification entry points; local-only)",
    "desktop_installer_bundle/scripts/run_pytest_embedded.ps1": "one-command astropy pytest on the EMBEDDED interpreter (gotcha #29 recipe as code)",
    "desktop_installer_bundle/scripts/verify_release_live.ps1": "post-release LIVE verification: server digests==local + prerelease/latest + feed probe (SKILL 铁律 12 as code)",
    "desktop_installer_bundle/scripts/check-symbol-binding.cjs": "issue #51 gate: babel-scope scan — any bare reference to a utils-exported symbol without import/local binding fails the release (half-stripped import ReferenceError class)",
    "desktop_installer_bundle/scripts/verify_technique_open_smoke.cjs": "v3.11.0 overwrite-patch gate (issue #83, gotcha #105): launches the PACKAGED app (release/win-unpacked/Horosa.exe) in an isolated profile with a CDP port, switches through EVERY top-level technique via the real nav popup and asserts no pageerror / no React error log / no TechniqueErrorBoundary fallback card / header text == target; writes release/technique-open-smoke.json bound to app.asar + Setup exe sha256 (selfcheck gate `technique open live smoke evidence` verifies the evidence is for THIS build). Negative self-proof: the shipped v3.11.0 build fails exactly on liureng.",
    "desktop_installer_bundle/scripts/make-utf8-java-launchers.ps1": "v3.13.1 (gotcha #115 lesson 10): build-time generator for java-utf8.exe / jcmd-utf8.exe next to the shipped java.exe — byte copies whose manifest adds activeCodePage UTF-8, so the JDK 17 ANSI launcher / VM can start and load native libraries from a folder outside the system code page (Chinese user name on an English-locale Windows); also python-utf8.exe next to python.exe (lesson 13: the Swiss Ephemeris C library reads its folder in the ANSI code page, so any non-ASCII folder breaks ephemeris files); called by stage-runtime.cjs, deterministic, verified by the selfcheck gate java / python UTF-8 launchers",
    "desktop_installer_bundle/scripts/check-slice-prop-coverage.cjs":"v3.13.1 gate (gotcha #115): a class component defined AND instantiated in the same file (our render slices) must receive every this.props.X it reads at each non-spread JSX site, and a per-key shouldComponentUpdate must compare every prop it reads; --self-test proves both gap kinds; --paths runs on out-of-tree negative copies. Caught BaZi flow-gods ignoring 天医口径 and the 占星 行星 tab ignoring 行星列表密度",
    "desktop_installer_bundle/scripts/check-dva-effects-placement.cjs": "v3.15.0 gate (gotcha #118): every generator method in a dva model must sit directly inside `effects` (a merge once pasted an effect between `state` and `reducers`; valid JS, silently dead effect). AST-based, --self-test discriminates 0/1/1, floor of 30 effects.",
    "desktop_installer_bundle/scripts/verify_dianji_figures_live.cjs": "v3.16.0 live probe (gotcha #119): launches the packaged app in an isolated profile, opens the classics page, installs the release-page figure pack through the real file picker, asserts N/N figures installed under %LOCALAPPDATA%\\HorosaDesktop\\dianji_figures, one original figure decoded in the reader, then removes them through the page and asserts the folder is empty. Evidence release/dianji-figures-live.json bound to asar + exe + pack sha256; selfcheck gate reads it. Re-run after every dist:win.",
    "desktop_installer_bundle/scripts/verify_true_random_live.cjs": "v3.15.0 live probe (gotcha #118): launches the packaged app and, for each of the eleven random casts, shows the result differs with the real system source and is identical when only crypto.getRandomValues is frozen (so Math.random, the clock and the backend do not influence a cast). Evidence release/true-random-live.json bound to asar + exe sha256; selfcheck gate reads it. Re-run after every dist:win.",
    "desktop_installer_bundle/scripts/check-dup-members.cjs":"v3.14.0 gate (gotcha #117): no class body may define the same method twice (static and instance counted separately, getters/setters ignored) and no JSX tag may carry the same attribute twice - the later one silently wins with zero build warnings; --self-test proves both kinds are caught. Caught the 3D chart page ending up with two componentDidMount after a merge",
    "desktop_installer_bundle/scripts/check-this-member-binding.cjs": "v3.11.0 gate (gotcha #104; v2 since the v3.11.0 overwrite patch, gotcha #105): A `this.x(` calls (all classes with known super) / B `this.x` value refs (React classes only) / C `this.state` dereference in a class that never initializes state — every `this.x(` call inside a class body must resolve in that class (methods/props/this.x= assignments/React API/local superclass chain); guarded optional hooks exempt. Catches upstream hunks landing in our sliced child components with the parent's `this.onOptionChange` form (TypeError on click; invisible to symbol-binding/no-undef/render smoke)",
    "desktop_installer_bundle/scripts/check-desktop-bridge-contract.cjs": "v3.11.0 gate mirroring upstream check_desktop_bridge_contract.js: ① frontend invoke literals ⊆ desktop-bridge.js command table (plugin:* excepted), ② Vec-returning commands' invokeOptional wrapper consumers read .value, table names must exist upstream; extraction failure = red, --self-test six vectors",
    "desktop_installer_bundle/scripts/verify_mcp_smoke.cjs": "v3.11.0 live MCP smoke for the packaged app (mirror of upstream verify_mcp_smoke.sh): endpoint file → healthz/401/403/406/405 → initialize/tools/resources/prompts/logging → SSE → sessions; --modern era probes; --stdio <Horosa.exe> proxy two-lines; --expect-down",
    "desktop_installer_bundle/scripts/verify_java_data_probes.cjs": "v3.11.2 (gotcha #109 收尾): real-machine JAVA DATA-LEVEL probes on the packaged app — isolated profile, opens 紫微/八字/六壬, asserts every own-port response is 200 with Encrypted: 2 (response-crypto v2 really in use), 紫微 pillars/农历/命局/12 palaces on screen, 八字 pillars == 紫微 pillars == 六壬 board pillars == Python 太乙 engine for the same clock time (cross-engine oracle), 六壬 board drawn after 起课 with 12 god abbreviations, new-Python /jieqi/nongli 2033 leap month == 闰冬月 (the table the JUnit NongliBeijingTableTest depends on; that JUnit hard-connects :8899 so it is a false red while the owner's older instance is resident), zero pageerror. Evidence JSON bound to app.asar + Setup exe sha256 → selfcheck gate `java data probes evidence`.",
    "desktop_installer_bundle/scripts/verify_mcp_live_smoke.ps1": "v3.11.2 (gotcha #109): ONE-COMMAND live MCP smoke of the packaged app — isolated profile with seeded preferences.json (agent_enabled + mcp_server_enabled, else the MCP server never starts), spawn win-unpacked with CDP, wait for 'Local runtime ready', enable the frontend agent switch over CDP (page bridge registers only then), run verify_mcp_smoke.cjs --modern --stdio (34 probes), graceful CDP Browser.close (taskkill leaves the endpoint file → expect-down red), then --expect-down. Replaces the hand-assembled flow that hit three traps in a row on v3.11.2.",
    "desktop_installer_bundle/scripts/mcp_live_smoke_cdp.cjs": "v3.11.2 (gotcha #109): CDP helper for verify_mcp_live_smoke.ps1 — `enable <port>` sets localStorage horosa.ai.agent.enabled=1 in the app page and reloads; `close <port>` sends Browser.close for a graceful quit. puppeteer-core resolved from the frontend node_modules; repo root derived from the script path.",
    "desktop_installer_bundle/scripts/umi_port_remap.cjs": "v3.12.0 (gotcha #113): NODE_OPTIONS --require preload for online-regime umi when the owner's resident app holds :8899/:9999 — patches net.Socket.prototype.connect so loopback 9999/8899 go to an isolated stack (HOROSA_UMI_PORT_REMAP='9999=19999,8899=18899'); covers undici fetch / http / jsdom XHR; no-op when the env var is unset.",
    "desktop_installer_bundle/scripts/perf-r13/beandump_diff.py": "PERF-R13 (gotcha #110) HOROSA_JAVA_BEAN_DUMP 两份快照等价比对(忽略易变字段;CGLIB 类名后缀每轮随机不算差异)",
    "desktop_installer_bundle/scripts/perf-r13/cold_standalone.ps1": "PERF-R13 (gotcha #110) 冷启分相:headless standalone + packed 载荷,保留沙箱读 history/ledger",
    "desktop_installer_bundle/scripts/perf-r13/first_chart_probe.cjs": "PERF-R13 (gotcha #110) 真机首盘探针:打包版隔离档案 + CDP 资源计时 + jcmd 挂 JFR 到壳起的 Java;--clear-restore 制造下次 miss;--nav <key> 抓页首批请求",
    "desktop_installer_bundle/scripts/perf-r13/java_ab_run2.ps1": "PERF-R13 (gotcha #110) A/B 计时驱动(old/new/new-nopre/newsplit 各 N 次,无 CDS 无 JFR)",
    "desktop_installer_bundle/scripts/perf-r13/java_ab_trees.ps1": "PERF-R13 (gotcha #110) A/B 树构建:发货 jar 与新 jar 各 extract+merge-tree(含 --split),写 argfile",
    "desktop_installer_bundle/scripts/perf-r13/java_first_request.ps1": "PERF-R13 (gotcha #110) 独立起 Python+Java 发首请求计时(注意:Java 请求需前端签名头,直连 500;仅 Python 直连有效)",
    "desktop_installer_bundle/scripts/perf-r13/java_jfr_startup.ps1": "PERF-R13 (gotcha #110) 独立起 Java 后端(壳同款 JVM 参数 + 壳同款 env:Mongo fallback/cron=0/…)+ JFR 采样;-TreeDir/-NoCds/-NoJfr/-BeanDump/-ExtraEnv 供 A/B",
    "desktop_installer_bundle/scripts/perf-r13/jfr_analyze.py": "PERF-R13 (gotcha #110) JFR ExecutionSample/NativeMethodSample 归因(阶段/我方最内层帧/框架组/jar 枚举与 XML 解析调用链;多文件合并)",
    "desktop_installer_bundle/scripts/perf-r13/jfr_events_analyze.py": "PERF-R13 (gotcha #110) JFR 事件档(ClassLoad/File*/Socket*/Monitor/Park/ThreadStart)主线程归因",
    "desktop_installer_bundle/scripts/perf-r13/ledger_summary.py": "PERF-R13 (gotcha #110) 分相账本汇总打印(history 逐轮 + ledger 逐层逐段)",
    "desktop_installer_bundle/scripts/perf-r13/nav_latency_probe.cjs": "PERF-R13 (gotcha #110) 导航探针:27 顶层页真点两轮,header 翻转 ms + DOM-settle(MutationObserver 静默 500ms)+ 网络落回",
    "desktop_installer_bundle/scripts/perf-r13/perf_accept_launch.ps1": "PERF-R13 (gotcha #110) 起隔离打包版(CDP 9333)并驱动 perf_acceptance.cjs 三场景验收,收尾 CDP 关闭",
    "desktop_installer_bundle/scripts/perf-r13/py_gate_test.ps1": "PERF-R13 (gotcha #110) Python 两道门探针:工作区 astropy 独立起服务,/jdn/date vs /taiyi/pan 并行探门时刻;-EarlyGate 0/1 对照",
    "desktop_installer_bundle/scripts/perf-r13/py_import_cost.py": "PERF-R13 (gotcha #110) 排盘服务逐模块 import 成本(基础墙 / CORE_SERVICE_SPECS / kentang / 预热函数)",
    "desktop_installer_bundle/scripts/perf-r13/warm_phase_probe.ps1": "PERF-R13 (gotcha #110) 温启分相账本:同一隔离档案连跑 N 次,抓 startup-history + startup-ledger(HOROSA_JAVA_STARTUP_PROFILE=1 出 Spring 步账)",
    "desktop_installer_bundle/scripts/winget-pr.sh": "v3.11.2 (gotcha #109): pure-API winget PR flow used since v3.7.x but hand-typed each round — verifies InstallerSha256 == SHA256SUMS, dedupes open PRs, syncs the fork with upstream master, creates branch horosa-<ver>, PUTs the 3 manifests via the Contents API, opens the PR with the standard body. --dry-run stops before writing.",
    "desktop_installer_bundle/scripts/check-no-undef.cjs": "issue #65/#68 gate (gotcha #98): full no-undef scope analysis over every src file — ANY undeclared identifier fails the release. Strictly wider than check-symbol-binding, whose candidate set is only utils export names (that is exactly why it could not see `opt is not defined`, which crashed the 三式 page from v3.8.0 through two releases). Keep BOTH: this one catches any undeclared identifier, that one names the missing import.",
    "desktop_installer_bundle/scripts/perf_acceptance.cjs": "PERF-R9 acceptance harness: drives the REAL packaged Electron shell over CDP and measures owner's criterion (click -> centre+right panels fully painted <= 1s) per technique, reading window.__horosaPerf. CONNECT-ONLY — never starts or kills a process (the owner keeps their own Horosa running; killing it is a red line). Needs HOROSA_PERF_DEBUG_PORT set on the app (electron/main.js:horosa_perf_remote_debug_v1, off by default).",
    # 2026-07-07: local/Horosa_Local_Windows.bat/.ps1 promoted to TRACKED (git-safe) so the public
    # README's "web one-click from source" section can point to them — dropped from this manifest
    # (which only inventories GITIGNORED harness). check_local_launchers still pins them on disk
    # (existence / dual-engine parse / encoding / sentinels); git now guards against silent loss.

    # ── PERF-R9 G6:以下 16 个 scripts/ 文件长期在清单之外(30 个只收编了 14 个)。
    # 最危险的是 resolve-project.cjs —— build-renderer.cjs 与 stage-runtime.cjs 都 require 它,
    # 丢了构建直接崩,而清单门当时看不见。下方 discover() 已把「漏登记」变成硬失败。
    "desktop_installer_bundle/scripts/resolve-project.cjs": "locates the Horosa product workspace dir; HARD dependency of build-renderer.cjs + stage-runtime.cjs (losing it breaks the build)",
    "desktop_installer_bundle/scripts/check_runtime_native_deps.py": "build-time guard: every native extension in the bundled Python resolves its DLLs on a CLEAN machine (no VC++ redist, no system Python)",
    "desktop_installer_bundle/scripts/clean_machine_cold_warm_check.py": "runs Horosa.exe with isolated user/temp dirs and measures cold/warm runtime startup (the startup-budget evidence source)",
    "desktop_installer_bundle/scripts/installer_custom_dir_smoke.py": "NSIS custom install-directory behaviour without GUI automation (dangerous-dir / MAX_PATH negative cases)",
    "desktop_installer_bundle/scripts/start-standalone-runtime.cjs": "starts the embedded runtime standalone (prints HOROSA_RUNTIME_READY) for harness probes without the Electron shell",
    "desktop_installer_bundle/scripts/patch-win-exe-icon.cjs": "stamps assets/horosa_setup.ico onto the built exe via rcedit",
    "desktop_installer_bundle/scripts/winget-manifest.cjs": "generates the winget manifests for the current release (winget install path)",
    "desktop_installer_bundle/scripts/set-staging.cjs": "staged-rollout helper: writes electron-updater's optional stagingPercentage into the published latest.yml",
    "desktop_installer_bundle/scripts/_update_feed_probe.js": "manual auto-update FEED probe (diagnostic): runs the real NsisUpdater against the real GitHub feed with a forced-low currentVersion",
    "desktop_installer_bundle/scripts/generate_brand_assets.py": "regenerates installer brand assets (icon + NSIS header/sidebar bitmaps) from the single source logo",
    "desktop_installer_bundle/electron/launcher-armillary.js": "v3.16.1 armillary-sphere SVG engine for the startup window / download-progress window / installer sidebars (byte copy of the upstream launcher engine; the frontend StartupGate draws the same instrument, pinned by startupArmillaryWinShellParity.test.js)",
    "desktop_installer_bundle/electron/horosa-glyph-mask.png": "v3.16.1 Horosa glyph mask used at the centre of the armillary (same image as astrostudyui/src/assets/horosa-glyph-mask.png; sha256 pinned by the shell-launcher parity gate)",
    "desktop_installer_bundle/scripts/render-installer-art.cjs": "v3.16.1 renders the NSIS welcome / uninstall sidebars (164x314 24-bit BMP) in the black-and-gold launcher look via Electron (npx electron scripts/render-installer-art.cjs)",
    "desktop_installer_bundle/scripts/verify_launcher_live.cjs": "v3.16.1 live probe of the startup window on the packaged app (fresh isolated profile incl. TEMP -> cold payload prepare; CDP sampling: armillary drawn, glyph mask loads, percentage monotonic inside the component segment, step placement, workspace reached); evidence release/launcher-live.json bound to asar + exe sha256, checked by the `launcher live evidence` gate",
    "desktop_installer_bundle/scripts/clean_machine_battery.ps1": "v3.16.1 real-install battery on the shipped Setup exe: silent install to a chosen dir + refusal cases + shortcuts, hostile-env smoke on the installed app (code pages 936 / 65001), startup-window live probe + every technique page under a CJK+space TEMP/profile, silent uninstall with zero-residue check; refuses to run next to a registered install or a running Horosa.exe",
    "desktop_installer_bundle/electron/shell-dialog.js": "v3.16.1 the shell's own message / confirm / fatal dialogs in the launcher look: showMessageBox(parent, options) is a drop-in for dialog.showMessageBox (same options, same result shape), showFatalBox for the two exit paths; frameless modal window sized from the page's own viewport report (fractional-DPI safe); any failure or HOROSA_SHELL_DIALOG=0 falls back to the native box",
    "desktop_installer_bundle/electron/shell-dialog-preload.js": "v3.16.1 preload for shell-dialog.html (model / fit / respond only; contextIsolation)",
    "desktop_installer_bundle/electron/shell-dialog.html": "v3.16.1 dialog page: same palette + armillary as loading.html, all text written as plain text, Esc = cancel id, default button focused",
    "desktop_installer_bundle/electron/shell-dialog.test.js": "v3.16.1 node tests (in npm run verify): normalizeOptions contract + source scan that no shell module calls dialog.showMessageBox / showErrorBox directly (with a call-vs-mention negative proof)",
    "desktop_installer_bundle/electron/update-splash-emblem.png": "v3.16.1 armillary picture shown on the update-install splash (rendered by scripts/render-installer-art.cjs; handed to the PowerShell window as a temp copy)",
    "desktop_installer_bundle/scripts/e2e_shell_dialog.cjs": "v3.16.1 real-window E2E of the themed dialog (click / Esc / Enter / checkbox / close = cancel / plain-text rendering / size fit incl. width at 150% DPI / fatal box / both native fallbacks); npx electron scripts/e2e_shell_dialog.cjs [shots dir]",
    # v3.12.0:界面简繁 / 导航闸 / 备份目录分层 / 外部连接(MCP 2025-11-25 · REST · 终端命令 horosa)
    "desktop_installer_bundle/electron/shell-strings.json": "v3.12.0 shell text single source (native menu / dialogs / notifications / window titles / update splash): id -> {hans, hant}; hant column generated by scripts/gen-shell-hant-table.cjs --strings from the product frontend's display converter",
    "desktop_installer_bundle/electron/shell-text.js": "v3.12.0 shell script mode (简/繁): t(id,args) lookup with one-pass {placeholder} fill, convertText() via the generated table, mode persisted in userData (shell-script.txt), setMode re-renders the menu and pushes to pages",
    "desktop_installer_bundle/electron/shell-script.js": "v3.12.0 in-page converter for the shell's own pages (loading.html / update-progress.html): lazy-loads shell-hant-table.js only in 繁体 mode, converts text nodes + attributes in place",
    "desktop_installer_bundle/electron/shell-hant-table.js": "GENERATED (scripts/gen-shell-hant-table.cjs): every CJK run in the shell pages and shell status strings -> 繁体 per the product frontend converter; selfcheck re-derives it (--check)",
    "desktop_installer_bundle/electron/shell-text.test.js": "node:test suite for shell-text (lookup / placeholders / mode persistence / table freshness: every CJK literal in the shell sources is in the generated table)",
    "desktop_installer_bundle/scripts/gen-shell-hant-table.cjs": "v3.12.0 generator for electron/shell-hant-table.js + the hant column of shell-strings.json (bundles the frontend hantConverter with the product tree's esbuild); --check for the release gate",
    "desktop_installer_bundle/electron/navigation-guard.js": "v3.12.0 navigation gate on every webContents (will-navigate / will-redirect / setWindowOpenHandler): app origin + whitelisted shell pages stay, external http(s) opens in the system browser, every other scheme is refused",
    "desktop_installer_bundle/electron/navigation-guard.test.js": "node:test suite for the navigation gate (allowed origins / shell files / external links / refused schemes / redirects)",
    "desktop_installer_bundle/electron/shadow-store.js": "v3.12.0 shadow store with per-app backup subdir (Documents/Horosa Backups/星阙) + legacy-dir merged listing, diverged-copy keep/drop commands",
    "desktop_installer_bundle/electron/rest-api.js": "v3.12.0 local REST /api/v1 over the MCP server (default off; Host/Origin/Bearer gate before the switch; GET aliases, OpenAPI 3.1 doc, 422 tool errors with data backfill, 503 Retry-After, ?stream=1 SSE progress, disconnect = cancel)",
    "desktop_installer_bundle/electron/horosa-cli.js": "v3.12.0 terminal command `horosa` (runs under ELECTRON_RUN_AS_NODE via resources/bin/horosa.cmd or `Horosa.exe --horosa-cli`): status/tools/call/shortcuts, endpoint verify before the token is sent, SSE progress to stderr, Ctrl-C cancels (exit 130)",
    "desktop_installer_bundle/electron/cli-shim.js": "v3.12.0 terminal command shim: adds resources\\bin to HKCU Environment Path keeping the value kind (REG_EXPAND_SZ; never setx / SetEnvironmentVariable), refuses a foreign horosa on PATH, WM_SETTINGCHANGE broadcast; uninstall cleanup lives in installer.nsh",
    "desktop_installer_bundle/resources/bin/horosa.cmd": "v3.12.0 shipped terminal shim (pure ASCII, CRLF): ELECTRON_RUN_AS_NODE=1 + Horosa.exe + app.asar.unpacked/electron/horosa-cli.js, exit code passed through",
}

# PERF-R9 G6:刻意不收编的文件 + 理由。空理由/占位理由视同未登记。
# 与 FILES 一起构成「discover() 发现的每个文件都必须被解释」的完备集。
EXEMPT = {
    "desktop_installer_bundle/electron/__pycache__": "Python 字节码副产物,非源文件",
    "desktop_installer_bundle/scripts/__pycache__": "Python 字节码副产物,非源文件",
    "desktop_installer_bundle/scripts/perf-r13": "PERF-R13 测量脚本目录容器 —— 内容逐文件在 FILES 在册",
}

# 发现式核对的扫描面。清单此前是**纯手工白名单**,新增文件不登记也没人发现 ——
# 这正是 16 个文件长期在外的机制原因(G6)。
DISCOVER_DIRS = [
    "desktop_installer_bundle/electron",
    "desktop_installer_bundle/scripts",
]
DISCOVER_EXTRA_FILES = [
    "desktop_installer_bundle/assets/installer.nsh",
    "desktop_installer_bundle/resources/bin/horosa.cmd",
]


def discover():
    """枚举扫描面下的全部文件(repo 相对、正斜杠)。"""
    found = set()
    for d in DISCOVER_DIRS:
        base = os.path.join(ROOT, d.replace("/", os.sep))
        if not os.path.isdir(base):
            continue
        for name in sorted(os.listdir(base)):
            p = os.path.join(base, name)
            rel = f"{d}/{name}"
            if os.path.isdir(p):
                found.add(rel)          # 目录也要被解释(通常走 EXEMPT)
            else:
                found.add(rel)
    for f in DISCOVER_EXTRA_FILES:
        if os.path.isfile(os.path.join(ROOT, f.replace("/", os.sep))):
            found.add(f)
    return found


def audit_coverage():
    """返回 (未登记, 陈旧豁免) —— 供本脚本与 release_selfcheck 共用同一判据。"""
    found = discover()
    known = set(FILES) | set(EXEMPT)
    unaccounted = sorted(f for f in found if f not in known)
    stale_exempt = sorted(k for k in EXEMPT if not os.path.exists(os.path.join(ROOT, k.replace("/", os.sep))))
    return unaccounted, stale_exempt


def sha256(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def is_ignored(rel):
    try:
        r = subprocess.run(["git", "check-ignore", rel], cwd=ROOT,
                           capture_output=True, text=True)
        return r.returncode == 0
    except OSError:
        return None


def main():
    rows = []
    missing = []
    for rel, purpose in sorted(FILES.items()):
        p = os.path.join(ROOT, rel.replace("/", os.sep))
        if not os.path.isfile(p):
            missing.append(rel)
            continue
        ign = is_ignored(rel)
        tag = "gitignored" if ign else ("tracked" if ign is False else "?")
        rows.append((rel, sha256(p), os.path.getsize(p), tag, purpose))

    with io.open(OUT, "w", encoding="utf-8", newline="\n") as f:
        f.write("# HARNESS_MANIFEST — tracked inventory of the (mostly gitignored) Windows build harness\n\n")
        f.write("Generated by `windows-adaptations/update-harness-manifest.py`. Do not edit by hand.\n")
        f.write("`release_selfcheck.py` gate `harness manifest fresh` recomputes these hashes and fails the\n")
        f.write("release on drift/missing — silent loss of a gitignored harness file becomes detectable.\n")
        f.write("Recovery: `electron/*` ship inside the released exe's `resources/app.asar`; scripts/SKILL are\n")
        f.write("additionally reconstructible from session records. See windows-adaptations/README.md (five-layer contract).\n\n")
        f.write("| file | sha256 | bytes | git | purpose |\n|---|---|---|---|---|\n")
        for rel, digest, size, tag, purpose in rows:
            f.write("| `%s` | `%s` | %d | %s | %s |\n" % (rel, digest, size, tag, purpose))
    print("wrote %s (%d files%s)" % (OUT, len(rows),
          ("; MISSING: " + ", ".join(missing)) if missing else ""))
    return 1 if missing else 0


if __name__ == "__main__":
    sys.exit(main())
