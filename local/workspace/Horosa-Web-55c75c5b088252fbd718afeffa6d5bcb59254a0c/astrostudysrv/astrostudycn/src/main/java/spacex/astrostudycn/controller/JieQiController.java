package spacex.astrostudycn.controller;

import java.util.HashMap;
import java.util.List;
import java.util.Map;

import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseBody;

import boundless.exception.ErrorCodeException;
import boundless.spring.help.interceptor.TransData;
import boundless.utility.ConvertUtility;
import boundless.utility.DateTimeUtility;
import boundless.utility.ObjectUtility;
import spacex.astrostudy.constants.PhaseType;
import spacex.astrostudy.helper.AstroHelper;
import spacex.astrostudy.helper.JdnHelper;
import spacex.astrostudy.model.FourColumns;
import spacex.astrostudy.helper.ParamHashCacheHelper;
import spacex.astrostudy.model.godrule.GodRule;
import spacex.astrostudycn.constants.BaZiGender;
import spacex.astrostudycn.constants.TimeZiAlg;
import spacex.astrostudycn.model.BaZi;
import spacex.astrostudycn.model.OnlyFourColumns;

@Controller
@RequestMapping("/jieqi")
public class JieQiController {
	// v6:二月立春前的年柱改按窗口里的立春本身判定、换算后跨出节气窗时重取窗口 —— 每节四柱有变,旧年缓存(180 天)须失效。
	// v7:经纬度串按「度 + 分 / 60」解析(真太阳时 / 平太阳时偏移随之改正)、日柱不再重复减一天。
	// v8:时刻串秒数进位(不再出 :60)、四柱附带农历随时间算法、交节时刻改为精确黄经、海外农历按北京时间编算的农历表查。
	// v9:农历置闰按日期定冬至所在月(2033 年闰十一月等)。
	// v10:节气卡交节那一刻的年 / 月柱按钟表时刻取(真太阳时只校正日 / 时柱):均时差为负的八个节此前落回上一个月。
	// v11:交节那一刻的年 / 月柱改取交节后 1.5 秒(此前 1 秒:公元前走计算服务换算日期、秒位截断,常落回同一秒 → 半数的节落回上一个月),
	//      「直接时间」档同样校正(此前只在真太阳时 / 平太阳时档校正,直接时间档秒位往下取整的节也落回上一个月)。
	// v12:年柱与本历年立春本身比(上半年都比,不只一、二月)、农历年号从正月起换 —— 公元前 3200 年以前立春漂到二月底以后,三~五月的节此前算成新的一年。
	private static final String JieQiYearCacheRev = "jieqi_year_bazi_v12";

