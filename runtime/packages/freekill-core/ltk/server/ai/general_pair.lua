-- Initial new_heg_mode general-pair selection. This module only reads the
-- offered generals, their published definitions and the enabled kingdoms.
-- It never inspects another seat, hidden hands, or room game state.

local M = {}

-- Tunable coefficients. Scores are heuristics, NOT estimated win probabilities.
M.weights = {
  individual = 1.0, synergy = 1.3, survivability = 1.0,
  offense = 1.0, support = 1.0, hegemony = 1.0,
}

-- Explicitly modeled skills from the pinned Hegemony rules. Absent skills
-- receive a small generic contribution, so new packs can be added safely.
-- power, draw, attack, defense, heal, support, setup, slash, equipment
M.skills = {
  hs__zhiheng = { power = 1.4, draw = 1.5 },
  hs__jizhi = { power = 1.3, draw = 1.4 },
  hs__guanxing = { power = 1.2, setup = 1.6 },
  hs__luoshen = { power = 1.2, draw = 1.4, setup = 0.5 },
  hs__paoxiao = { power = 1.1, attack = 1.5 },
  hs__wusheng = { power = 1.0, attack = 0.9, slash = 1.3 },
  hs__longdan = { power = 1.0, attack = 0.6, defense = 0.5, slash = 1.1 },
  hs__kurou = { power = 0.7, draw = 1.2, attack = 0.2 },
  hs__qianxun = { power = 1.0, defense = 1.1 },
  hs__kongcheng = { power = 0.9, defense = 1.1 },
  hs__buqu = { power = 1.2, defense = 1.5 },
  hs__tianxiang = { power = 1.1, defense = 1.1, support = 0.5 },
  ld__zhiyu = { power = 0.8, draw = 0.7, defense = 0.4 },
  ld__qice = { power = 1.0, attack = 0.6, setup = 0.7 },
  hs__yiji = { power = 1.1, draw = 0.8, support = 1.5 },
  hs__xiaoji = { power = 1.0, draw = 1.2, equipment = 1.4 },
  hs__keji = { power = 0.9, defense = 0.5, draw = 0.5 },
  huoshui = { power = 1.0, attack = 0.6 },
  -- Source-checked skills in the pinned enabled Hegemony pool. These are
  -- conservative priors for pair selection, not estimates of skill win rate.
  duanbing = { power = 0.8, attack = 1.0 }, -- extra adjacent Slash target
  ld__tunjiang = { power = 0.7, draw = 0.5 }, -- conditional end-phase draw
  qixi = { power = 0.9, attack = 0.5 }, -- black card -> Dismantlement
  shangyi = { power = 0.8, attack = 0.3 }, -- reveal/discard once per phase
  shoucheng = { power = 0.8, support = 1.0, draw = 0.3 }, -- allied empty hand
  tianyi = { power = 0.8, attack = 0.7, slash = 0.3 }, -- duel-gated Slash buff
  tiaoxin = { power = 0.7, attack = 0.5 }, -- provoke Slash or discard
  yizhi = { power = 0.9, setup = 1.0 }, -- deputy-only Guanxing behavior
}

