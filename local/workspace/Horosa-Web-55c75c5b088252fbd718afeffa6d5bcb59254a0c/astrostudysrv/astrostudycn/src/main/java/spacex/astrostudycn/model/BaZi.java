package spacex.astrostudycn.model;

import java.util.HashMap;
import java.util.List;
import java.util.Map;

import boundless.spring.help.PropertyPlaceholder;
import boundless.utility.ConvertUtility;
import boundless.utility.DateTimeUtility;
import boundless.utility.JsonUtility;
import boundless.utility.PositionUtility;
import spacex.astrostudy.constants.PhaseType;
import spacex.astrostudy.constants.StemBranch;
import spacex.astrostudy.helper.AstroHelper;
import spacex.astrostudy.helper.BaZiHelper;
import spacex.astrostudy.helper.GodsHelper;
import spacex.astrostudy.helper.JdnHelper;
import spacex.astrostudy.helper.NongliHelper;
import spacex.astrostudy.helper.TiaoHouHelper;
import spacex.astrostudy.model.FourColumns;
import spacex.astrostudy.model.GanZi;
import spacex.astrostudy.model.NongLi;
import spacex.astrostudy.model.RealSunTimeOffset;
import spacex.astrostudy.model.godrule.GodRule;
import spacex.astrostudycn.constants.BaZiGender;
import spacex.astrostudycn.constants.TimeZiAlg;
import spacex.astrostudycn.helper.BaZiPredictHelper;
import spacex.astrostudycn.helper.GuaHelper;
import spacex.astrostudycn.helper.GuaHelper.HuGua;
import spacex.astrostudycn.helper.SeasonHelper;

public class BaZi {
	private static final String GUOLAO_LIFE_MODE_ASC = "asc";
	private static final String GUOLAO_LIFE_MODE_YUMAO = "yumao";       // 日出安命(实际日出 riseHour)
	private static final String GUOLAO_LIFE_MODE_COTRANS = "cotrans";
	private static final String GUOLAO_LIFE_MODE_GUMAO = "gumao";       // 古法遇卯安命(时加太阳顺数至卯=日出固定卯时6:00)
	private static final String GUOLAO_LIFE_MODE_CUSTOM = "custom";     // 自定命宫(手动子~亥)

	private static double normalizeLon(double lon) {
		double v = lon % 360.0;
		if(v < 0) {
			v += 360.0;
		}
		if(v >= 360.0) {
			v -= 360.0;
		}
		return v;
	}
	public static int SpringMaoTimeAdjust = PropertyPlaceholder.getPropertyAsInt("spring.maotime.adjust", 180) * 1000;
	
	transient private boolean after23NewDay = false;
	// v3 第二开关·晚子时·时柱起干 (与 after23NewDay 完全独立):
	// true (默认) = 时干用次日日干起子时 (晚子时按次日日柱计算)
	// false        = 时干用今日日干起子时 (晚子时按当日柱计算)
	transient private boolean lateZiHourUseNextDay = true;

	transient protected Map<String, Object>[] jieqiInfo;
	transient protected String oldBirth;
	transient protected String birth;
	transient protected double oldBirthJdn;
	transient protected double birthJdn;
	transient protected int[] birthParts;
	transient protected int[] oldBirthParts;
	transient protected boolean birthAfter23;
	transient protected boolean oldBirthAfter23;
	
	transient protected String zone;
	transient protected String lon;
	transient protected String lat;
	transient protected TimeZiAlg timeAlg;
	transient protected String minggongMethod = "shufa"; // 命宫起法:shufa(数法表·默认)/xingming(星命式),只影响命宫/身宫
	transient protected boolean southMonthFlip = false;  // 南半球月令「对冲」(仅南纬生效);缺省不对冲,与八字主盘同口径
	transient protected boolean useZodicalLon;
	transient protected double nextJieJdn;
	transient protected double prevJieJdn;
	transient protected long nextJieSeconds;
	transient protected long prevJieSeconds;
	transient protected String godKeyPos;
	
	transient protected Map<String, Object> sunInfo;
	transient protected Map<String, Object> moonInfo;
	
	protected int timeOffset;
	protected double timeOffsetJDN;
	protected int nongliMonth;
	protected int timezi;
	protected int ad;
	protected boolean adjustJieqi = false;
	
	protected Map<String, Object> nongli;
	protected Map<String, Object> season;	// 旺衰
	
	protected FourColumns fourColumns;
	protected List<String> tiaohou;
	protected Map<String, Object> gong12God = new HashMap<String, Object>();  // 四柱干支对应12串宫神煞
	
	public BaZi(int ad, String birth, String zone, String lon, String lat, TimeZiAlg timeAlg, boolean useZodicalLon, String godKeyPos, boolean after23NewDay) {
		this(ad, birth, zone, lon, lat, timeAlg, useZodicalLon, godKeyPos, after23NewDay, false);
	}