	@ResponseBody
	@RequestMapping("/year")
	public void year(){
		Map<String, Object> params = getYearParams();
		int ad = ConvertUtility.getValueAsInt(params.get("ad"), 1);
		boolean seedOnly = ConvertUtility.getValueAsBool(params.get("seedOnly"), false);

		Map<String, Object> keyparams = new HashMap<String, Object>();
		keyparams.putAll(params);
		keyparams.remove("gpsLat");
		keyparams.remove("gpsLon");
		// 这轮调整了二十四节气首屏的数据生成链路，旧年缓存需要失效以免继续返回旧结构。
		keyparams.put("_wireRev", JieQiYearCacheRev);

		Object obj;
		if(seedOnly) {
			obj = ParamHashCacheHelper.get("/jieqi/year", keyparams, (args)->{
				Map<String, Object> res = AstroHelper.getJieQiYear(args);
				return res;
			});
		}else {
			obj = ParamHashCacheHelper.getAnnual("/jieqi/year", keyparams, (args)->{
				Map<String, Object> res = AstroHelper.getJieQiYear(args);
				setupBazi(res, args);
				Map<String, Map<String, Object>> charts = (Map<String, Map<String, Object>>) res.get("charts");
				if(charts != null) {
					for(Map<String, Object> val : charts.values()) {
						Map<String, Object> chart = (Map<String, Object>) val.get("chart");
						Map<String, Object> chartparams = (Map<String, Object>) val.get("params");
						if(chart == null || chartparams == null) {
							continue;
						}
						String tm = (String) chartparams.get("birth");
						String zone = (String) chartparams.get("zone");
						String lat = (String) chartparams.get("lat");
						String lon = (String) chartparams.get("lon");
						boolean after23NewDay = ConvertUtility.getValueAsInt(args.get("after23NewDay"), 1) == 1;
						boolean lateZiHourUseNextDay = ConvertUtility.getValueAsInt(args.get("lateZiHourUseNextDay"), 1) == 1;
						OnlyFourColumns bz = new OnlyFourColumns(ad, tm, zone, lon, lat, after23NewDay, BaZiGender.Male, TimeZiAlg.RealSun, false, lateZiHourUseNextDay);
						bz.setSouthMonthFlip(true);   // 节气页:南纬节气名按季节对调,月柱同步对冲(页内帮助文档写明)
						Map<String, Object> map = bz.getNongli();
						chart.put("nongli", ObjectUtility.toMap(map));
					}
				}
				return res;
			});
		}

		Map<String, Object> res = (Map<String, Object>)obj;

		Map<String, Object> reqparams = (Map<String, Object>) res.get("params");
		if(reqparams != null) {
			reqparams.put("gpsLat", TransData.get("gpsLat"));
			reqparams.put("gpsLon", TransData.get("gpsLon"));
			reqparams.put("wireRev", JieQiYearCacheRev);
		}

		TransData.set(res);
	}

	private void setupBazi(Map<String, Object> res, Map<String, Object> params) {
		TimeZiAlg timealg = (TimeZiAlg) params.get("timeAlg");
		PhaseType phaseType = (PhaseType) params.get("phaseType");
		boolean zodiacalLon = (boolean) params.get("useZodicalLon");
		String zone = (String) params.get("zone");
		String lat = (String) params.get("lat");
		String lon = (String) params.get("lon");
		String godKeyPos = (String) params.get("godKeyPos");
		List<Map<String, Object>> jieqi24 = (List<Map<String, Object>>) res.get("jieqi24");
		int ad = ConvertUtility.getValueAsInt(params.get("ad"), 1);
		if(jieqi24 == null) {
			return;
		}
		for(Map<String, Object> map : jieqi24) {
			String tmstr = (String) map.get("time");
			BaZi bz = new BaZi(ad, tmstr, zone, lon, lat, timealg, zodiacalLon, godKeyPos, false);
			bz.setSouthMonthFlip(true);   // 节气页:南纬月柱同步对冲(页内帮助文档写明)
			// 二十四节气页这里只需要四柱，不需要额外的神煞/预测链路。
			bz.calculateFourColumn(phaseType);
			FourColumns cols = bz.getFourColums();
			// 节气卡写的就是交节那一瞬:年 / 月柱以太阳到达该节黄经的那一刻为界(定义上那一刻即入新月),按钟表时刻取。
			// 时间算法(真太阳时)的校正只用于日 / 时柱 —— 此前整盘按真太阳时平移,均时差为负的那几节(小寒 / 立春 / 惊蛰 / 清明 / 芒种 /
			// 小暑 / 立秋 / 白露)交节那一刻被挪到交节之前,年 / 月柱落回上一个月。
			// 取交节后 1.5 秒:显示的交节时刻四舍五入到秒,真正交节最多晚它半秒;日期换算对公元前走计算服务、秒位截断,
			// 加 1 秒常换回同一秒(公元前 500 年十二个节有六个落回上一个月),1.5 秒在截断与四舍五入下都稳在节后。
			// 「直接时间」档同样要校正:那一档按显示的时刻排,秒位往下取整的节一样落回上一个月(2026 年惊蛰 21:58:59 → 庚寅)。
			if(cols != null) {
				String after = instantJustAfterJie(tmstr, zone);
				BaZi direct = new BaZi(ad, after, zone, lon, lat, TimeZiAlg.DirectTime, zodiacalLon, godKeyPos, false);
				direct.setSouthMonthFlip(true);
				direct.calculateFourColumn(phaseType);
				FourColumns dc = direct.getFourColums();
				if(dc != null) {
					cols.year = dc.year;
					cols.month = dc.month;
				}
			}
			Map<String, Object> bazi = new HashMap<String, Object>();
			bazi.put("fourColumns", ObjectUtility.toMap(cols));
			map.put("bazi", bazi);
		}
	}