-- Primary tactical roles of the pinned pool, shared with in-turn planning.
-- Roles are scoring hints only. Eligibility always comes from the skill owner.
local coefficients = {
  cycle = {power=.7, draw=.85}, pressure = {power=.75, attack=.7},
  slash = {power=.65, attack=.7}, guard = {power=.65, defense=.8},
  counter = {power=.65, defense=.45, support=.2}, aid = {power=.6, support=.8},
  heal = {power=.6, heal=.85}, control = {power=.75, attack=.35, setup=.3},
  forge = {power=.75, setup=.55}, judge = {power=.65, setup=.75},
  gear = {power=.65, equipment=.8}, reach = {power=.55, attack=.35},
  duel = {power=.65, setup=.3, attack=.35}, element = {power=.6, attack=.55},
  endgame = {power=.3},
}
M.roles = {}
local groups = {
  cycle = [[
    biyue caiyuan diancai duanfa duoshi ex__yingzi
    guixiu guzheng heg__bingxin heg__caiyuan heg__fangzi heg__ruilve
    heg__shangshi heg__yingwei heg__zhaoran heg__zhuosheng hengzheng hs__jizhi
    hs__jushou hs__keji hs__kurou hs__luoshen hs__xunxun hs__zhiheng
    hunshang jiang jizhan juxiang ld__bushi ld__jilis
    ld__lianpian ld__lixia ld__tunjiang ld__yongsi ld__zisui m_heg__dangxian
    m_heg__duoshi ofl_heg__caishi ofl_heg__dianhu ofl_heg__dujin ofl_heg__jingce ofl_heg__jugu
    ofl_heg__shanjia ofl_heg__tunchu ofl_heg__tushe ofl_heg__zhengnan ol__huishi ol__qiluan
    ol__shenxian qingzhong quanbian shengxi suishi ty__shengxi
    ty_heg__chengshang ty_heg__duannian ty_heg__shenwei ty_heg__weicheng ty_heg__youyan ty_heg__zhukou
    xingshang xiongzhi zhaoran ofl_heg__duanshi qiluan
  ]],
  pressure = [[
    ex__fanjian fengzi fuji heg__chengliu heg__chujue heg__duanqiu
    heg__dufu heg__gouni heg__guorui heg__jianzhi heg__liaoye heg__mieyi
    heg__yidu heg__yimie heg__zhulan hs__lijian hs__luanji hs__qiangxi
    hs__shuangxiong hs__wushuang hs__xiaoguo huoshui jiaozi ld__baolie
    ld__congjian ld__duwu ld__fengshih ld__liangfan ld__paiyi ld__sanyao
    ld__suzhi ld__xingzhao ld__xishe ld__xue liyu luanwu
    m_heg__qiangxi m_heg__tanfeng m_heg__xiaoni m_heg__yaowu ofl_heg__huxiao ofl_heg__xionghuo
    ol__xuehen ol__zhendu ol_heg__paiyi ol_heg__qunchou ol_heg__suchao ol_heg__zhulian
    ty_heg__anyong ty_heg__kuangcai wangliec wansha wushuang xiongnve
    xiongsuan yimie zaoyun zhendu
  ]],
  slash = [[
    duanbing fengpo fengshi heg__ejue heg__pozhu heg__xunjim
    heg__zhuanzhan hs__liegong hs__luoyi hs__paoxiao hs__shensu hs__tieqi
    jianchu kuangfu lieren m_heg__chuanxin m_heg__fengshi m_heg__kuangfu
    m_heg__niaoxiang m_heg__shensu m_heg__zhuhai niaoxiang ofl_heg__qiangwu ol_ex__pojun
    os__moukui os__zhenxi qingleng ty_heg__guowu
  ]],
  guard = [[
    bazhen danlao fenwei gongqing heg__xiace heyi
    hs__buqu hs__hongyan hs__kongcheng hs__qianxun hs__tianxiang hs__weimu
    huoshou kanpo ld__aocai ld__biluan ld__fangyuan ld__fengyang
    ld__huyuan ld__jilix ld__qiuan ld__wanwei ld__yuejian liuli
    m_heg__heyi m_heg__jiancai m_heg__qianxun m_heg__tianfu mingshi niepan
    nos_heg__yuejian ol__wanwei qianhuan qingguo tianfu ty_heg__xibing
    ty_heg__zhente weijing xiangle yuanyuk
  ]],
  counter = [[
    fankui ganglie heg__beiluan heg__chengguan heg__jiantong heg__lvxian
    heg__zhefu hengjiang hs__duanchang hs__fangzhu hs__ganglie hs__jianxiong
    hs__jieming hs__wangxi hs__yiji jilei ld__enyuan ld__fudi
    ld__jihun ld__quanji ld__zhaoxin ld__zhiyu leiji m_heg__shiyong
    naxiang nos__yaowu ofl_heg__jianxiong ofl_heg__kuanggu ofl_heg__zhengrong ol_heg__caiwang
    ol_heg__quanji ol_heg__zhuosheng os__yangshi sp__youdi ty_heg__deshao ty_heg__qiao
    ty_heg__shejian ty_heg__wanggui ty_heg__yusui
  ]],
  aid = [[
    beige cunsi ex__rende fangquan fusong haoshi
    heg__chengxi heg__fushou heg__gongzhi heg__huaiyuan heg__luanchang heg__sanchen
    heg__shiren heg__shunfu heg__yingshis hs__fenji hs__shushen hs__yinghun
    ld__jujian ld__keshou ld__shicai ld__tongdu ld__tongling ld__xuanhuo
    lirang m_heg__daming m_heg__fenwei m_heg__henge m_heg__shushen mobile__jiaohua
    ofl_heg__jianji ofl_heg__shuliang ol_heg__chenglue ol_heg__fushi ol_heg__jiushi ol_heg__sanchen
    ol_heg__shantong ol_heg__yaopan ol_heg__zhengxian ol_heg__zhuanzheng ol_heg__zongpei quanjin
    shoucheng ty_heg__boyan ty_heg__gongxiu ty_heg__jianliang ty_heg__jinghe ty_heg__lianyou
    ty_heg__zhiwei ty_heg__zhuihuan xiongyi yicheng ziliang
  ]],
  heal = [[
    baoling heg__chuchong heg__shejus hs__kuanggu hs__shenzhi hs__zaiqi
    jianglue jieyin jijiu ld__buyi ld__qingyin nos_heg__shenzhi
    ofl_heg__gongao ofl_heg__ziyuan ol_heg__chunlao tairan
  ]],
  control = [[
    choufa ciwei dimeng duanxie ex__tuxi fenming
    heg__ciwei heg__fengguo heg__huluan heg__limeng heg__neiji heg__pojing
    heg__xiejian heg__xijue heg__yanxi hs__chuli hs__mouduan ld__huaiyi
    ld__jieyue ld__jinxian ld__jixi ld__weidi ld__wenji ld__zhengbi
    ld__zhidao ld__zhiman ld__zhuwei ofl_heg__hongju ol_heg__xijue qiaobian
    qingcheng re__qianxi shangyi shilus sijian tiaoxin
    ty_heg__daoshu ty_heg__weimeng yanxi yishi ld__congcha ld__qiance
  ]],
  forge = [[
    guishu guose heg__yinfu heg__yinsha hs__duanliang hs__longdan
    hs__wusheng huoji ld__chenglue ld__diaogui ld__fengying ld__qice
    ld__yigui lianhuan m_heg__miewu ofl_heg__limu ol_heg__daohuo qixi
    ty_heg__zhuangrong
  ]],
  judge = [[
    ex__guicai guidao hs__guanxing ld__tuntian tiandu yingshis
    yizhi
  ]],
  gear = [[
    diaodu ganlu hs__xiaoji m_heg__wuku nos_heg__huyuan ofl_heg__kangkai
    xuanlve yongjin zhijian
  ]],
  reach = [[
    fenxun heg_madai__mashu hs_machao__mashu hs_mateng__mashu hs_pangde__mashu m_heg__fenxun
    m_heg__yicong ol_heg__benxi ol_heg__mayunlu__mashu qicai
  ]],
  duel = [[
    hanzhan ld__jinfa m_heg__chengzhao quhu shidu shuangren
    tianyi ty_heg__fenglve ty_heg__mingfa yingyang
  ]],
  element = [[
    ld__midao
  ]],
  endgame = [[
    heg__liudu ld__juejue
  ]],
}
for role, list in pairs(groups) do
  for name in list:gmatch("%S+") do
    assert(not M.roles[name], name)
    M.roles[name] = role
    M.skills[name] = M.skills[name] or table.simpleClone(coefficients[role])
  end