	public BaZi(int ad, String birth, String zone, String lon, String lat, TimeZiAlg timeAlg, boolean useZodicalLon, String godKeyPos, boolean after23NewDay, boolean adjustJieqi) {
		this(ad, birth, zone, lon, lat, timeAlg, useZodicalLon, godKeyPos, after23NewDay, adjustJieqi, true);
	}

	public BaZi(int ad, String birth, String zone, String lon, String lat, TimeZiAlg timeAlg, boolean useZodicalLon, String godKeyPos, boolean after23NewDay, boolean adjustJieqi, boolean lateZiHourUseNextDay) {
		this.timeAlg = timeAlg == null ? null : timeAlg.calcBasis();
		this.useZodicalLon = useZodicalLon;
		this.birth = birth.replace('/', '-');
		this.zone = zone;
		this.lon = lon;
		this.lat = lat;
		this.oldBirth = this.birth;
		this.fourColumns = new FourColumns();
		this.godKeyPos = godKeyPos;
		this.after23NewDay = after23NewDay;
		this.lateZiHourUseNextDay = lateZiHourUseNextDay;
		this.adjustJieqi = adjustJieqi;
		this.ad = ad;
		if(birth.startsWith("-")) {
			this.ad = -1;
		}


		NongLi nl = NongliHelper.getNongLi(this.ad, this.birth, zone, lon, after23NewDay, false, lateZiHourUseNextDay);
		this.nongli = nl.toMap();

		this.setup();
	}
	
	/**
	 * 农历日期 / 节后天数 / 人元司令 / 农历日时干支随所选时间算法取基准时刻(与四柱同一口径):
	 * 真太阳时沿用构造时那份(逐字节不变);直接时间取钟表时刻;平太阳时取「钟表时刻 + 经度时差」。
	 * 各页标为「真太阳时」的那一行读 nongli.birth / solarTime,故 birth 仍写真太阳时,避免标签与数值错配。
	 */
	private void alignNongliWithTimeAlg(String realSunBirth) {
		if(this.timeAlg != TimeZiAlg.DirectTime && this.timeAlg != TimeZiAlg.LocalMao) {
			return;
		}
		Object trueSolarBirth = this.nongli.get("birth");
		NongLi nl = NongliHelper.getNongLi(this.ad, this.birth, this.zone, this.lon, this.after23NewDay, true, this.lateZiHourUseNextDay);
		if(!this.birth.equals(this.oldBirth)) {
			// 平太阳时:农历日期、日柱时柱按换算后的时刻;节气年、月柱、所在节气与节后天数按钟表时刻(交节是天文瞬间)
			NongLi clock = NongliHelper.getNongLi(this.ad, this.oldBirth, this.zone, this.lon, this.after23NewDay, true, this.lateZiHourUseNextDay);
			NongliHelper.copyJieqiFields(nl, clock);
		}
		Map<String, Object> map = nl.toMap();
		map.put("birth", trueSolarBirth);
		map.put("clockTime", this.oldBirth);
		map.put("solarTime", realSunBirth);
		this.nongli = map;
	}

	// 按纬度调整节气的天数(北半球 (纬度 - 35) × 2,南半球 (纬度 + 35) × 2;回归线以内、极圈以外不调)
	private double jieqiShiftDays() {
		if(!this.adjustJieqi) {
			return 0;
		}
		double latdeg = PositionUtility.convertLatStrToDegree(this.lat);
		if((latdeg < 23.5 && latdeg > -23.5) || (latdeg > 66.5 || latdeg < -66.5)) {
			return 0;
		}
		return latdeg < 0 ? (latdeg + 35) * 2 : (latdeg - 35) * 2;
	}

	private void adjustJieqiInfo(List<Map<String, Object>> jieqilist) {
		double delta = this.jieqiShiftDays();
		if(delta == 0) {
			return;
		}
		for(Map<String, Object> jieqi : jieqilist) {
			double jdn = ConvertUtility.getValueAsDouble(jieqi.get("jdn")) + delta;
			String time = JdnHelper.getDateFromJdn(jdn, this.zone);
			if(time.startsWith("-")) {
				jieqi.put("ad", -1);
			}
			jieqi.put("time", time);
			jieqi.put("jdn", jdn);
		}
	}
	
