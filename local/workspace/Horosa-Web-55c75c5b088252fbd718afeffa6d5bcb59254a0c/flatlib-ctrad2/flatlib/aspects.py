"""
    This file is part of flatlib - (C) FlatAngle
    Author: João Ventura (flatangleweb@gmail.com)
    

    This module provides useful for handling aspects between 
    objects in flatlib. An aspect is an angular relation 
    between a planet and another object.
  
    This module has the following base terminology:
    - Active/Passive object: The active object is the planet 
      responsible for the aspect.
    - Separation: the angular distance between the active and 
      passive object.
    - Orb: the orb distance (>0) between active and passive 
      objects.
    - Obj.orb: is the orb allowed by the aspect.
    - Type: the type of the aspect.
    - Direction/Condition/Movement/etc. are properties of an 
      aspect.
    - Movement: The objects have their movements, but the 
      aspect movement can be also exact.
  
    Major aspects must be within orb of one of the planets.
    Minor aspects only when within a max allowed orb.
  
    In parameters, objA is the active object and objP is the 
    passive object.

"""

from . import angle
from . import const


# Orb for minor and exact aspects
MAX_MINOR_ASP_ORB = 3
MAX_EXACT_ORB = 0.3

# ── 相位容许度判据体系(请求级;默认 perObject=历史现状零回归) ──
# 'perObject'  : 任一星体轨覆盖即成相(obj1.orb()<orb and obj2.orb()<orb 才丢弃——现状);
# 'byAspect'   : 按相位名固定表封顶(合/冲/刑/拱 8°,六合 4°,次相 2°——现代口径);
# 'wholeSign'  : 整星座位相(星座距匹配相位角即成相,度距不设限);
# 'wholeSignMoiety': 整星座先决 + 两星轨半距和收紧(sign 匹配且 orb ≤ (orb1+orb2)/2)。
# 发光体轨加成 luminaryOrbBonus(0/10/20/30%):日、月的有效轨 ×(1+bonus)。
# 上升 / 天顶是 GenericObject,没有自身轨(orb() = -1,成相全看对方星轨):不放大 —— 曾把它们也列进来,
# -1 × 1.3 = -1.3 让整星座半距和 / 简单相位的中值轨反被收紧(加成方向反了)。
# 照 _DOC_REVERSE 范式:默认不 push 零锁开销;push/pop 由 perchart 复合临界区统一管理。
import threading as _orb_threading
_ORB_POLICY_LOCK = _orb_threading.Lock()
_orbPolicy = {'mode': 'perObject', 'lumBonus': 0.0}
_BY_ASPECT_ORBS = {0: 8.0, 180: 8.0, 90: 8.0, 120: 8.0, 60: 4.0}
_LUM_BONUS_IDS = ('Sun', 'Moon')


def push_request_orb_policy(orbSystem, luminaryOrbBonus):
    mode = orbSystem if orbSystem in ('byAspect', 'wholeSign', 'wholeSignMoiety') else 'perObject'
    try:
        bonus = float(luminaryOrbBonus or 0) / 100.0
    except (TypeError, ValueError):
        bonus = 0.0
    # inf/nan 会骗过 float():inf 使发光体轨 ×∞(全相位命中)——非有限或出值域(0..1)归零。
    import math
    if not math.isfinite(bonus) or bonus < 0 or bonus > 1.0:
        bonus = 0.0
    if mode == 'perObject' and bonus <= 0:
        return None
    _ORB_POLICY_LOCK.acquire()
    global _orbPolicy
    orig = _orbPolicy
    _orbPolicy = {'mode': mode, 'lumBonus': bonus}
    return orig


def pop_request_orb_policy(token):
    if token is None:
        return
    global _orbPolicy
    try:
        _orbPolicy = token
    finally:
        _ORB_POLICY_LOCK.release()


def _effOrb(obj):
    """星体有效轨:日、月按 lumBonus 放大;其余原值(没有自身轨的点 orb ≤ 0,不参与放大)。"""
    o = obj.orb()
    p = _orbPolicy
    if p['lumBonus'] > 0 and o > 0 and getattr(obj, 'id', None) in _LUM_BONUS_IDS:
        return o * (1.0 + p['lumBonus'])
    return o