end

-- Only cross-slot interactions contribute. Repeated roles have diminishing value.
local partners = {
  cycle = {forge=.45, duel=.3, aid=.22, control=.22},
  heal = {counter=.48, guard=.18}, reach = {slash=.4, pressure=.18},
  control = {slash=.35, pressure=.28}, aid = {guard=.22},
  gear = {forge=.2, reach=.16}, judge = {counter=.15},
  guard = {pressure=.18}, element = {forge=.3},
}
local function complement(left, right)
  local a, b = {}, {}
  for id in pairs(left) do if M.roles[id] then a[M.roles[id]] = true end end
  for id in pairs(right) do if M.roles[id] then b[M.roles[id]] = true end end
  local gain = 0
  for role, links in pairs(partners) do
    for other, value in pairs(links) do
      if a[role] and b[other] or b[role] and a[other] then gain = gain + value end
    end
  end
  return math.min(1.15, gain)
end

-- Known complementary interactions in the selected Hegemony snapshot.
M.combinations = {
  ['hs__guanxing|yizhi'] = 1.25,
  ['hs__kuanggu|hs_machao__mashu'] = 1.1,
  ['hs__kuanggu|hs__shushen'] = 1.2,
  ['hs__longdan|shoucheng'] = 0.7,
  ['hs__liegong|hs__paoxiao'] = 1.1,
  ['hs__paoxiao|hs__tieqi'] = 1.1,
  ['hs__longdan|hs__tieqi'] = 0.6,
  ['hs__tieqi|hs__wusheng'] = 0.65,
  ['huoji|lianhuan'] = 1.35,
  ['bazhen|hs__guanxing'] = 0.9,
  ['ex__rende|hs__kongcheng'] = 0.7,
  ['ex__rende|hs__shushen'] = 0.8,
  ['hs__xiaoji|hs__zhiheng'] = 1.25,
  ['hs__xiaoji|liuli'] = 1.0,
  ['ganlu|hs__xiaoji'] = 0.85,
  ['diaodu|hs__xiaoji'] = 1.2,
  ['tianyi|yingyang'] = 1.1,
  ['ex__yingzi|qixi'] = 0.75,
  ['ex__yingzi|guose'] = 0.75,
  ['ex__yingzi|hs__tianxiang'] = 0.65,
  ['hs__ganglie|tiandu'] = 0.85,
  ['hs__luoshen|tiandu'] = 0.65,
  ['hs__luanji|luanwu'] = 0.5,
  ['shuangren|wushuang'] = 0.8,
  ['hs__wushuang|shuangren'] = 0.8,
  ['hs__luanji|wansha'] = 1.2,
  ['hs__luanji|jijiu'] = 0.45,
  ['heg__shangshi|heg__yinsha'] = 0.75,
  ['heg__yanxi|heg__zhuosheng'] = 0.8,
  ['heg__xijue|heg__zhaoran'] = 0.65,
  ['hs__kurou|hs__xiaoji'] = .55,
  ['hs__kuanggu|hs__paoxiao'] = .95,
  ['hs__kuanggu|hs__longdan'] = .6,
  ['ex__guicai|hs__ganglie'] = .95,
  ['ld__tuntian|qingguo'] = 1.0,
  ['beige|guidao'] = .85,
  ['ex__guicai|hs__luoshen'] = 1.2,
  ['ex__guicai|ld__tuntian'] = 0.9,
  ['ex__guicai|tiandu'] = 0.8,
  ['hs__yiji|ld__qice'] = 0.7,
  ['hs__jianxiong|ld__qice'] = 0.6,
  ['hs__paoxiao|hs__wusheng'] = 2.4, -- extra Slashes + multiple Slashes
  ['hs__longdan|hs__paoxiao'] = 2.2, -- Jink conversion fuels Slashes
  ['hs__xiaoji|qixi'] = 1.4, -- black equipment can pay for removal
}