	private void setup() {
		// 值 3(枚举旧名 LocalMao)统一为「平太阳时」(仅经度时差),与前端本地引擎 baziLunarLocal timeAlg=3
		// 及三处视图标签同口径;不再走 Python 地方卯时(computeLocal 以当日卯正对齐 05:00)路径 → useLocalMao 恒 0。
		int useLocalMao = 0;
		int byLon = this.useZodicalLon ? 1 : 0;
		Map<String, Object> jieqiinfo = BaZiHelper.getJieQiInfo(this.ad, this.birth, this.zone, this.lon, this.lat, useLocalMao, byLon);
		List<Map<String, Object>> jieqi = (List<Map<String, Object>>) jieqiinfo.get("jieqi");
		double shift = this.jieqiShiftDays();
		if(shift != 0) {
			// 节气整体挪 shift 天(最多 ±63 天):按生辰取的窗口(前后各约四节、六十天)挪过去后,生辰一侧会不够两节、定位报错,
			// 远古 / 高纬时窗口里还找不到挪过的立春。改按「生辰 - shift」取窗口,挪回来正好包住生辰;太阳、月亮与时差仍按生辰取。
			String windowBirth = JdnHelper.getDateFromJdn(DateTimeUtility.getDateNum(this.birth, this.zone) - shift, this.zone);
			Map<String, Object> shifted = BaZiHelper.getJieQiInfo(windowBirth.startsWith("-") ? -1 : 1, windowBirth, this.zone, this.lon, this.lat, useLocalMao, byLon);
			List<Map<String, Object>> list = new java.util.ArrayList<Map<String, Object>>();
			for(Map<String, Object> m : (List<Map<String, Object>>) shifted.get("jieqi")) {
				list.add(new HashMap<String, Object>(m));   // 复制一份再挪:窗口结果有缓存,不能改原件
			}
			jieqi = list;
		}
		this.adjustJieqiInfo(jieqi);

		this.sunInfo = (Map<String, Object>) jieqiinfo.get("Sun");
		this.moonInfo = (Map<String, Object>) jieqiinfo.get("Moon");
		this.jieqiInfo = new Map[jieqi.size()];
		int i = 0;
		for(Map<String, Object> map : jieqi) {
			this.jieqiInfo[i++] = map;
		}
		this.timeOffsetJDN = (double) jieqiinfo.get("timeOffsetJDN");
		this.timeOffset = (int) jieqiinfo.get("timeOffset");
		
		this.oldBirthJdn = DateTimeUtility.getDateNum(this.oldBirth, this.zone);
		this.oldBirthParts = DateTimeUtility.getDateTimeParts(this.oldBirth);
		this.oldBirthAfter23 = DateTimeUtility.isAfter23Hour(this.oldBirth);

		// Always expose both the clock/direct input time and the true solar time,
		// regardless of the selected timeAlg, so the UI can show both without
		// changing the calculation basis (which still follows timeAlg below).
		// 真太阳时偏移改为完整日时 NOAA 均时差(与本地引擎同式),不再按月-日查表。
		int realSunOffsetSeconds = RealSunTimeOffset.getOffsetByDate(this.oldBirth, this.zone, this.lon);
		String realSunBirth = JdnHelper.getDateFromJdn(
			this.oldBirthJdn + realSunOffsetSeconds / 3600.0 / 24.0,
			this.zone
		);
		this.nongli.put("clockTime", this.oldBirth);
		this.nongli.put("solarTime", realSunBirth);

		if(this.timeAlg == TimeZiAlg.RealSun) {
			this.timeOffset = realSunOffsetSeconds;
			this.timeOffsetJDN = this.timeOffset / 3600.0 / 24.0;
		}else if(this.timeAlg == TimeZiAlg.LocalMao) {
			// 平太阳时:仅经度时差(去均时差),与本地引擎 timeAlg=3 同口径。
			this.timeOffset = RealSunTimeOffset.getMeanSolarOffset(this.zone, this.lon);
			this.timeOffsetJDN = this.timeOffset / 3600.0 / 24.0;
		}else if(this.timeAlg == TimeZiAlg.DirectTime) {
			// 直接时间:采用所填钟表时刻,不做任何时刻换算 —— 月柱、年柱与交节距离也按钟表时刻取,与帮助文档、本地引擎同口径。
			// 不沿用计算服务按卯时给的偏移:那会把出生时刻前移,交节后一段时间内月柱落回上月,或节气窗不够而报错。
			this.timeOffset = 0;
			this.timeOffsetJDN = 0;
		}

		this.birthJdn = DateTimeUtility.getDateNum(this.birth, this.zone) + this.timeOffsetJDN;
		this.birth = JdnHelper.getDateFromJdn(this.birthJdn, this.zone);
		this.birthParts = DateTimeUtility.getDateTimeParts(this.birth);
		this.birthAfter23 = DateTimeUtility.isAfter23Hour(this.birth);
		this.alignNongliWithTimeAlg(realSunBirth);

		// 交节是天文瞬间(太阳视黄经到 15° 整数倍那一刻),与出生地无关:月令(定节)与交节距离(起运)一律拿出生的绝对时刻
		// (钟表时刻 oldBirthJdn)去比;真太阳时 / 平太阳时只改日柱、时柱。此前拿换算后的视时去比,远离时区中央经线的地方
		// 交节前后月柱、年柱、起运都会跟着错。节气窗按钟表时刻取,定位不会落出窗外。
		int jieidx = this.locateBirthJie();
		Map<String, Object> birthmonth = this.jieqiInfo[jieidx];
		int ord = (int) birthmonth.get("ord");
		double jiejdn = (double)birthmonth.get("jdn");
		this.nongliMonth = ord / 2 + 1;
		int prevjieidx = jieidx - 2;
		int nextjieidx = jieidx + 2;
		
		int tm = this.birthParts[3];
		int oldtm = this.oldBirthParts[3];
		int ziidx = BaZiHelper.getTimeZiIndex(tm);
		int oldziidx = BaZiHelper.getTimeZiIndex(oldtm);
		this.timezi = this.timeAlg != TimeZiAlg.DirectTime ? ziidx : oldziidx;
		if(this.oldBirthJdn < jiejdn) {
			Map<String, Object> prevjie = this.jieqiInfo[prevjieidx];
			double prevjiejdn = (double)prevjie.get("jdn");
			this.prevJieJdn = this.oldBirthJdn - prevjiejdn;
			this.nextJieJdn = jiejdn - this.oldBirthJdn;
		}else {
			Map<String, Object> nextjie = this.jieqiInfo[nextjieidx];
			double nextjiejdn = (double)nextjie.get("jdn");
			this.nextJieJdn = nextjiejdn - this.oldBirthJdn;
			this.prevJieJdn = this.oldBirthJdn - jiejdn;
		}
		this.nextJieSeconds = DateTimeUtility.getTotalSecondsFromJdnTime(this.nextJieJdn);
		this.prevJieSeconds = DateTimeUtility.getTotalSecondsFromJdnTime(this.prevJieJdn);
		
		
		// 年柱 / 日柱都不在这里另作进退:年柱按出生的钟表时刻(绝对时刻)与立春比较,日柱按换算后的出生时刻取(含 23 点换日),
		// 此前换算跨立春再进一年、换算跨日再减一天 = 各多算一次。
	}
	
