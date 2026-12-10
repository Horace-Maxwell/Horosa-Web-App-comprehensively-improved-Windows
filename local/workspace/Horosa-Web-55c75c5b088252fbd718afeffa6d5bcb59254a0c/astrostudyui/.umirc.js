const buildForFile = process.env.BUILD_FOR_FILE === '1';
// 共享源码(多个技法 / 页面都在用的组件、工具、数据、常量)—— 两个共享 cacheGroup 共用这一条判据
const SHARED_SRC_RE = /[\\/]src[\\/](components[\\/](kinastro|comp|xq-ui)|utils|data|constants)[\\/]/;
// 首屏路由块:根路由 "/" 的布局层与首页(umi 路由块的固定名)
const FIRST_SCREEN_ROUTE_CHUNKS = new Set(['layouts__index', 'p__index']);

export default {
	publicPath: buildForFile ? './' : '/static/',
	outputPath: buildForFile ? 'dist-file' : 'dist',
	history: buildForFile ? { type: 'hash' } : undefined,
	hash: true,
	dva: {
		immer: false,
	},
	antd: {},
	// antd 文字三色接主题变量(变量在 layouts/app/01-base.less 亮 / 暗两个 :root 各定义一份;兜底 = antd 原值)。
	// 不接时 antd 把 rgba(0,0,0,.85) / #bfbfbf 编译死在样式表里:暗色下 h1–h6、提示条标题、未单独着色的正文是黑字隐身,
	// 亮色下选择框 / 输入框占位符在宣纸底只有 1.6–1.8:1。只接这三个 —— 它们在 antd 源码里不进任何颜色函数
	// (fade / tint / shade 之类遇到 var() 会编译失败;@text-color-secondary 进了 shade(),故不接)。
	// 链接三色同理(antd 原值 #1890ff 在宣纸底只有 2.9:1):@link-color 只进 color 声明与按钮配色 mixin(不进颜色函数);
	// 悬停 / 按下两色在 antd 里由 colorPalette(@link-color) 现算 —— 一并显式改接,那两条现算式就不再求值。
	// 合同:src/utils/__tests__/themeContrastContract.test.js。
	// antd 主色族(按钮 / 单选 / 复选 / 滑块 / 开关 / tabs / 选择器 / 日期格…共一百多条规则)走 antd 自带的变量主题:
	// 'root-entry-name': 'variable' 让组件样式吐 var(--ant-primary-color…) 而不是编译死的 #1890ff;
	// 变量在 layouts/app/22b-tail-fixes.less 末尾一条 :root 里别名到 --horosa-accent 一族(亮 / 暗随主题块自动切),
	// 壳内与挂在 body 上的弹层(Modal / Drawer / Popover / 下拉 / 日期面板)同一来源、不再各页各自盖。
	// 合同:src/utils/__tests__/antdPrimaryAlias.test.js。
	theme: {
		'root-entry-name': 'variable',
		// 全站缺省字体(body,也是挂在 body 上的弹层 / 抽屉 / 下拉继承的):antd 原栈 + 软件自带的罕见字字体(只管扩展区码位,见 global.css)。
		// 罕见字在界面上照原字画,前提是字体栈里有它(utils/rareChars.canRenderRareChar 按「收了即画得出」判)。合同:rareChars.test.js。
		'@font-family': "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, 'Noto Sans', 'HorosaRareCJK', sans-serif, 'Apple Color Emoji', 'Segoe UI Emoji', 'Segoe UI Symbol', 'Noto Color Emoji'",
		'@text-color': 'var(--horosa-ant-text, rgba(0, 0, 0, 0.85))',
		'@heading-color': 'var(--horosa-ant-heading, rgba(0, 0, 0, 0.85))',
		'@input-placeholder-color': 'var(--horosa-placeholder, #bfbfbf)',
		'@link-color': 'var(--horosa-link, #1890ff)',
		'@link-hover-color': 'var(--horosa-link-hover, #40a9ff)',
		'@link-active-color': 'var(--horosa-link-active, #096dd9)',
	},
	// horosa_boot_route_loading_v1(Windows 侧修,建议上游化):页面代码块载入期间的占位由缺省的一行「loading...」换成启动骨架本身
	// (夹在启动骨架与启动等待层两屏之间的那五六帧不再白闪,见 src/components/common/BootRouteLoading.js)。
	dynamicImport: { loading: '@/components/common/BootRouteLoading' },
	// 性能分包:多个技法路由 chunk 曾各自内联同一批重依赖(three/lunar/kinastro 等被双份
	// 打进 5.7MB+4.8MB 两个 chunk,双份下载双份解析)。把 ≥2 处引用的重库/重源码提成命名
	// async vendor chunk;moment 裁掉未用 locale(zh-cn 在 layouts 显式 import 完整路径,
	// 不受 IgnorePlugin 的 context 匹配影响,保留)。回退=注释本段(kill-switch)。
	chainWebpack(config, { webpack }) {
		config.merge({
			optimization: {
				splitChunks: {
					chunks: 'async',
					minSize: 30000,
					maxInitialRequests: 12,
					// WS-N1(2026-07-16):16 → 40。16 时恰好顶格:两个最大页面根(46/47 chunk)的
					// Promise.all 恰 16 项,共享的 9-10 个独立 chunk 文件在场却因请求预算引用不了,
					// 内容被【回灌】进两根各存一份(94 共有模块/重复 2.48MB,dist 白胖 ~5MB)。
					// 首试 30 仍被用满(p__index 组=30 顶格,check-chunk-dup 哨兵实咬)→ 40 留余量。
					// 2026-07-19:40 再顶格(P5 懒化把 CnYiBu 子技法/AstroRelative/ChartMemo 全转
					// async,p__index 组=40 == 上限,哨兵咬)→ 56 续留余量,同判据同回退。
					// 判据:任何组的 Promise.all 长度 == 本值即再次顶格(scripts/check-chunk-dup.js
					// 哨兵盯)。请求数多 = 桌面本地协议零成本/web 静态托管可并发,回灌才是真税。
					// 56 再顶格(外部接口新增一批工具后,umi 组 = 56 == 上限,layouts__index 与 p__index 回灌 41 个共有模块)→ 72(最大组 58),同判据同回退。
					// 72 再顶格(AI 助手子系统改成首帧后 import() 接线,布局层这一组要 72 个分包)→ 96,同判据同回退。
					// 回退 kill-switch:HOROSA_SPLIT_MAXREQ=16。
					maxAsyncRequests: Number(process.env.HOROSA_SPLIT_MAXREQ || 96),
					cacheGroups: {
						vendorsGl: {
							name: 'vendors-gl',
							test: /[\\/]node_modules[\\/](three|astronomy-engine)[\\/]/,
							chunks: 'async',
							priority: 30,
							minChunks: 2,
							reuseExistingChunk: true,
						},
						// 🔴 2026-08-01:原本 echarts 与 d3 同组(vendors-viz),这是把 echarts 懒加载
						// 完全抵消掉的隐形通道 —— 二者「用途宽窄」根本不同:
						//   · d3 是**星盘 SVG 绘制的基础设施**(AstroHelper 用 d3.arc() 画盘,全仓
						//     101 个文件在用),首屏 p__index 的同步图里就要它 → 该 vendor chunk
						//     必然成为 p__index 的同批兄弟,这本身正确。
						//   · echarts 只服务玄学史的两个子页(全仓仅 2 个文件 import)。
						// 同组 = echarts 被 d3 捎带着在**首屏**就拉下来。实测:合并组 1228KB,
						// p__index 的 Promise.all 里赫然含它 —— 玄史页改懒加载等于白做。
						// 故按「宽窄」拆成两组。判据不是体积,是「有几个消费者」(同 heavyEngineImportGraph
						// 测试里 HEAVY_ENGINES 清单的那条边界)。
						// 反向验证:拆前 p__index 批次含该 chunk,拆后只含 vendors-d3、不含 vendors-echarts。
						vendorsD3: {
							name: 'vendors-d3',
							test: /[\\/]node_modules[\\/](d3|d3-[^\\/]+)[\\/]/,
							chunks: 'async',
							priority: 28,
							minChunks: 1,
							reuseExistingChunk: true,
						},
						// WS-N5:minChunks 2→1。echarts 的 async 消费者少,minChunks:2 恒不命中 →
						// 内容匿名内联在数字 id chunk,增删 chunk 时数字 id 重排 = hash 全变,
						// 更新包/HTTP 缓存被无谓击穿。1 = 收编为稳定命名(字节不变,只换名)。
						vendorsChart: {
							name: 'vendors-echarts',
							test: /[\\/]node_modules[\\/](echarts|zrender|@antv)[\\/]/,
							chunks: 'async',
							priority: 29,
							minChunks: 1,
							reuseExistingChunk: true,
						},
						// (WS-N5)原 vendorsCalendar 规则已删:lunar-javascript/sxtwl 被 eager 八字带进
						// p__index/vendors~p__index(有意),async 子 chunk 因父可用性优化不再含它 →
						// 规则永不命中,是死配置(2026-07-16 dist 逆向证实,勿凭它推断 calendar 已提取)。
						// 神数正传:引擎 + 秘数表(~250KB)。其文件在 src/utils/ 下 → 会被 sharedTechnique 的
						// test 命中,且被组件 chunk 与挂载 builder 两处引用即满足 minChunks:2 → 遭提取进
						// shared-technique(全技法共载)。此处以更高 priority 的窄规则截下,令其只随本技法走。
						// 条文库另有 magic comment 的 zhengchuan-verses-* chunk,不受此规则影响。
						zhengchuanEngine: {
							name: 'zhengchuan-engine',
							test: /[\\/]src[\\/]utils[\\/](zhengchuan[A-Za-z]+\.js|data[\\/]zhengchuan(?!.*Verses)[A-Za-z]+\.json)$/,
							chunks: 'async',
							priority: 24,
							minChunks: 1,
							reuseExistingChunk: true,
						},
						// 首屏共享块:shared-technique 曾是「全技法共载」的一整块(5.2MB),首页只要其中一部分也得整块下,
						// 是首屏批次里最大的一件。按「首屏路由块(布局层 / 首页)有没有在用」把共享源码分两组:首屏用到的进
						// shared-first-screen(随首屏批次),只被懒页面共享的留在 shared-technique(进哪个页面才随它下)。
						// 判据只看谁在用,不维护文件清单;minSize 0 —— 首屏那部分再小也不能落回 shared-technique 把整块拖进首屏。
						// 兜底:check-chunk-dup.js ⑥ 首屏字节预算 + ⑦ 懒共享块不得进首屏批次;源码层 firstScreenStaticGraph 合同。
						sharedFirstScreen: {
							name: 'shared-first-screen',
							test: (module, chunks) => SHARED_SRC_RE.test((module.nameForCondition && module.nameForCondition()) || '')
								&& chunks.some((c) => FIRST_SCREEN_ROUTE_CHUNKS.has(c.name)),
							chunks: 'async',
							priority: 21,
							minChunks: 2,
							minSize: 0,
							reuseExistingChunk: true,
						},
						sharedTechnique: {
							name: 'shared-technique',
							test: SHARED_SRC_RE,
							chunks: 'async',
							priority: 20,
							minChunks: 2,
							minSize: 60000,
							reuseExistingChunk: true,
						},
					},
				},
			},
		});
		// 只保留 zh-cn(IgnorePlugin 在本 webpack 版本会连显式 import 的 zh-cn 一起裁掉,
		// 实测破坏中文日期 → 改用 ContextReplacement 精确白名单)
		config.plugin('moment-locale-trim')
			.use(webpack.ContextReplacementPlugin, [/moment[\\/]locale$/, /zh-cn/]);
	},
	title: '星阙 - 玄学与星座云平台',
}
