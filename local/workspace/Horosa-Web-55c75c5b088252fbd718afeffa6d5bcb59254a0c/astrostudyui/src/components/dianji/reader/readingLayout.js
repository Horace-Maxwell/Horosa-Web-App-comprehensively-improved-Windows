// 一本书的阅读层是怎么来的(按书的版式):右栏「本书」写长的一句,底边状态栏写短的「句读:…」(悬停看长的)。一处写、两处用。
// columns = 按原书行款还原、句读机器初步插入;segments / flow = 来源自带标点;scan = 只有影印本。
const LAYOUTS = {
	columns: { short: '句读:机器初步', long: '按原书行款还原了篇名、段落与双行小注(小字夹注),页边标原书页码;句读由机器初步插入,只加标点、不改字。' },
	segments: { short: '句读:来源自带', long: '来源自带标点,按来源的分段排。' },
	flow: { short: '句读:来源自带', long: '来源自带标点,按来源的段落排;歌诀、四柱等按行排。' },
	scan: { short: '影印本', long: '只有影印本:翻看原书页,正文尚未录入。' },
};
const OTHER = { short: '句读:整理本', long: '在底本上加了句读与分段。' };
const MINE = { short: '自己加的书', long: '这本书是你自己加的,只存在这台电脑上。' };

export function readingLayoutOf(book, mine){
	if(mine){ return MINE; }
	if(!book){ return null; }
	return LAYOUTS[book.layout] || OTHER;
}