	/**
	 * 在节气窗里定位出生时刻所在月的「节」,返回其下标;前后各两格(上一节 / 下一节)须在窗内,否则抛 IllegalStateException。
	 */
	private int locateBirthJie() {
		if(this.jieqiInfo.length < 5) {
			throw new IllegalStateException("jieqi window too short: " + this.jieqiInfo.length + " for " + this.birth);
		}
		Map<String, Object> birthmonth = this.jieqiInfo[2];
		int jieidx = 0;
		for(int idx=0; idx<this.jieqiInfo.length; idx++) {
			Map<String, Object> map = this.jieqiInfo[idx];
			double jdn = (double) map.get("jdn");
			if(jdn <= this.oldBirthJdn) {
				birthmonth = map;
				jieidx = idx;
			}else {
				break;
			}
		}
		boolean isjie = (boolean) birthmonth.get("jie");
		if(!isjie) {
			jieidx -= 1;
			if(jieidx < 0) {
				// 节气窗未包住生辰(上游窗口错位):明确报错进 err 链,绝不负索引裸崩/静默错算
				throw new IllegalStateException("jieqi window misaligned before birth: " + this.birth);
			}
		}
		if(jieidx - 2 < 0 || jieidx + 2 > this.jieqiInfo.length - 1) {
			throw new IllegalStateException(String.format(
				"jieqi window too narrow around birth: %s (idx=%d, window=%d, birthJdn=%.5f, j0=%.5f, j1=%.5f, j2=%.5f)",
				this.birth, jieidx, this.jieqiInfo.length, this.birthJdn,
				(double)(Double)this.jieqiInfo[0].get("jdn"),
				(double)(Double)this.jieqiInfo[1].get("jdn"),
				(double)(Double)this.jieqiInfo[2].get("jdn")));
		}
		return jieidx;
	}

	public void setMinggongMethod(String m) {
		if (m != null && !m.isEmpty()) {
			this.minggongMethod = m;
		}
	}
	
	public void setSouthMonthFlip(boolean flip) {
		this.southMonthFlip = flip;
	}

	// 年份是「显示年」(公元前 1 年 = -1,没有公元 0 年)。直接相减 / 相加在跨纪元时多出一个不存在的 0 年:
	// 公元前出生、起运落在公元后的盘,起运岁数多算一岁,小运年份出现「0 年」且其后公元年份整体错一年。
	protected static int historicalYearDiff(int from, int to) {
		return (to < 0 ? to + 1 : to) - (from < 0 ? from + 1 : from);
	}

	protected static int addHistoricalYears(int year, int n) {
		int astro = (year < 0 ? year + 1 : year) + n;
		return astro <= 0 ? astro - 1 : astro;
	}

