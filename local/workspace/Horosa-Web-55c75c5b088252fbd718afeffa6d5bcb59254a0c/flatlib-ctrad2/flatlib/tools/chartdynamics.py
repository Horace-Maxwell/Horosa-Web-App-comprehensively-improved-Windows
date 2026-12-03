"""
    This file is part of flatlib - (C) FlatAngle
    Author: João Ventura (flatangleweb@gmail.com)
    
    
    This module implements the ChartDynamics class for
    handling some of the dynamics of an astrology Chart.
  
"""

from flatlib import const
from flatlib import aspects
from flatlib.dignities import essential
from . import arabicparts



LIST_POINTS_PARS = const.LIST_ALL_POINTS.copy()
LIST_POINTS_PARS.extend(arabicparts.LIST_PARS)

# ----------------------- #
#   ChartDynamics Class   #
# ----------------------- #

class ChartDynamics:
    
    def __init__(self, chart):
        self.chart = chart
        self.simpleAsp = False


    # === Dignities and Mutual Reception === #
    
    def inDignities(self, idA, idB):
        """ Returns the dignities of A which belong to B. """
        objA = self.chart.get(idA)
        info = essential.getInfo(objA.sign, objA.signlon)
        # Should we ignore exile and fall?
        return [dign for (dign, ID) in info.items() if ID == idB]
    
    def receives(self, idA, idB):
        """ Returns the dignities where A receives B.
        A receives B when (1) B aspects A and (2) B is in 
        dignities of A.

        """
        objA = self.chart.get(idA)
        objB = self.chart.get(idB)
        asp = aspects.isAspecting(objB, objA, const.MAJOR_ASPECTS)
        return self.inDignities(idB, idA) if asp else []
    
    def disposits(self, idA, idB):
        """ Returns the dignities where A is dispositor of B. """
        return self.inDignities(idB, idA)
    
    def mutualReceptions(self, idA, idB):
        """ Returns all pairs of dignities in mutual reception. """
        AB = self.receives(idA, idB)
        BA = self.receives(idB, idA)
        # Returns a product of both lists
        return [(a,b) for a in AB for b in BA]
        
    def reMutualReceptions(self, idA, idB):
        """ Returns ruler and exaltation mutual receptions. """
        mr = self.mutualReceptions(idA, idB)
        filter_ = ['ruler', 'exalt']
        # Each pair of dignities must be 'ruler' or 'exalt'
        return [(a,b) for (a,b) in mr if (a in filter_ and b in filter_)]
    
    
    # === Aspects === #
    
    def validAspects(self, ID, aspList, excludeVirtualPnt=False):
        """ Returns a list with the aspects an object 
        makes with the other six planets, considering a
        list of possible aspects. 
        
        """
        obj = self.chart.get(ID)
        res = []

        list = LIST_POINTS_PARS
        if excludeVirtualPnt:
            list = const.LIST_ALL_POINTS_EXCLUDE_VIRTUALPNT
        
        for otherID in list:
            if ID == otherID:
                continue
            try:
                otherObj = self.chart.get(otherID)
                aspType = aspects.aspectType(obj, otherObj, aspList)
                if aspType != const.NO_ASPECT:
                    res.append({
                        'id': otherID,
                        'asp': aspType,
                    })
            except KeyError:
                continue

        return res
    
    def aspectsByCat(self, ID, aspList, excludeVirtualPnt=False):
        """ Returns the aspects an object makes with the
        other six planets, separated by category (applicative,
        separative, exact). 
        Aspects must be within orb of the object.
        
        """
        res = {
            const.APPLICATIVE: [],
            const.SEPARATIVE: [],
            const.EXACT: [],
            const.NO_MOVEMENT: []
        }


        objA = self.chart.get(ID)
        valid = self.validAspects(ID, aspList, excludeVirtualPnt)
        for elem in valid:
            objB = self.chart.get(elem['id'])
            asp = aspects.getAspect(objA, objB, aspList, self.simpleAsp)
            role = asp.getRole(objA.id)
            if role['inOrb']:
                movement = role['movement']
                # 主动方留驻(慢行星留点 ±15 小时内速度≈0)时 getAspect 给 STATIONARY,
                # 本表只有入/离/正合/无运动四桶 → KeyError 整张盘 param error(虚点接纳相位开启时可达)。
                # 留驻既不入不离,归入「无运动」桶(与 immediateAspects 口径同),结果形状不变。
                if movement not in res:
                    movement = const.NO_MOVEMENT
                res[movement].append({
                    'id': objB.id,
                    'asp': asp.type,
                    'orb': asp.orb
                })

        return res

    def immediateAspects(self, ID, aspList, excludeVirtualPnt=False):
        """ Returns the last separation and next application
        considering a list of possible aspects.

        """
        asps = self.aspectsByCat(ID, aspList, excludeVirtualPnt)

        applications = asps[const.APPLICATIVE]
        separations = asps[const.SEPARATIVE]
        exact = asps[const.EXACT]

        # Get applications and separations sorted by orb

        applications = applications + [val for val in exact if val['orb'] >= 0]

        applications = sorted(applications, key=lambda var: var['orb'])
        separations = sorted(separations, key=lambda var: var['orb'])

        return (
            separations[0] if separations else None,
            applications[0] if applications else None
        )
        
    # 空亡六口径(与前端 divination/engine/moon.js 逐口径同一定义;目标星 = 七政,「计外行星」开着时加三王星):
    #   lilly / classic(1647,默认):对目标星无入相 / 正合主相位(容许度内)即空 —— 1647 的月空说的是行星间的入相,
    #       不含虚点 / 阿拉伯点 / 四轴,也不含 1647 年还没有的三王星(旧实现对全点集判,天王星入相也解空);
    #   by_orb:容许度内入相且 orb ≤ 12°30′ 存在 → 非空;
    #   by_sign_perfect:前进到某主相位精确点的弧 ≤ 本座剩余弧 → 非空(本座内能完成);
    #   by_sign_orb(16c):前进到「精确点 − 该对容许度」的弧 ≤ 本座剩余弧 → 非空(出座前逼近到容许度内即可,不需完成);
    #   kenodromia(希腊化,Antiochus 定义):前方 30° 内有任一主相位可完成 → 非空(跨座不论);
    #   exempt4:按 1647 判空后,月落金牛 / 巨蟹 / 射手 / 双鱼则豁免。
    _VOC_TARGETS = [const.SUN, const.MOON, const.MERCURY, const.VENUS,
                    const.MARS, const.JUPITER, const.SATURN]
    _VOC_TARGETS_OUTER = [const.URANUS, const.NEPTUNE, const.PLUTO]
    _VOC_EXEMPT_SIGNS = (const.TAURUS, const.CANCER, const.SAGITTARIUS, const.PISCES)

    def _vocApplyingOrbs(self, ID, includeOuter):
        """ID 对七政(±三王)的入相 / 正合主相位(相位表内成立的)orb 列表(绝对值);1647 / 容许度法 / 四座豁免共用。"""
        return [o for o, _m in self._vocApplying(ID, includeOuter)]

    def _vocApplying(self, ID, includeOuter):
        """同上,另带运动状态:[(orb 绝对值, 入相 / 正合)]。正合 = 此刻就在完成(几何前推看不到身后刚过的精确点,另认)。"""
        targets = list(self._VOC_TARGETS)
        if includeOuter:
            targets = targets + list(self._VOC_TARGETS_OUTER)
        obj = self.chart.get(ID)
        orbs = []
        for otherID in targets:
            if otherID == ID:
                continue
            try:
                other = self.chart.get(otherID)
            except KeyError:
                continue
            asp = aspects.getAspect(obj, other, const.MAJOR_ASPECTS, self.simpleAsp)
            # 「容许度内」按相位表同判(相位成立 = 任一方自有轨够到;星体轨档),不是只看月亮自己的轨 ——
            # 此前取 role['inOrb'](只比月轨 12°),表内偏离恒 ≤ 12°,「容许度法 ≤12°30′」与 1647 在任何盘上都逐字相同
            if not asp.exists():
                continue
            role = asp.getRole(obj.id)
            if role['movement'] in (const.APPLICATIVE, const.EXACT):
                orbs.append((abs(asp.orb), role['movement']))
        return orbs

    @staticmethod
    def _vocPairOrb(obj, other, angle):
        """「出座前逼近容许度」用的该对容许度,与相位成立(aspects.getAspect)同一套容许度判据:
        星体轨(缺省)= 两星有效轨取大(含发光体轨加成);按相位名 = 该相位的轨;
        整星座两档 = 0 —— 成相要星座序距相合,出座前能进入容许度的相位,其精确点必在本座内(即退化为「本座内须完成」)。
        这样任何判据下「出座前逼近容许度判空 ⇒ 1647 判空」都成立(容许度内的入相本就离精确点不超过这个轨)。"""
        mode = aspects._orbPolicy.get('mode') if isinstance(aspects._orbPolicy, dict) else 'perObject'
        if mode in ('wholeSign', 'wholeSignMoiety'):
            return 0.0
        if mode == 'byAspect':
            return float(aspects._BY_ASPECT_ORBS.get(angle, aspects.MAX_MINOR_ASP_ORB))
        return max(float(aspects._effOrb(obj)), float(aspects._effOrb(other)))

    def _vocAheadArcsWithOrb(self, ID, includeOuter):
        """月亮前进到各目标星各主相位精确点所走的弧,另带该对该相位的容许度(_vocPairOrb,随本盘容许度判据):[(弧, 容许度)]。
        弧按两星此刻的实际速度算:追上精确点所需时间 = 黄经差 ÷(月速 − 目标星速),月亮所走的弧 = 月速 × 该时间
        (容许度那一头同按这个比例折成月亮的弧)。此前按目标星静止取黄经差:目标星在月亮追上之前先出了月亮那一座
        (例:月双鱼 19°、水星双鱼 29°31′ 日行 1.4° —— 静止算月亮走 10.5° 就合、仍在双鱼;实际要走约 11.8°,已进白羊),
        「本座内能完成」误判不空;2026 年每 6 小时一刻扫一年,约 0.75% 的时刻如此。目标星比月亮还快(不会发生)时取不到。"""
        targets = list(self._VOC_TARGETS)
        if includeOuter:
            targets = targets + list(self._VOC_TARGETS_OUTER)
        try:
            obj = self.chart.get(ID)
        except KeyError:
            return []
        lon0 = float(getattr(obj, 'lon', 0.0))
        try:
            vm = float(getattr(obj, 'lonspeed', 0.0) or 0.0)
        except (TypeError, ValueError):
            vm = 0.0
        out = []
        for otherID in targets:
            if otherID == ID:
                continue
            try:
                other = self.chart.get(otherID)
            except KeyError:
                continue
            olon = float(getattr(other, 'lon', 0.0))
            try:
                vt = float(getattr(other, 'lonspeed', 0.0) or 0.0)
            except (TypeError, ValueError):
                vt = 0.0
            rel = vm - vt
            # 速度取不到(测试桩 / 旧数据,月速 0)时退回静止近似:月亮所走弧 = 黄经差
            scale = (vm / rel) if (vm > 0 and rel > 1e-6) else (1.0 if vm <= 0 else None)
            if scale is None:
                continue
            for a in const.MAJOR_ASPECTS:
                L = self._vocPairOrb(obj, other, a)
                for pt in ((olon - a) % 360.0, (olon + a) % 360.0):
                    x = (pt - lon0) % 360.0
                    if x > 1e-9:
                        out.append((x * scale, L * scale))
        return out

    def _vocAheadArcs(self, ID, includeOuter):
        """ID(通常为月亮)沿黄道前进、到达各目标星任一主相位精确点所需的正向弧列表(度,0–360)。
        纯几何的黄经差(不吃容许度、不计目标星运动);判空三档用的是 _vocAheadArcsWithOrb 按实际速度折成的月亮所走弧。"""
        targets = list(self._VOC_TARGETS)
        if includeOuter:
            targets = targets + list(self._VOC_TARGETS_OUTER)
        try:
            obj = self.chart.get(ID)
        except KeyError:
            return []
        lon0 = float(getattr(obj, 'lon', 0.0))
        arcs = []
        for otherID in targets:
            if otherID == ID:
                continue
            try:
                other = self.chart.get(otherID)
            except KeyError:
                continue
            olon = float(getattr(other, 'lon', 0.0))
            for a in const.MAJOR_ASPECTS:
                for pt in ((olon - a) % 360.0, (olon + a) % 360.0):
                    x = (pt - lon0) % 360.0
                    if x > 1e-9:
                        arcs.append(x)
        return arcs

    # 随盘下发的六口径键(与前端 divination/engine/moon.js 的口径名同一套)
    VOC_MODE_KEYS = ('classic', 'by_orb', 'by_sign_perfect', 'by_sign_orb', 'kenodromia', 'exempt4')

    def vocAllModes(self, ID):
        """六口径 ×(只计七政 / 加计三王星)的判空结果 {口径: [只计七政, 加计三王星]};isVOC 取的就是这里的格子。
        入相表与前推弧每种目标星集只算一遍。几何前推三档另认「此刻正合」(精确点刚在身后、前推看不到,但此刻就在完成);
        「出座前逼近容许度」并入 1647 的入相(容许度内的入相 / 正合本就已逼近),故它判空必有 1647 判空。随盘下发给前端:卜卦 / 择日判读按自己那一档(流派绑定可与全局不同)
        直接取,相位成立随本盘的容许度判据与星体轨,不在前端另算一套。"""
        try:
            obj = self.chart.get(ID)
        except KeyError:
            return {}
        try:
            remain = 30.0 - float(getattr(obj, 'signlon', 0.0))
        except (TypeError, ValueError):
            remain = 30.0
        exempt = getattr(obj, 'sign', None) in self._VOC_EXEMPT_SIGNS
        out = {k: [False, False] for k in self.VOC_MODE_KEYS}
        for i, outer in enumerate((False, True)):
            app = self._vocApplying(ID, outer)
            arcs = self._vocAheadArcsWithOrb(ID, outer)
            classic = len(app) == 0
            exact_now = any(m == const.EXACT for _o, m in app)
            out['classic'][i] = classic
            out['exempt4'][i] = classic and not exempt
            out['by_orb'][i] = not any(o <= 12.5 for o, _m in app)
            out['by_sign_perfect'][i] = not exact_now and not any(x <= remain + 1e-9 for x, _L in arcs)
            out['kenodromia'][i] = not exact_now and not any(x <= 30.0 + 1e-9 for x, _L in arcs)
            out['by_sign_orb'][i] = classic and not any(x - L <= remain + 1e-9 for x, L in arcs)
        return out

    def isVOC(self, ID, mode='lilly', includeOuter=False):
        """ Returns if a planet is Void of Course.
        mode:'lilly' / 'classic' / 'backend'(1647,缺省)与 VOC_MODE_KEYS 里的另五档;认不得的口径按 1647。
        各档定义只在 vocAllModes 一处(这里取它那一格),随盘下发的结果与此恒同。
        """
        key = mode if mode in self.VOC_MODE_KEYS else 'classic'
        vm = self.vocAllModes(ID)
        if not vm:
            return False
        return bool(vm[key][1 if includeOuter else 0])