	// 交节刚过的那一刻(钟表时刻串):显示的交节时刻 + 1.5 秒(理由见上)。年 / 月柱按它取。
	static String instantJustAfterJie(String jieTime, String zone) {
		double jdn = DateTimeUtility.getDateNum(jieTime, zone) + 1.5 / 86400.0;
		return JdnHelper.getDateFromJdn(jdn, zone);
	}

	private Map<String, Object> getYearParams(){
		Map<String, Object> params = new HashMap<String, Object>();
		if(!TransData.containsParam("year")) {
			throw new ErrorCodeException(600001, "miss.year");
		}
		if(!TransData.containsParam("zone")) {
			throw new ErrorCodeException(600003, "miss.zone");
		}
		if(!TransData.containsParam("lat")) {
			throw new ErrorCodeException(600004, "miss.lat");
		}
		if(!TransData.containsParam("lon")) {
			throw new ErrorCodeException(600005, "miss.lon");
		}
		params.put("year", TransData.get("year"));
		params.put("time", TransData.get("time"));
		params.put("zone", TransData.get("zone"));
		params.put("lat", TransData.get("lat"));
		params.put("lon", TransData.get("lon"));
		if(TransData.containsParam("after23NewDay")) {
			params.put("after23NewDay", TransData.getValueAsInt("after23NewDay", 1));
		}
		if(TransData.containsParam("lateZiHourUseNextDay")) {
			params.put("lateZiHourUseNextDay", TransData.getValueAsInt("lateZiHourUseNextDay", 1));
		}
		params.put("hsys", TransData.getValueAsInt("hsys", 0));
		params.put("doubingSu28", TransData.getValueAsBool("doubingSu28", false));
		params.put("southchart", TransData.getValueAsBool("southchart", false));
		params.put("seedOnly", TransData.getValueAsBool("seedOnly", false));
		if(TransData.containsParam("zodiacal")) {
			params.put("zodiacal", TransData.get("zodiacal"));
		}else {
			params.put("zodiacal", 0);
		}
		if(TransData.containsParam("siderealAyanamsa")) {
			params.put("siderealAyanamsa", TransData.get("siderealAyanamsa"));
		}
		if(TransData.containsParam("gpsLat")) {
			params.put("gpsLat", TransData.get("gpsLat"));
			params.put("gpsLon", TransData.get("gpsLon"));
		}
		if(TransData.containsParam("jieqis")) {
			params.put("jieqis", TransData.get("jieqis"));
		}
		int timealg = TransData.getValueAsInt("timeAlg", 0);
		params.put("timeAlg", TimeZiAlg.fromCode(timealg).calcBasis());   // 缓存键与模型同口径(春分定卯时 = 直接时间)
		boolean byLon = TransData.getValueAsBool("byLon", false);
		params.put("useZodicalLon", byLon);
		if(TransData.containsParam("godKeyPos")) {
			params.put("godKeyPos", TransData.getValueAsString("godKeyPos"));
		}else {
			params.put("godKeyPos", GodRule.ZhuNian);
		}

		int phaseType = TransData.getValueAsInt("phaseType", 0);
		params.put("phaseType", PhaseType.fromCode(phaseType));

		if(TransData.containsParam("ad")) {
			int ad = TransData.getValueAsInt("ad", 1);
			params.put("ad", ad);
			if(ad != 1) {
				String dt = TransData.getValueAsString("date");
				if(dt.indexOf('-') != 0) {
					params.put("date", "-" + dt);
				}
			}
		}else {
			String dt = TransData.getValueAsString("date");
			if(dt.indexOf('-') == 0) {
				params.put("ad", -1);
			}
		}

		return params;
	}

}