	public void calculate(PhaseType phaseType) {
		this.calculateFourColumn(phaseType);
		this.setupGua();
		
		GodsHelper.findGods(this.fourColumns, this.godKeyPos);
		
		BaZiPredictHelper.save(this, BaZiGender.Male);
		BaZiPredictHelper.save(this, BaZiGender.Female);
	}
	
	
	public void calculateFourColumn(PhaseType phaseType) {
		this.fourColumns.year = BaZiHelper.getYearColumn(this.ad, this.oldBirth, this.zone, this.jieqiInfo, phaseType);   // 年柱按绝对时刻与立春比
		GanZi monthcol = BaZiHelper.getMonthColumn(this.fourColumns.year, this.nongliMonth, phaseType);
		if(this.southMonthFlip && lat.toLowerCase().contains("s")) {
			this.fourColumns.month = BaZiHelper.getSouthEarthMonthColumn(this.fourColumns.year, monthcol, phaseType);
		}else {
			this.fourColumns.month = monthcol;
		}
		if(this.timeAlg != TimeZiAlg.DirectTime) {
			boolean afterHour23 = false;
			if(this.timezi == 0 && this.birthAfter23) {
				afterHour23 = true;
			}
			this.fourColumns.day = BaZiHelper.getDayColumn(this.ad, this.birth, this.zone, afterHour23, phaseType, this.after23NewDay);
			this.fourColumns.time = BaZiHelper.getTimeColumn(this.fourColumns.day, this.timezi, this.birth, phaseType, this.after23NewDay, this.lateZiHourUseNextDay);
		}else {
			boolean afterHour23 = false;
			if(this.timezi == 0 && this.oldBirthAfter23) {
				afterHour23 = true;
			}
			this.fourColumns.day = BaZiHelper.getDayColumn(this.ad, this.oldBirth, this.zone, afterHour23, phaseType, this.after23NewDay);
			this.fourColumns.time = BaZiHelper.getTimeColumn(this.fourColumns.day, this.oldBirth, phaseType, this.after23NewDay, this.lateZiHourUseNextDay);
		}
		
		this.fourColumns.fillRelative();
		this.fourColumns.minggongMethod = this.minggongMethod;
		this.fourColumns.setupThreeSpec(phaseType, this.sunInfo, this.moonInfo);
		this.fourColumns.setupGanZiTransform();
		this.gong12God = this.fourColumns.setupGong12();
		
		this.season = SeasonHelper.getState(this.fourColumns.month.branch.cell);		
		
		this.tiaohou = TiaoHouHelper.getTiaoHou(this.fourColumns.month.branch.cell, this.fourColumns.day.stem.cell);
	}
	
	
	public FourColumns getFourColums() {
		return fourColumns;
	}
	
	public String getBirth() {
		return this.birth;
	}

	public Map<String, Object> getNongli(){
		return this.nongli;
	}

	public void genLifeMasterDeg(Map<String, Object> chart, String guolaoLifeMode, String sunRiseTime) {
		genLifeMasterDeg(chart, guolaoLifeMode, sunRiseTime, false);
	}

	public void genLifeMasterDeg(Map<String, Object> chart, String guolaoLifeMode, String sunRiseTime, boolean zhengSidereal) {
		if(GUOLAO_LIFE_MODE_YUMAO.equals(guolaoLifeMode)) {
			if(this.genYuMaoLifeMasterDeg(chart, sunRiseTime, zhengSidereal)) {
				return;
			}
		}
		// G/R2 古法遇卯安命:时加太阳顺数至卯 = 日出固定卯时(6:00)的日出安命(复用 yumao,riseHour=6)。
		if(GUOLAO_LIFE_MODE_GUMAO.equals(guolaoLifeMode)) {
			if(this.genYuMaoLifeMasterDeg(chart, "06:00", zhengSidereal)) {
				return;
			}
		}
		// R2 自定命宫:命度法值=地支(子~亥)即手动命宫,命度落该宫太阳同度;其余十二宫/三主/格局随之。
		if(guolaoLifeMode != null && "子丑寅卯辰巳午未申酉戌亥".contains(guolaoLifeMode) && guolaoLifeMode.length() == 1) {
			if(this.genCustomLifeMasterDeg(chart, guolaoLifeMode)) {
				return;
			}
		}
		if(GUOLAO_LIFE_MODE_ASC.equals(guolaoLifeMode)) {
			if(this.genAscLifeMasterDeg(chart)) {
				return;
			}
		}
		if(GUOLAO_LIFE_MODE_COTRANS.equals(guolaoLifeMode)) {
			this.genLifeMasterDeg(chart);
			return;
		}
		this.genLifeMasterDeg(chart);
	}

	// 黄道系命度的 ra 真投影:黄→赤 cotrans(lat=0,type=-1)。
	// 仅供赤仪显示口径读取;安命定义(lon)零改。转换失败回退 lon(=旧占位行为,平滑降级)。
	private double eclipticLonToRa(double lon) {
		return cotransDeg(lon, -1);
	}

	// 赤经命度的黄经反投影:赤→黄 cotrans(lat=0,type=1)。失败回退原值。
	private double raToEclipticLon(double ra) {
		return cotransDeg(ra, 1);
	}

	private double cotransDeg(double deg, int type) {
		try {
			Map<String, Object> param = new HashMap<String, Object>();
			param.put("lon", deg);
			param.put("lat", 0d);
			param.put("type", type);
			Map<String, Object> comap = AstroHelper.getCotrans(param);
			Object val = comap == null ? null : comap.get("lon");
			if(val instanceof Number) {
				return normalizeLon(((Number) val).doubleValue());
			}
		} catch(Exception e) {
		}
		return deg;
	}