local function add(t, key, delta)
  t[key] = (t[key] or 0) + delta
end

local function skillsFor(general, isMain, alreadyCounted)
  local stats = { power = 0, draw = 0, attack = 0, defense = 0,
    heal = 0, support = 0, setup = 0, slash = 0, equipment = 0 }
  local names = {}
  local ok, list = pcall(general.getSkillNameList, general, true)
  if not ok or type(list) ~= 'table' then return stats, names end
  for _, name in ipairs(list) do
    local skill = Fk.skills[name]
    local allowed = skill and type(skill.hasTag) == 'function' and
      not (alreadyCounted and alreadyCounted[name]) and not names[name]
    -- The mode attaches skills by name (addFakeSkill); identical skills on
    -- both generals do not become two independent copies of the same effect.
    if allowed then
      local valid, restricted = pcall(skill.hasTag, skill,
        isMain and Skill.DeputyPlace or Skill.MainPlace)
      allowed = valid and not restricted
    end
    if allowed then
      names[name] = true
      local trait = M.skills[name] or { power = 0.35 }
      for key, value in pairs(trait) do add(stats, key, value) end
    end
  end
  return stats, names
end

local function validOffer(data)
  if type(data) ~= 'table' or type(data.component) ~= 'table' then return nil end
  local component = data.component
  if component.name ~= 'ChooseInitialGeneralBox' or type(component.model) ~= 'table' or
      component.model.name ~= 'ChooseInitialGeneralModel' then return nil end
  local props = component.model.prop
  if type(props) ~= 'table' or props.hegemony ~= true or props.choiceNum ~= 2 or
      type(props.generals) ~= 'table' or type(props.enabledKingdoms) ~= 'table' then return nil end
  if #props.generals < 2 then return nil end
  for i, name in ipairs(props.generals) do
    if type(name) ~= 'string' or not Fk.generals[name] then return nil end
  end
  return props
end

