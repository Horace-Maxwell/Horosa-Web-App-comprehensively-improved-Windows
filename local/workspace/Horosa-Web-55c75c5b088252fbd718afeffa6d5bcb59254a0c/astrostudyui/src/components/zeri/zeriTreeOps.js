// 择日工作台(*ZeriWorkbench 与天星条件构建框)共用的条件树小工具,原先各抄一份、逐字相同,收成单一来源:
// 方案导出存文件 / 连接门选项 / 树路径取改删 / UI 叶 DFS 收集 / 判读树门名 / 日期串。
import { saveBlobSmart } from '../../utils/fileSave';
import { ZERI_GATE_CN } from '../../divination/zeri/zeriExplainText';
import { pad2 } from './zeriHostUtils';
import { toDateOrNull } from '../../utils/dateTimeParse';
import { civilJdnOfDateStr } from '../../utils/dateStrSafe';

// 存文本文件:桌面壳走保存桥选目录,浏览器走 <a download>;取消 / 失败静默,不报成功。
export function downloadText(text, filename, mime){
	try{
		return saveBlobSmart(filename, new Blob([text], { type: mime || 'text/plain;charset=utf-8' }));
	}catch(e){ return null; /* 受限 webview 环境静默 */ }
}
export function downloadJson(text, filename){
	return downloadText(text, filename, 'application/json;charset=utf-8');
}

// 结果表导出 CSV(RFC 4180:含逗号 / 引号 / 换行的格加双引号、内部引号成对);前置 BOM,表格软件按 UTF-8 认中文。
// 以 = + - @ 制表符 回车 换行(及全角 ＝ ＋ － ＠)开头的文字格前加单引号(OWASP「CSV Injection」页的建议):表格软件否则把它当公式算 ——
// 公元前日期「-0500-01-01」会被算成一个数,别人做的条件名也可能借此执行公式。纯数字格(序号 / 时长)不动
export function toCsv(header, rows){
	const cell = (v)=>{
		const raw = `${v === undefined || v === null ? '' : v}`;
		const t = typeof v === 'number' ? raw : (/^[=+\-@\t\r\n＝＋－＠]/.test(raw) ? `'${raw}` : raw);
		return /[",\r\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
	};
	return `\ufeff${[header, ...rows].map((r)=>r.map(cell).join(',')).join('\r\n')}\r\n`;
}

export const JOINER_OPTIONS = [
	{ value: 'all', label: '且 AND' },
	{ value: 'any', label: '或 OR' },
	{ value: 'xor', label: '异或 XOR' },
];

// ── 树路径纯工具(path=[]=根;[i,j]=children 索引链) ──
export function getAt(tree, path){
	let node = tree;
	for(const i of path){
		if(!node || !node.children){ return null; }
		node = node.children[i];
	}
	return node || null;
}
export function mapAt(tree, path, fn){
	if(!path.length){ return fn(tree); }
	const [head, ...rest] = path;
	return { ...tree, children: tree.children.map((c, i) => (i === head ? mapAt(c, rest, fn) : c)) };
}
export function removeAt(tree, path){
	if(!path.length){ return tree; }
	const parent = path.slice(0, -1);
	const idx = path[path.length - 1];
	return mapAt(tree, parent, (g) => ({ ...g, children: g.children.filter((_, i) => i !== idx) }));
}

export function collectUiLeaves(node, out){
	if(!node){ return out; }
	if(node.kind === 'leaf'){ out.push(node); return out; }
	(node.children || []).forEach((c) => collectUiLeaves(c, out));
	return out;
}

// 判读树门名:与择日快照判读行同一张表。
export const GATE_CN2 = ZERI_GATE_CN;

export { pad2 };
export function dateStrOf(d){ return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`; }

// 存下的 ISO 时刻(UTC,toISOString)→ 本机时区「YYYY-MM-DD HH:mm」(方案保存时间 / 最近择时;此前直接截 ISO 串,显示的是 UTC)
export function localStampText(iso){
	const d = iso ? toDateOrNull(iso) : null;   // 日期时刻串走单源解析(不直接 new Date(串))
	if(!d){ return ''; }
	return `${dateStrOf(d)} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

// 条件树里的条件条数(全部叶,含分组里的;此前方案列表只数顶层行)
export function countLeaves(node){
	if(!node){ return 0; }
	if(node.kind === 'group' || Array.isArray(node.children)){ return (node.children || []).reduce((n, c)=>n + countLeaves(c), 0); }
	return 1;
}

// 「择时」前在编辑页就能看出的问题(按钮禁用并写明原因,不必跳到结果页才看到):
// 空的子分组 / 未知条件类型 / 条件取值不合法(与表单红框、各类型自校验同一判据)。顶层没有条件由按钮自己禁用,这里不报
export function treeRunProblem(tree, types, fieldCheck){
	let msg = '';
	const walk = (node, depth)=>{
		if(msg || !node){ return; }
		if(node.kind === 'group' || Array.isArray(node.children)){
			const kids = node.children || [];
			if(depth > 0 && !kids.length){ msg = '存在空的条件分组:选中该组添加条件,或删除该组'; return; }
			kids.forEach((c)=>walk(c, depth + 1));
			return;
		}
		const spec = types ? types[node.type] : null;
		if(!spec){ msg = `未知条件类型:${node.type}`; return; }
		const params = node.params || {};
		const bad = (typeof fieldCheck === 'function' ? fieldCheck(spec, params) : '') || (spec.validate ? spec.validate(params) : '');
		if(bad){ msg = `「${spec.label}」条件:${bad}`; }
	};
	walk(tree, 0);
	return msg;
}

// 时间范围先后(含时刻;日粒度只比日期):结束不晚于起始 → 提示语;否则空串。
// 此前远端两家只比日期,同一天 18:00 → 06:00 放行,后端回英文工程串
export function rangeProblem(cfg, dayGrain){
	const c = cfg || {};
	if(!c.startDate || !c.endDate){ return '请填写起止日期'; }
	// 日期按民用日历换成日序(公元前 / 五位年也认);认不出的交给扫描引擎判
	const a = civilJdnOfDateStr(c.startDate);
	const b = civilJdnOfDateStr(c.endDate);
	if(!Number.isFinite(a) || !Number.isFinite(b)){ return ''; }
	if(b !== a){ return b < a ? '时间范围无效:结束须晚于起始' : ''; }
	if(dayGrain){ return ''; }
	const hm = (t, dflt)=>`${t || dflt}`.slice(0, 5).padStart(5, '0');
	return hm(c.endTime, '23:59') <= hm(c.startTime, '00:00') ? '时间范围无效:结束须晚于起始' : '';
}