def _signDistanceMatches(obj1, obj2, asp):
    """整星座位相:两星座序距(0..6)×30 == 相位角。"""
    try:
        s1 = const.LIST_SIGNS.index(obj1.sign)
        s2 = const.LIST_SIGNS.index(obj2.sign)
    except (ValueError, AttributeError):
        return False
    d = abs(s1 - s2) % 12
    d = min(d, 12 - d)
    return d * 30 == int(asp)


# === Private functions === #
    
def _orbList(obj1, obj2, aspList):
    """ Returns a list with the orb and angular
    distances from obj1 to obj2, considering a
    list of possible aspects. 
    
    """
    sep = angle.closestdistance(obj1.lon, obj2.lon)
    absSep = abs(sep)
    return [
        {
            'type': asp,
            'orb': abs(absSep - asp),
            'separation': sep,
        } for asp in aspList
    ]

# 相位请求级 memo:同一请求里 getAspects / getImmediateAspects / getSignAspects / 围攻 / 互容各自
# 对同一批星对反复算 _aspectDict(一张本命盘约 5000 次,占计算约 1/4)。在 perchart 的古典临界区
# (push_classical_request → pop)内按 (两星对象身份, 两星黄经, 相位表, 轨策略令牌) 记忆结果;
# 临界区外(作用域深度 0)零记忆 = 与旧行为逐字节相同。命中返回浅拷贝(调用方拿到独立 dict)。
# 线程本地:各请求各自一张表,与 CherryPy 多线程无关。kill:HOROSA_ASPECT_MEMO=0。
import os as _os
import threading as _threading
_ASPECT_MEMO_ON = _os.environ.get('HOROSA_ASPECT_MEMO', '1').lower() not in ('0', 'false', 'no', 'off')
_ASPECT_MEMO = _threading.local()


def enterAspectMemoScope():
    """进入请求级 memo 作用域(可重入;深度归零时清表)。perchart.push_classical_request 调用。"""
    depth = getattr(_ASPECT_MEMO, 'depth', 0)
    if depth == 0:
        _ASPECT_MEMO.table = {}
    _ASPECT_MEMO.depth = depth + 1


def exitAspectMemoScope():
    """离开作用域;深度归零即丢表(下一请求从空表开始)。pop_classical_request 调用。"""
    depth = getattr(_ASPECT_MEMO, 'depth', 0)
    if depth <= 1:
        _ASPECT_MEMO.depth = 0
        _ASPECT_MEMO.table = None
    else:
        _ASPECT_MEMO.depth = depth - 1


def _aspectMemoTable():
    if not _ASPECT_MEMO_ON:
        return None
    if getattr(_ASPECT_MEMO, 'depth', 0) <= 0:
        return None
    return getattr(_ASPECT_MEMO, 'table', None)


def _aspectDict(obj1, obj2, aspList):
    """ Returns the properties of the aspect of 
    obj1 to obj2, considering a list of possible
    aspects. [R5 T3] 请求级 memo 见 _aspectDictCompute。
    """
    table = _aspectMemoTable()
    if table is None:
        return _aspectDictCompute(obj1, obj2, aspList)
    try:
        key = (id(obj1), id(obj2), obj1.lon, obj2.lon, tuple(aspList), id(_orbPolicy))
    except Exception:
        return _aspectDictCompute(obj1, obj2, aspList)
    hit = table.get(key)
    if hit is not None:
        res = hit[0]
        return dict(res) if res else res
    res = _aspectDictCompute(obj1, obj2, aspList)
    # 值里钉住两个对象引用:作用域内 id() 不会被回收复用
    table[key] = (dict(res) if res else res, obj1, obj2)
    return res