	// 黄仪/赤仪显示口径(chart.displayCoord,python 按宿度制宣告;缺省=赤仪旧行为)。
	private boolean isEclipticDisplay(Map<String, Object> chart) {
		return chart != null && "ecliptic".equals(chart.get("displayCoord"));
	}

	// 安命基准度:黄仪=太阳黄经,赤仪=太阳赤经(自定宫/遇卯的宫序判定与宫内落度都随仪制,
	// 用户钦定「不能黄道制下自定命宫却按赤道基准算,反之亦然」)。
	private double sunBaseDeg(Map<String, Object> sun, boolean ecliptic) {
		Object val = ecliptic ? sun.get("lon") : sun.get("ra");
		if(!(val instanceof Number)) {
			val = sun.get("lon");
		}
		return val instanceof Number ? ((Number) val).doubleValue() : 0d;
	}

	// R2 自定命宫:lifeSignIdx = 选定地支的黄道宫序;命度 lon = 该宫起 + 太阳宫内度(同 yumao 命度落法)。
	private boolean genCustomLifeMasterDeg(Map<String, Object> chart, String customZhi) {
		if(customZhi == null || customZhi.trim().isEmpty()) {
			return false;
		}
		// 地支(子~亥)→ 黄道宫序:SignZi(地支→西名) + SignDeg(西名→度)/30。SignList 存的是西名,不可直接 indexOf 地支。
		String signName = StemBranch.SignZi.get(customZhi.trim());
		Integer degBase = signName == null ? null : StemBranch.SignDeg.get(signName);
		if(degBase == null) {
			return false;
		}
		int lifeSignIdx = degBase / 30;
		List<Map<String, Object>> objects = (List<Map<String, Object>>) chart.get("objects");
		Map<String, Object> sun = null;
		for(Map<String, Object> map : objects) {
			if("Sun".equals(map.get("id"))) { sun = map; break; }
		}
		if(sun == null) {
			return false;
		}
		boolean ecliptic = isEclipticDisplay(chart);
		double sunBase = sunBaseDeg(sun, ecliptic);
		double pos = normalizeLon(lifeSignIdx * 30 + (sunBase % 30));
		double lon = ecliptic ? pos : raToEclipticLon(pos);
		double ra = ecliptic ? eclipticLonToRa(pos) : pos;
		Map<String, Object> master = new HashMap<String, Object>();
		master.putAll(sun);
		master.put("lon", lon);
		master.put("ra", ra);
		master.put("sign", StemBranch.SignList.get(lifeSignIdx));
		master.put("signlon", lon % 30);
		master.put("id", "LifeMasterDeg74");
		master.put("type", "GenericCN");
		master.put("house", findHouseForLon(chart, lon));
		// 宿判定按置宿度(与宿度制同口径):黄仪制传 lon,赤仪制传 ra(=pos)。
		fillLifeMasterSu(chart, master, ecliptic ? lon : ra);
		insertLifeMaster(objects, master, lon);
		return true;
	}

	public void genLifeMasterDeg(Map<String, Object> chart) {
		List<Map<String, Object>> objects = (List<Map<String, Object>>) chart.get("objects");
		Map<String, Object> sun = null;
		for(Map<String, Object> map : objects) {
			String id = (String) map.get("id");
			if(id.equals("Sun")) {
				sun = map;
				break;
			}
		}
		if(sun == null) {
			return;
		}
		
		double sunra = (double) sun.get("ra");
		double sundecl = (double) sun.get("decl");
		
		String timezi = this.fourColumns.time.branch.cell;
		String timesig = StemBranch.SignZi.get(timezi);
		int tmsigidx = StemBranch.SignDeg.get(timesig) / 30;
		int sunidx = ConvertUtility.getValueAsInt(sunra / 30);
		int idx = (sunidx - tmsigidx - 5 + 24) % 12;
		String zi = StemBranch.SignList.get(idx);
		int deg = StemBranch.SignDeg.get(zi);
		double ra = deg + (sunra % 30);
		
		Map<String, Object> param = new HashMap<String, Object>();
		param.put("lon", ra);
		param.put("lat", sundecl);
		param.put("type", 1);
		Map<String, Object> comap = AstroHelper.getCotrans(param);
		
		double lon = (double) comap.get("lon");
		double lat = (double) comap.get("lat");
		lon = normalizeLon(lon);
		int eclipsignIdx = ConvertUtility.getValueAsInt(lon / 30);
		if(eclipsignIdx < 0 || eclipsignIdx >= StemBranch.SignList.size()) {
			eclipsignIdx = ((eclipsignIdx % 12) + 12) % 12;
		}
		
		String sunhouse = (String) sun.get("house");
		double sunlon = (double) sun.get("lon");
		int sunhidx = ConvertUtility.getValueAsInt(sunhouse.substring(4, 5)) - 1;
		int hdelta = ConvertUtility.getValueAsInt((lon - sunlon)/30);
		int hidx = (sunhidx + hdelta + 12) % 12 + 1;
		
		
		Map<String, Object> master = new HashMap<String, Object>();
		master.putAll(sun);
		master.put("lon", lon);
		master.put("lat", lat);
		master.put("ra", ra);
		master.put("sign", StemBranch.SignList.get(eclipsignIdx));
		master.put("signlon", lon % 30);
		master.put("id", "LifeMasterDeg74");
		master.put("type", "GenericCN");
		master.put("house", "House" + hidx);
		
		List<Map<String, Object>> su28 = (List<Map<String, Object>>) chart.get("fixedStarSu28");
		Map<String, Object> star = null;
		for(Map<String, Object> su : su28) {
			double sura = (double) su.get("ra");
			if(sura <= ra) {
				star = su;
			}else {
				break;
			}
		}
		if(star == null) {
			star = su28.get(27);
		}
		master.put("su28", star.get("name"));
		
		int su27idx = ConvertUtility.getValueAsInt((lon / 13.3333333));
		if(su27idx < 0) {
			su27idx = 0;
		}else if(su27idx >= StemBranch.Su27.size()) {
			su27idx = StemBranch.Su27.size() - 1;
		}
		master.put("su", StemBranch.Su27.get(su27idx));
		
		int pos = 0;
		for(Map<String, Object> obj : objects) {
			double objlon = (double) obj.get("lon");
			if(objlon > lon) {
				break;
			}
			pos++;
		}
		objects.add(pos, master);
	}