local function legalKingdoms(a, b, kingdoms)
  local ok, match = pcall(Fk.canMatchInHegemony, Fk, a, b, kingdoms)
  if not ok or not match then return nil end
  local success, options = pcall(Fk.getKingdomInHegemony, Fk, a, b, kingdoms)
  if not success or type(options) ~= 'table' or #options == 0 then return nil end
  -- A wild lord can match a deputy but still needs a permitted real kingdom.
  local enabled = {}
  for _, kingdom in ipairs(kingdoms) do enabled[kingdom] = true end
  local result, seen = {}, {}
  for _, kingdom in ipairs(options) do
    if type(kingdom) == 'string' and enabled[kingdom] and not seen[kingdom] then
      result[#result + 1] = kingdom
      seen[kingdom] = true
    end
  end
  table.sort(result)
  if #result == 0 then return nil end
  return result
end

function M.score(a, b)
  local main, deputy = Fk.generals[a], Fk.generals[b]
  local x, mainSkills = skillsFor(main, true)
  local y, deputySkills = skillsFor(deputy, false, mainSkills)
  local traits = {}
  for _, key in ipairs({'power','draw','attack','defense','heal','support','setup','slash','equipment'}) do
    traits[key] = x[key] + y[key]
  end

  local synergy = complement(mainSkills, deputySkills) + math.min(x.draw * y.attack + y.draw * x.attack, 4) * 0.33 +
    math.min(x.setup * y.draw + y.setup * x.draw, 4) * 0.40 +
    math.min(x.slash * y.attack + y.slash * x.attack, 4) * 0.30
  for k in pairs(mainSkills) do
    for v in pairs(deputySkills) do
      local pairKey = k < v and (k .. '|' .. v) or (v .. '|' .. k)
      synergy = synergy + (M.combinations[pairKey] or 0)
    end
  end
  local effectiveHp = (main.maxHp + (main.mainMaxHpAdjustedValue or 0) +
    deputy.maxHp + (deputy.deputyMaxHpAdjustedValue or 0))
  local hp = math.floor(effectiveHp / 2)
  local companion = false
  if type(main.isCompanionWith) == 'function' then
    local ok, matched = pcall(main.isCompanionWith, main, deputy)
    companion = ok and matched or false
  end
  local components = {
    individual = traits.power,
    synergy = synergy,
    survivability = hp * 1.10 + traits.defense * 1.2 + traits.heal * 1.1,
    offense = traits.attack * 1.3 + traits.slash * 0.5 + traits.draw * 0.35,
    support = traits.support * 1.4,
    hegemony = (companion and 1.7 or 0) + (effectiveHp % 2 == 1 and 0.6 or 0)
      + (main.kingdom == 'wild' and -0.5 or 0),
  }
  local total = 0
  for key, value in pairs(components) do total = total + value * M.weights[key] end
  return total, components
end

function M.choose(data)
  local props = validOffer(data)
  if not props then return nil end
  local best, bestScore, bestKey
  for _, a in ipairs(props.generals) do
    for _, b in ipairs(props.generals) do
      if a ~= b then
        local kingdoms = legalKingdoms(a, b, props.enabledKingdoms)
        if kingdoms then
          -- All legal kingdoms have the same known initial pair score. Choose
          -- one deterministically while retaining the full legal set for QA.
          local kingdom = kingdoms[1]
          -- Broken/incomplete public definitions can prevent heuristic
          -- scoring; keep the server-law-legal pair as a deterministic
          -- fallback. All scored candidates outrank such fallback pairs.
          local scored, score = pcall(M.score, a, b)
          if not scored or type(score) ~= 'number' or score ~= score or
              math.abs(score) == math.huge then
            score = -math.huge
          end
          local key = a .. ',' .. b .. ',' .. kingdom
          if not best or score > bestScore + 1e-8 or
              ((score == bestScore or math.abs(score - bestScore) <= 1e-8) and key < bestKey) then
            best, bestScore, bestKey = { a .. ',' .. b, 'kingdom,' .. kingdom }, score, key
          end
        end
      end
    end
  end
  return best, bestScore
end

function M.validate(data, reply)
  local props = validOffer(data)
  if not props or type(reply) ~= 'table' or #reply ~= 2 or
      type(reply[1]) ~= 'string' or type(reply[2]) ~= 'string' then return false end
  local a, b = reply[1]:match('^([^,]+),([^,]+)$')
  local kingdom = reply[2]:match('^kingdom,([^,]+)$')
  if not a or not b or not kingdom or a == b then return false end
  local offered = {}
  for _, g in ipairs(props.generals) do offered[g] = true end
  if not offered[a] or not offered[b] then return false end
  for _, allowed in ipairs(legalKingdoms(a, b, props.enabledKingdoms) or {}) do
    if allowed == kingdom then return true end
  end
  return false
end

return M