def _aspectDictCompute(obj1, obj2, aspList):
    """ Returns the properties of the aspect of 
    obj1 to obj2, considering a list of possible
    aspects.
    
    This function makes the following assumptions:
    - Syzygy does not start aspects but receives 
      any aspect.
    - Pars Fortuna, Dark Moon, Purple Clouds and Moon Nodes only starts
      conjunctions but receive any aspect.
    - All other objects can start and receive
      any aspect.
      
    Note: this function returns the aspect
    even if it is not within the orb of obj1
    (but is within the orb of obj2).
    
    """
    # Ignore aspects from same and Syzygy
    if obj1 == obj2 or obj1.id == const.SYZYGY:
        return None
    
    orbs = _orbList(obj1, obj2, aspList)
    for aspDict in orbs:
        asp = aspDict['type']
        orb = aspDict['orb']  
        
        # Check if aspect is within orb
        if asp in const.MAJOR_ASPECTS:
            # 主相位按当前 orb 体系判(默认 perObject=历史现状)。
            mode = _orbPolicy['mode']
            if mode == 'byAspect':
                if _BY_ASPECT_ORBS.get(asp, MAX_MINOR_ASP_ORB) < orb:
                    continue
            elif mode == 'wholeSign':
                if not _signDistanceMatches(obj1, obj2, asp):
                    continue
            elif mode == 'wholeSignMoiety':
                if not _signDistanceMatches(obj1, obj2, asp):
                    continue
                if (_effOrb(obj1) + _effOrb(obj2)) / 2.0 < orb:
                    continue
            else:
                # Ignore major aspects out of orb (perObject 现状:任一星轨覆盖即保留)
                if _effOrb(obj1) < orb and _effOrb(obj2) < orb:
                    continue
        else:
            # Ignore minor aspects out of max orb
            if MAX_MINOR_ASP_ORB < orb:
                continue
            
        # Only conjunctions for Pars Fortuna and Nodes
        if obj1.id in [const.PARS_FORTUNA,
                       const.PURPLE_CLOUDS,
                       const.DARKMOON,
                       const.NORTH_NODE, 
                       const.SOUTH_NODE,
                       const.MOONSUN, const.SATURNMARS, const.JUPITERVENUS] and \
                asp != const.CONJUNCTION:
            continue
        
        # We have a valid aspect within orb
        return aspDict

    return None

def _aspectProperties(obj1, obj2, aspDict, simpleAsp=False):
    """ Returns the properties of an aspect between
    obj1 and obj2, given by 'aspDict'. 
    
    This function assumes obj1 to be the active object, 
    i.e., the one responsible for starting the aspect.
    
    """
    orb = aspDict['orb']
    asp = aspDict['type']
    sep = aspDict['separation']
    
    # Properties
    prop1 = {
        'id': obj1.id,
        'inOrb': False,
        'movement': const.NO_MOVEMENT         
    }
    prop2 = {
        'id': obj2.id,
        'inOrb': False,
        'movement': const.NO_MOVEMENT         
    }
    prop = {
        'type': asp,
        'orb': orb,
        'direction': -1,
        'condition': -1,
        'active': prop1,
        'passive': prop2        
    }
    
    if asp == const.NO_ASPECT:
        return prop
    
    # Aspect within orb(有效轨含发光体/四轴加成;默认 bonus=0 与原值恒等)
    prop1['inOrb'] = orb <= _effOrb(obj1)
    prop2['inOrb'] = orb <= _effOrb(obj2)
    if simpleAsp:
        midorb = (_effOrb(obj1) + _effOrb(obj2)) / 2
        prop1['inOrb'] = orb <= midorb
        prop2['inOrb'] = orb <= midorb

    # Direction
    prop['direction'] = const.DEXTER if sep <= 0 else const.SINISTER
    
    # Sign conditions
    # Note: if obj1 is before obj2, orbDir will be less than zero
    orbDir = sep-asp if sep >= 0 else sep+asp
    offset = obj1.signlon + orbDir
    if 0 <= offset < 30:
        prop['condition'] = const.ASSOCIATE
    else:
        prop['condition'] = const.DISSOCIATE 
    
    # Movement of the individual objects
    if abs(orbDir) < MAX_EXACT_ORB:
        prop1['movement'] = prop2['movement'] = const.EXACT
    else:
        # Active object applies to Passive if it is before 
        # and direct, or after the Passive and Rx..
        prop1['movement'] = const.SEPARATIVE
        if obj1.isPlanet():
            if (orbDir > 0 and obj1.isDirect()) or \
                    (orbDir < 0 and obj1.isRetrograde()):
                prop1['movement'] = const.APPLICATIVE
            elif obj1.isStationary():
                prop1['movement'] = const.STATIONARY
        else:
            prop1['movement'] = const.NO_MOVEMENT

            # The Passive applies or separates from the Active
        # if it has a different direction..
        # Note: Non-planets have zero speed
        prop2['movement'] = const.NO_MOVEMENT
        obj2speed = obj2.lonspeed if obj2.isPlanet() else 0.0
        sameDir = obj1.lonspeed * obj2speed >= 0 if obj1.isPlanet() else True
        if not sameDir:
            prop2['movement'] = prop1['movement']
        
    return prop