	private boolean genAscLifeMasterDeg(Map<String, Object> chart) {
		List<Map<String, Object>> objects = (List<Map<String, Object>>) chart.get("objects");
		Map<String, Object> asc = null;
		for(Map<String, Object> map : objects) {
			String id = (String) map.get("id");
			if(id.equals("Asc")) {
				asc = map;
				break;
			}
		}
		if(asc == null) {
			return false;
		}

		double lon = normalizeLon(ConvertUtility.getValueAsDouble(asc.get("lon")));
		Map<String, Object> master = new HashMap<String, Object>();
		master.putAll(asc);
		master.put("lon", lon);
		master.put("signlon", lon % 30);
		master.put("id", "LifeMasterDeg74");
		master.put("type", "GenericCN");
		master.put("house", asc.get("house") == null ? findHouseForLon(chart, lon) : asc.get("house"));
		fillLifeMasterSu(chart, master, lon, ConvertUtility.getValueAsDouble(master.get("ra"), lon));
		insertLifeMaster(objects, master, lon);
		return true;
	}

	private boolean genYuMaoLifeMasterDeg(Map<String, Object> chart, String sunRiseTime, boolean useRawBirthTime) {
		List<Map<String, Object>> objects = (List<Map<String, Object>>) chart.get("objects");
		Map<String, Object> sun = null;
		for(Map<String, Object> map : objects) {
			String id = (String) map.get("id");
			if(id.equals("Sun")) {
				sun = map;
				break;
			}
		}
		if(sun == null || sunRiseTime == null || sunRiseTime.trim().equals("")) {
			return false;
		}

		double riseHour = parseHourValue(sunRiseTime);
		if(riseHour < 0) {
			return false;
		}

		boolean ecliptic = isEclipticDisplay(chart);
		double sunBase = sunBaseDeg(sun, ecliptic);
		int[] timeParts = useRawBirthTime ? this.oldBirthParts : this.birthParts;
		double birthHour = timeParts[3] + timeParts[4] / 60.0 + timeParts[5] / 3600.0;
		double signProbe = normalizeLon(sunBase - (riseHour - birthHour) * 15.0);
		int lifeSignIdx = ConvertUtility.getValueAsInt(signProbe / 30);
		if(lifeSignIdx < 0 || lifeSignIdx >= StemBranch.SignList.size()) {
			lifeSignIdx = ((lifeSignIdx % 12) + 12) % 12;
		}
		double pos = normalizeLon(lifeSignIdx * 30 + (sunBase % 30));
		double lon = ecliptic ? pos : raToEclipticLon(pos);
		double ra = ecliptic ? eclipticLonToRa(pos) : pos;

		Map<String, Object> master = new HashMap<String, Object>();
		master.putAll(sun);
		master.put("lon", lon);
		master.put("ra", ra);
		master.put("sign", StemBranch.SignList.get(lifeSignIdx));
		master.put("signlon", lon % 30);
		master.put("id", "LifeMasterDeg74");
		master.put("type", "GenericCN");
		master.put("house", findHouseForLon(chart, lon));
		// 宿判定按置宿度(与宿度制同口径):黄仪制传 lon,赤仪制传 ra(=pos)。
		fillLifeMasterSu(chart, master, ecliptic ? lon : ra);
		insertLifeMaster(objects, master, lon);
		return true;
	}

	private double parseHourValue(String time) {
		if(time == null) {
			return -1;
		}
		String val = time.trim();
		if(val.length() < 2) {
			return -1;
		}
		String[] parts = val.split(":");
		double hour = ConvertUtility.getValueAsDouble(parts[0], -1);
		if(hour < 0) {
			return -1;
		}
		double minute = parts.length > 1 ? ConvertUtility.getValueAsDouble(parts[1], 0) : 0;
		double second = parts.length > 2 ? ConvertUtility.getValueAsDouble(parts[2], 0) : 0;
		return hour + minute / 60.0 + second / 3600.0;
	}