def _getActivePassive(obj1, obj2):
    """ Returns which is the active and the passive objects. """
    speed1 = abs(obj1.lonspeed) if obj1.isPlanet() else -1.0
    speed2 = abs(obj2.lonspeed) if obj2.isPlanet() else -1.0
    if speed1 > speed2:
        return {
            'active': obj1,
            'passive': obj2
        }
    else:
        return {
            'active': obj2,
            'passive': obj1
        }


# === Public functions === #

def aspectType(obj1, obj2, aspList):
    """ Returns the aspect type between objects considering
    a list of possible aspect types.
    
    """
    ap = _getActivePassive(obj1, obj2)
    aspDict = _aspectDict(ap['active'], ap['passive'], aspList)
    return aspDict['type'] if aspDict else const.NO_ASPECT

def hasAspect(obj1, obj2, aspList):
    """ Returns if there is an aspect between objects 
    considering a list of possible aspect types.
    
    """
    aspType = aspectType(obj1, obj2, aspList)
    return aspType != const.NO_ASPECT

def isAspecting(obj1, obj2, aspList):
    """ Returns if obj1 aspects obj2 within its orb,
    considering a list of possible aspect types. 
    
    """
    aspDict = _aspectDict(obj1, obj2, aspList)
    if aspDict:
        return aspDict['orb'] < obj1.orb()
    return False


def getAspect(obj1, obj2, aspList, simpleAsp=False):
    """ Returns an Aspect object for the aspect between two
    objects considering a list of possible aspect types.
    
    """
    ap = _getActivePassive(obj1, obj2)
    aspDict = _aspectDict(ap['active'], ap['passive'], aspList)
    if not aspDict:
        aspDict = {
            'type': const.NO_ASPECT,
            'orb': 0,
            'separation': 0,
        } 
    aspProp = _aspectProperties(ap['active'], ap['passive'], aspDict, simpleAsp)
    return Aspect(aspProp)


# ---------------- #
#   Aspect Class   #
# ---------------- #

class AspectObject:
    """ Dummy class to represent the Active and
    Passive objects and to allow access to their
    properties using the dot notation.
    
    """
    
    def __init__(self, properties):
        self.__dict__.update(properties)
        

class Aspect:
    """ This class represents an aspect with all
    its properties.
    
    """
    
    def __init__(self, properties):
        self.__dict__.update(properties)
        self.active = AspectObject(self.active)
        self.passive = AspectObject(self.passive)

    def exists(self):
        """ Returns if this aspect is valid. """
        return self.type != const.NO_ASPECT
    
    def movement(self):
        """ Returns the movement of this aspect. 
        The movement is the one of the active object, except
        if the active is separating but within less than 1 
        degree.
        
        """
        mov = self.active.movement
        if self.orb < 1 and mov == const.SEPARATIVE:
            mov = const.EXACT
        return mov
    
    def mutualAspect(self):
        """ Returns if both object are within aspect orb. """
        return self.active.inOrb == self.passive.inOrb == True
    
    def mutualMovement(self):
        """ Returns if both objects are mutually applying or
        separating.
        
        """
        return self.active.movement == self.passive.movement
    
    def getRole(self, ID):
        """ Returns the role (active or passive) of an object
        in this aspect.
        
        """
        if self.active.id == ID:
            return {
                'role': 'active',
                'inOrb': self.active.inOrb,
                'movement': self.active.movement
            }
        elif self.passive.id == ID:
            return {
                'role': 'passive',
                'inOrb': self.passive.inOrb,
                'movement': self.passive.movement
            }
        return None
    
    def inOrb(self, ID):
        """ Returns if the object (given by ID) is within orb
        in the Aspect.
        
        """
        role = self.getRole(ID)
        return role['inOrb'] if role else None
    
    def __str__(self):
        return '<%s %s %s %s %s>' % (self.active.id,
                                     self.passive.id,
                                     self.type,
                                     self.active.movement,
                                     angle.toString(self.orb))