	private String findHouseForLon(Map<String, Object> chart, double lon) {
		List<Map<String, Object>> houses = (List<Map<String, Object>>) chart.get("houses");
		if(houses == null || houses.isEmpty()) {
			return "House1";
		}
		int hidx = 1;
		for(Map<String, Object> house : houses) {
			double houseLon = normalizeLon(ConvertUtility.getValueAsDouble(house.get("lon")));
			double nextLon = normalizeLon(houseLon + ConvertUtility.getValueAsDouble(house.get("size"), 30));
			boolean inHouse = houseLon <= nextLon ? lon >= houseLon && lon < nextLon : lon >= houseLon || lon < nextLon;
			if(inHouse) {
				return (String) house.get("id");
			}
			hidx++;
		}
		return "House1";
	}

	private void fillLifeMasterSu(Map<String, Object> chart, Map<String, Object> master, double lon) {
		fillLifeMasterSu(chart, master, lon, lon);
	}

	private void fillLifeMasterSu(Map<String, Object> chart, Map<String, Object> master, double lon, double suDegree) {
		List<Map<String, Object>> su28 = (List<Map<String, Object>>) chart.get("fixedStarSu28");
		if(su28 != null && !su28.isEmpty()) {
			Map<String, Object> star = null;
			for(Map<String, Object> su : su28) {
				double sura = ConvertUtility.getValueAsDouble(su.get("ra"));
				if(sura <= suDegree) {
					star = su;
				}else {
					break;
				}
			}
			if(star == null) {
				star = su28.get(su28.size() - 1);
			}
			master.put("su28", star.get("name"));
		}

		int su27idx = ConvertUtility.getValueAsInt((lon / 13.3333333));
		if(su27idx < 0) {
			su27idx = 0;
		}else if(su27idx >= StemBranch.Su27.size()) {
			su27idx = StemBranch.Su27.size() - 1;
		}
		master.put("su", StemBranch.Su27.get(su27idx));
	}

	private void insertLifeMaster(List<Map<String, Object>> objects, Map<String, Object> master, double lon) {
		int pos = 0;
		for(Map<String, Object> obj : objects) {
			double objlon = ConvertUtility.getValueAsDouble(obj.get("lon"));
			if(objlon > lon) {
				break;
			}
			pos++;
		}
		objects.add(pos, master);
	}
	
	private void setupGua() {
		FourColumns fourCols = this.fourColumns;
	
		for(int i=0; i<fourCols.fourZhu.length; i++) {
			GanZi gz = fourCols.fourZhu[i];
			// 天干按纳甲(《欽定協紀辨方書》卷一〈納甲〉)、地支按二十四方位(《御定星歷考原》卷一〈二十四方位〉)配卦:gua.json「干支」,与本地引擎同一张表
			String gan = gz.stem.cell;
			String zi = gz.branch.cell;
			Map<String, Object> gangua = GuaHelper.getMeiyiGanZiGua(gan);
			Map<String, Object> zigua = GuaHelper.getMeiyiGanZiGua(zi);
			gz.setupGanGua(gangua);
			gz.setupZhiGua(zigua);
			
			String upname = (String) gangua.get("name");
			String downname = (String) zigua.get("name");
			gz.gua64 = GuaHelper.getGua(upname + downname);
			gz.tongGua = GuaHelper.getTongGua(gz.gua64);
			
			HuGua hugua = GuaHelper.getHuGua(upname, downname);
			gz.huGuaUp = hugua.up;
			gz.huGuaDown = hugua.down;
			gz.huGua = hugua.gua64;
			
		}
	}

	public static void main(String[] args) {
		String dtstr = "1976-07-06 21:11:00";
//		dtstr = "1-06-10 11:20:38";
//		dtstr = "1-01-01 11:20:38";
//		dtstr = "1500-02-28 11:20:38";
//		dtstr = "1-06-10 11:20:38";
//		dtstr = "1995-09-30 01:10:00";
//		dtstr = "2019-10-09 16:00";
//		dtstr = "2021-02-03 23:58:55";
//		dtstr = "2021-02-07 17:03:29";
//		dtstr = "-433-02-11 08:00:00";
		dtstr = "-5049-07-20 08:00:00";
		
		String zone = "+08:00";
		String lon = "118e32";
		String lat = "36n37";
		
		lon = "108e27";
		lat = "34s03";

		lon = "119e18";
		lat = "26n05";
	
		int ad = 1;
		if(dtstr.startsWith("-")) {
			ad = -1;
		}
		
		BaZi bz = new BaZi(ad, dtstr, zone, lon, lat, TimeZiAlg.RealSun, false, GodRule.ZhuRi, false, true);
		bz.calculate(PhaseType.HuoTu);
		
		
		String json = JsonUtility.encodePretty(bz);
		System.out.println(json);
	}
	
}
