local config = assert(ServerConfig.tqsQa)
assert(config.enabled and (config.maxPlayers == 2 or config.maxPlayers == 3))
local chainLane = config.maxPlayers == 3
local hiddenCases = {
  ['0x2'] = {name='main-effect', card='slash', red=true, prelight=true, choice='effect'},
  ['0x3'] = {name='deputy-remove', deputy=true, card='slash', red=true, prelight=true, choice='remove'},
  ['0x4'] = {name='black', card='slash', red=false, prelight=true},
  ['0x5'] = {name='unlit', deputy=true, card='slash', red=true, prelight=false},
  ['0x6'] = {name='trick', card='snatch', red=true, prelight=true, choice='effect'},
  ['0x7'] = {name='delayed', card='indulgence', red=true, prelight=true},
  ['0x8'] = {name='multi', card='archery_attack', red=true, prelight=true},
  ['0x9'] = {name='main-remove', card='slash', red=true, prelight=true, choice='remove'},
  ['0x11'] = {name='decline', card='slash', red=true, prelight=true},
  ['0x10'] = {name='deputy-effect', deputy=true, card='slash', red=true, prelight=true, choice='effect'},
}
local tlCases = {['0x12']='physical', ['0x13']='success', ['0x14']='cancel', ['0x15']='prevent'}
local hiddenCase, hiddenActor
local hiddenEffects, hiddenDamage, hiddenConfirmed, hiddenResolutions = 0, 0, 0, 0
local extension = Package:new('tqs_qa', Package.SpecialPack)
extension.extensionName = 'tqs_qa'
local director = fk.CreateSkill {name = 'tqs_qa_skill_parity_director&'}
local ran, prevent = false, false
local directDamage, chainDamage, activeMode = 0, 0, nil
local tlConfirmed, tlResolutions, tlAttempts = 0, 0, 0
local tlShown, tlCost
local function check(ok, label)
  fk.qInfo('[TQS_QA_SKILL_PARITY] ' .. (ok and 'PASS ' or 'FAIL ') .. label)
  assert(ok, label)
end
local function clearFake(player)
  for _, mark in ipairs({'__heg_general', '__heg_deputy'}) do
    local general = Fk.generals[player:getMark(mark)]
    if general then
      for _, name in ipairs(general:getSkillNameList(true)) do
        local skill = Fk.skills[name]
        if skill and player:isFakeSkill(skill) then player:loseFakeSkill(skill) end
      end
    end
  end
  local skill = Fk.skills['reveal_skill&']
  if skill and player:isFakeSkill(skill) then player:loseFakeSkill(skill) end
end
local function clearHand(room, p)
  local ids = p:getCardIds('he')
  if #ids > 0 then room:throwCard(ids, 'tqs_qa', p, p) end
end
local function give(room, player, predicate, label)
  local id
  for _, pile in ipairs({room.draw_pile, room.discard_pile}) do
    for _, cid in ipairs(pile) do
      if predicate(Fk:getCardById(cid)) then id=cid; break end
    end
    if id then break end
  end
  assert(id,'fixture card unavailable')
  if label then check(room:getCardArea(id) == Card.DrawPile, 'private fixture card from draw pile '..label) end
  room:moveCardTo(id, Card.PlayerHand, player, fk.ReasonJustMove, label or 'tqs_qa', nil, false, player)
  return id
end
director:addEffect(fk.DamageInflicted, {
  global = true, priority = 2000,
  can_trigger = function(self, event, target, player, data)
    return activeMode ~= nil and target == player and data.card and data.card.name == 'fire_attack'
  end,
  on_trigger = function(self, event, target, player, data)
    tlAttempts = tlAttempts + 1
    local parent = player.room.logic:getCurrentEvent():findParent(GameEvent.CardEffect)
    check(parent and parent.data.to == player.room.players[2] and
      table.contains(parent.data.extra_data.fire_attack_show or {}, tlShown) and
      table.contains(parent.data.extra_data.fire_attack_discard or {}, tlCost), 'TL parent CardEffect and exact show/cost')
    fk.qInfo('[TQS_QA_SKILL_PARITY] trace DamageInflicted chain='..tostring(not not data.chain))
    return false
  end,
})
director:addEffect(fk.DamageInflicted, {
  global = true, priority = 1000,
  can_trigger = function(self, event, target, player, data) return prevent and target == player end,
  on_trigger = function(self, event, target, player, data)
    prevent = false
    data:preventDamage()
    return true
  end,
})
director:addEffect(fk.Damage, {
  global = true, priority = 1000,
  can_trigger = function(self, event, target, player, data)
    return activeMode ~= nil and target == player and data.card and data.card.name == 'fire_attack'
  end,
  on_trigger = function(self, event, target, player, data)
    local room = player.room
    check(data.damage == 1 and data.damageType == fk.FireDamage, 'Fire Attack damage amount/nature '..activeMode)
    if data.chain then
      check(chainLane and data.to == room.players[3], 'chain damage target')
      chainDamage = chainDamage + 1
    else
      check(data.to == room.players[2], 'direct damage target '..activeMode)
      directDamage = directDamage + 1
    end
    return false
  end,
})
local function runHidden(room, source, actor, case)
  hiddenCase, hiddenActor = case, actor
  local slot = case.deputy and 'deputyGeneral' or 'general'
  local other = case.deputy and 'general' or 'deputyGeneral'
  local mark = case.deputy and '__heg_deputy' or '__heg_general'
  local otherMark = case.deputy and '__heg_general' or '__heg_deputy'
  room:setPlayerMark(source, 'tqs_qa_hidden_phase', 1)
  check(actor.general == 'anjiang' and actor.deputyGeneral == 'anjiang', 'hidden initial slots')
  room:setPlayerMark(actor, mark, 'ld__yanbaihu')
  room:setPlayerMark(actor, otherMark, 'ld__huangzu')
  room:setPlayerMark(actor, '__heg_wild', 0)
  room:setPlayerMark(actor, '__heg_kingdom', 'qun')
  room:setPlayerMark(actor, '__heg_init_kingdom', 'qun')
  for _, pair in ipairs({{'ld__yanbaihu', case.deputy}, {'ld__huangzu', not case.deputy}}) do
    for _, name in ipairs(Fk.generals[pair[1]]:getSkillNameList(true)) do
      local skill = Fk.skills[name]
      if not skill:hasTag(pair[2] and Skill.MainPlace or Skill.DeputyPlace) then
        room:addFakeSkill(actor, name)
      end
    end
  end
  room:addFakeSkill(actor, 'reveal_skill&')
  check(actor:isFakeSkill('ld__jilix') and not actor:hasSkill('ld__jilix'), 'hidden fake inactive')
  local gate = Request:new(actor, 'AskForSkillInvoke')
  gate.timeout = 12
  gate.receive_decode = false
  gate:setData(actor, {'tqs_qa_hidden_jilix_gate', 'prelight readiness'})
  check(gate:getResult(actor) ~= '', 'hidden readiness reply')
  check(table.contains(actor.prelighted_skills, Fk.skills.ld__jilix) == case.prelight, 'hidden real prelight state')
  check(actor:hasSkill('ld__jilix') == case.prelight and actor[slot] == 'anjiang', 'hidden activation before target')
  -- Seed the bounded action after initial deal, and fix semantic card faces.
  room:randomseed(20261127, 5)
  local faces = {slash={case.red and Card.Heart or Card.Spade, case.red and 10 or 5},
    snatch={Card.Diamond, 3}, indulgence={Card.Heart, 6}, archery_attack={Card.Heart, 1}}
  local face = faces[case.card]
  local id = give(room, source, function(c)
    return c.name == case.card and c.suit == face[1] and c.number == face[2]
  end)
  if case.name == 'trick' then
    give(room, actor, function(c) return c.name == 'jink' and c.suit == Card.Heart and c.number == 2 end)
    give(room, actor, function(c) return c.name == 'peach' and c.suit == Card.Heart and c.number == 4 end)
  end
  local targets = {actor}
  if case.name == 'multi' then targets[2] = room.players[3] end
  local req = Request:new(source, 'PlayCard')
  req.timeout = 12
  local reply = req:getResult(source)
  check(type(reply) == 'table' and reply.card == id and #reply.targets == #targets, 'hidden physical PlayCard')
  for i, target in ipairs(targets) do
    check(reply.targets[i] == target.id, 'hidden PlayCard target '..i)
  end
  local use = room:handleUseCardReply(source, reply)
  check(type(use) == 'table', 'hidden PlayCard dispatch')
  use.extraUse = true
  room:useCard(use)
  check(hiddenConfirmed == 1, 'hidden TargetConfirmed once')
  check(hiddenEffects == (case.choice and 1 or 0), 'hidden SkillEffect count')
  local expected = case.choice == 'remove' and 'blank_shibing' or case.choice and 'ld__yanbaihu' or 'anjiang'
  check(actor[slot] == expected and actor[other] == 'anjiang' and actor:getMark(otherMark) == 'ld__huangzu', 'hidden owning slot only')
  check(actor:hasSkill('ld__jilix') == (case.choice ~= 'remove' and case.prelight), 'hidden final skill state')
  if case.card == 'slash' or case.card == 'archery_attack' then
    local count = case.choice == 'effect' and 2 or 1
    check(hiddenDamage == count and hiddenResolutions == count, 'hidden damage and resolution count')
  elseif case.card == 'snatch' then
    check(hiddenResolutions == 2 and #actor:getCardIds('h') == 0 and #source:getCardIds('h') == 2, 'hidden trick two successful obtains')
  elseif case.card == 'indulgence' then
    check(room:getCardArea(id) == Card.PlayerJudge and room:getCardOwner(id) == actor, 'hidden delayed trick placed in judge area')
  end
  fk.qInfo('[TQS_QA_SKILL_PARITY] hidden case '..case.name..' actionSeed=20261127:5 confirmed='..hiddenConfirmed..' effects='..hiddenEffects..' resolutions='..hiddenResolutions..' damage='..hiddenDamage)
  room:setPlayerMark(source, 'tqs_qa_hidden_phase', 2)
  hiddenCase = nil
end

director:addEffect(fk.TargetConfirmed, {
  global=true, priority=1000,
  can_trigger=function(self,event,target,player,data)
    return hiddenCase and target == hiddenActor and player == target and data.card.name == hiddenCase.card
  end,
  on_trigger=function(self,event,target,player,data)
    hiddenConfirmed = hiddenConfirmed + 1
    check(player.general == 'anjiang' and player.deputyGeneral == 'anjiang', 'hidden before TargetConfirmed effect')
    check(data:isOnlyTarget(player) == (hiddenCase.name ~= 'multi'), 'hidden target cardinality')
    return false
  end,
})
director:addEffect(fk.SkillEffect, {
  global=true, priority=1000,
  can_trigger=function(self,event,target,player,data)
    return hiddenCase and target == hiddenActor and player == target and data.skill:getSkeleton().name == 'ld__jilix'
  end,
  on_trigger=function(self,event,target,player,data)
    hiddenEffects = hiddenEffects + 1
    check(player[hiddenCase.deputy and 'deputyGeneral' or 'general'] == 'ld__yanbaihu' and
      player[hiddenCase.deputy and 'general' or 'deputyGeneral'] == 'anjiang', 'hidden reveal before SkillEffect')
    return false
  end,
})
director:addEffect(fk.CardEffecting, {
  global=true, priority=1000,
  can_trigger=function(self,event,target,player,data)
    return hiddenCase and data.to == hiddenActor and player == hiddenActor and data.card.name == hiddenCase.card
  end,
  on_trigger=function(self,event,target,player,data)
    hiddenResolutions = hiddenResolutions + 1
    fk.qInfo("[TQS_QA_SKILL_PARITY] trace CardEffecting " .. hiddenResolutions)
    return false
  end,
})
-- Observe successful damage rather than HP deltas, since general removal can change max HP.
director:addEffect(fk.Damaged, {
  global=true, priority=1000,
  can_trigger=function(self,event,target,player,data)
    return hiddenCase and target == hiddenActor and player == target and data.card and data.card.name == hiddenCase.card
  end,
  on_trigger=function(self,event,target,player,data)
    hiddenDamage = hiddenDamage + data.damage
    fk.qInfo("[TQS_QA_SKILL_PARITY] trace Damaged total=" .. hiddenDamage)
    return false
  end,
})
director:addEffect(fk.TargetConfirmed, {
  global=true, priority=1000,
  can_trigger=function(self,event,target,player,data)
    return activeMode and target == player and player == player.room.players[2] and data.card.name == 'fire_attack'
  end,
  on_trigger=function()
    tlConfirmed = tlConfirmed + 1
    fk.qInfo('[TQS_QA_SKILL_PARITY] trace TL TargetConfirmed '..tlConfirmed)
    return false
  end,
})
director:addEffect(fk.CardEffecting, {
  global=true, priority=1000,
  can_trigger=function(self,event,target,player,data)
    return activeMode and data.to == player and player == player.room.players[2] and data.card.name == 'fire_attack'
  end,
  on_trigger=function()
    tlResolutions = tlResolutions + 1
    fk.qInfo('[TQS_QA_SKILL_PARITY] trace TL CardEffecting '..tlResolutions)
    return false
  end,
})
local function runLiaoye(room, owner, chooser, other)
  room:changeHero(owner, 'heg__jiananfeng', false, false, false, false, false)
  room:setPlayerMark(owner, '__heg_general', 'heg__jiananfeng')
  check(owner:hasSkill('heg__liaoye'), 'Liêu Dã acquired from Giả Nam Phong')
  for _, case in ipairs({
    {name = 'chosen', chooserHp = 10, otherHp = 9},
    {name = 'unchosen', chooserHp = 9, otherHp = 10},
    {name = 'empty', chooserHp = 9, otherHp = 9},
    {name = 'no-reply'},
  }) do
    for _, p in ipairs(room.players) do
      room:setPlayerProperty(p, 'maxHp', 10)
      room:setPlayerProperty(p, 'hp', 10)
      room:setPlayerProperty(p, 'shield', 0)
    end
    owner:setSkillUseHistory('heg__liaoye', 0, Player.HistoryPhase)
    local request = Request:new(owner, 'PlayCard')
    local reply = request:getResult(owner)
    check(type(reply) == 'table' and reply.card.skill == 'heg__liaoye'
      and #reply.targets == 1 and reply.targets[1] == chooser.id, 'Liêu Dã PlayCard ' .. case.name)
    room:handleUseCardReply(owner, reply)
    local validHp = chooser.hp == case.chooserHp and other.hp == case.otherHp
    if case.name == 'no-reply' then
      validHp = (chooser.hp == 9 and other.hp == 10) or (chooser.hp == 10 and other.hp == 9)
    end
    check(owner.hp == 10 and validHp, 'Liêu Dã HP ' .. case.name)
  end
end

local function runYingshis(room, owner, buddy, outsider)
  check(Fk.skills.yingshis ~= nil, 'OL Yingshis registered')
  for _, p in ipairs({buddy, outsider}) do
    if p:isBuddy(owner) then p:removeBuddy(owner) end
    check(not p:isBuddy(owner), 'initial non-buddy')
  end
  room:setPlayerProperty(owner, 'maxHp', 3)
  room:handleAddLoseSkills(owner, 'yingshis', nil, false, true)
  check(owner:hasSkill('yingshis') and owner:getMark('@[yingshis]') == 1, 'actual acquire callback')
  check(#room.draw_pile >= 4, 'draw pile sufficient')
  buddy:addBuddy(owner)
  check(buddy:isBuddy(owner) and not outsider:isBuddy(owner), 'actual buddy audience')
  owner:drawCards(1, 'tqs_qa_yingshis')
  local function gate(holder, name)
    local request = Request:new(holder, 'AskForSkillInvoke')
    request.timeout = 30
    request.receive_decode = false
    request:setData(holder, {name, 'Yingshis QA readiness'})
    check(request:getResult(holder) ~= '', 'Yingshis gate reply')
  end
  gate(buddy, 'tqs_qa_yingshis_reconnect_gate')
  gate(owner, 'tqs_qa_yingshis_reconnect_gate')
  owner:control(outsider)
  check(owner:isControlling(outsider), 'Yingshis control acquired')
  gate(outsider, 'tqs_qa_yingshis_control_gate')
  owner:uncontrol(outsider)
  check(not owner:isControlling(outsider), 'Yingshis control released')
  gate(owner, 'tqs_qa_yingshis_return_gate')
  buddy:removeBuddy(owner)
  room:setPlayerProperty(owner, 'phase', Player.NotActive)
  room:setPlayerProperty(owner, 'phase', Player.Play)
  room:handleAddLoseSkills(owner, '-yingshis', nil, false, true)
  check(not owner:hasSkill('yingshis') and owner:getMark('@[yingshis]') == 0, 'actual lose callback')
end

-- Exercise the pinned TargetConfirmed producer through a physical PlayCard
-- request and the skill's own invoke/choice requests. The QA package never
-- writes the mark under test.
local function runZhenteMark(room, source, target)
  room:handleAddLoseSkills(target, 'ty_heg__zhente', nil, false, true)
  check(target:hasSkill('ty_heg__zhente'), 'Zhente acquired')
  local id = give(room, source, function(c)
    return c.name == 'slash' and c.color == Card.Black
  end)
  local request = Request:new(source, 'PlayCard')
  request.timeout = 12
  local reply = request:getResult(source)
  check(type(reply) == 'table' and reply.card == id and #reply.targets == 1
    and reply.targets[1] == target.id, 'Zhente physical PlayCard')
  local use = room:handleUseCardReply(source, reply)
  check(type(use) == 'table', 'Zhente PlayCard dispatch')
  use.extraUse = true
  room:useCard(use)
  local mark = source:getTableMark('@ty_heg__zhente-turn')
  check(#mark == 1 and mark[1] == 'black', 'Zhente actual producer color list')
  local black = Fk:cloneCard('slash', Card.Spade, 7)
  local red = Fk:cloneCard('slash', Card.Heart, 7)
  check(source:prohibitUse(black) and not source:prohibitUse(red), 'Zhente color-specific prohibition')
  local gate = Request:new(target, 'AskForSkillInvoke')
  gate.timeout = 30
  gate.receive_decode = false
  gate:setData(target, {'tqs_qa_zhente_mark_gate', 'snapshot readiness'})
  check(gate:getResult(target) ~= '', 'Zhente snapshot gate reply')
  room:clearHistory(Player.HistoryTurn)
  check(source:getMark('@ty_heg__zhente-turn') == 0 and not source:prohibitUse(black), 'Zhente turn history expiry')
end

local function runChenglueMark(room, target, holder)
  room:setPlayerProperty(target, 'kingdom', 'wei')
  room:setPlayerProperty(holder, 'kingdom', 'wei')
  room:handleAddLoseSkills(holder, 'ol_heg__chenglue', nil, false, true)
  check(holder:hasSkill('ol_heg__chenglue'), 'Chenglue acquired')
  local cost = give(room, holder, function(c) return c.suit == Card.Club end)
  local spade = give(room, target, function(c) return c.suit == Card.Spade end)
  local heart = give(room, target, function(c) return c.suit == Card.Heart end)
  room.logic:trigger(fk.EventPhaseStart, target, {who = target, phase = Player.Play})
  local mark = target:getTableMark('@ol_heg__chenglue-turn')
  check(#mark == 2 and mark[1] == 'log_spade' and mark[2] == 'log_heart', 'Chenglue actual producer suits')
  check(room:getCardArea(cost) == Card.DrawPile and room.draw_pile[1] == cost, 'Chenglue actual cost on top')
  check(room:getCardArea(spade) == Card.DiscardPile and room:getCardArea(heart) == Card.DiscardPile, 'Chenglue actual discard')
  local gate = Request:new(holder, 'AskForSkillInvoke')
  gate.timeout = 30
  gate.receive_decode = false
  gate:setData(holder, {'tqs_qa_chenglue_mark_gate', 'snapshot readiness'})
  check(gate:getResult(holder) ~= '', 'Chenglue snapshot gate reply')
  room:clearHistory(Player.HistoryTurn)
  check(target:getMark('@ol_heg__chenglue-turn') == 0, 'Chenglue turn history expiry')
end

local function runTieqiMark(room, target, holder)
  room:setPlayerProperty(target, 'general', 'hs__guojia')
  room:setPlayerProperty(target, 'deputyGeneral', 'anjiang')
  room:handleAddLoseSkills(target, 'hs__yiji', nil, false, true)
  room:handleAddLoseSkills(holder, 'hs__tieqi', nil, false, true)
  check(target:hasSkill('hs__yiji') and holder:hasSkill('hs__tieqi'), 'Tieqi initial skills')
  room:setCurrent(holder)
  room:setPlayerProperty(target, 'phase', Player.NotActive)
  room:setPlayerProperty(holder, 'phase', Player.Play)
  local id = give(room, holder, function(c) return c.name == 'slash' end)
  local request = Request:new(holder, 'PlayCard')
  request.timeout = 12
  local reply = request:getResult(holder)
  check(type(reply) == 'table' and reply.card == id and #reply.targets == 1
    and reply.targets[1] == target.id, 'Tieqi physical PlayCard')
  local use = room:handleUseCardReply(holder, reply)
  check(type(use) == 'table', 'Tieqi PlayCard dispatch')
  use.extraUse = true
  room:useCard(use)
  local mark = target:getTableMark('@hs__tieqi-turn')
  check(#mark == 1 and mark[1] == 'hs__guojia', 'Tieqi actual producer general')
  check(table.contains(target:getTableMark('_hs__tieqi-turn'), 'hs__yiji')
    and not target:hasSkill('hs__yiji') and target:hasSkill('hs__yiji', true), 'Tieqi actual invalidity')
  local gate = Request:new(holder, 'AskForSkillInvoke')
  gate.timeout = 30
  gate.receive_decode = false
  gate:setData(holder, {'tqs_qa_tieqi_mark_gate', 'snapshot readiness'})
  check(gate:getResult(holder) ~= '', 'Tieqi snapshot gate reply')
  room:clearHistory(Player.HistoryTurn)
  check(target:getMark('@hs__tieqi-turn') == 0 and target:getMark('_hs__tieqi-turn') == 0
    and target:hasSkill('hs__yiji'), 'Tieqi turn history expiry')
end

local function runDuanchangMark(room, killer, victim, outsider)
  check(killer.general == 'anjiang' and killer.deputyGeneral == 'anjiang', 'Duanchang hidden slots')
  room:setPlayerMark(killer, '__heg_general', 'hs__guojia')
  room:setPlayerMark(killer, '__heg_deputy', 'hs__xiahoudun')
  room:setPlayerMark(killer, '__heg_wild', 0)
  room:setPlayerMark(killer, '__heg_kingdom', 'wei')
  room:setPlayerMark(killer, '__heg_init_kingdom', 'wei')
  room:setPlayerProperty(killer, 'kingdom', 'unknown')
  for _, general in ipairs({'hs__guojia', 'hs__xiahoudun'}) do
    for _, name in ipairs(Fk.generals[general]:getSkillNameList(true)) do
      room:addFakeSkill(killer, name)
    end
  end
  room:addFakeSkill(killer, 'reveal_skill&')
  room:setPlayerProperty(victim, 'general', 'hs__caiwenji')
  room:setPlayerProperty(victim, 'deputyGeneral', 'hs__huatuo')
  room:setPlayerProperty(victim, 'kingdom', 'qun')
  room:handleAddLoseSkills(victim, 'hs__duanchang', nil, false, true)
  room:setPlayerProperty(outsider, 'general', 'hs__zhangfei')
  room:setPlayerProperty(outsider, 'deputyGeneral', 'hs__guanyu')
  room:setPlayerProperty(outsider, 'kingdom', 'shu')
  check(killer:isFakeSkill('hs__yiji') and killer:isFakeSkill('tiandu') and victim:hasSkill('hs__duanchang'), 'Duanchang initial skills')
  room:setPlayerMark(killer, 'tqs_qa_duanchang_phase', 1)
  room:killPlayer({who = victim, killer = killer})
  check(victim.dead and not killer.dead and not outsider.dead, 'Duanchang actual death')
  local mark = killer:getTableMark('@hs__duanchang')
  local private = killer:getTableMark('_hs__duanchang_anjiang')
  check(#mark == 1 and mark[1] == 'mainGeneral' and #private == 1 and private[1] == 'hs__guojia', 'Duanchang actual hidden producer')
  check(killer.general == 'anjiang' and killer.deputyGeneral == 'anjiang'
    and not killer:isFakeSkill('hs__yiji') and not killer:isFakeSkill('tiandu'), 'Duanchang hidden skill loss')
  local gate = Request:new(outsider, 'AskForSkillInvoke')
  gate.timeout = 30
  gate.receive_decode = false
  gate:setData(outsider, {'tqs_qa_duanchang_mark_gate', 'snapshot readiness'})
  check(gate:getResult(outsider) ~= '', 'Duanchang snapshot gate reply')
  killer:revealGeneral(false, true)
  check(killer.general == 'hs__guojia' and killer.deputyGeneral == 'anjiang'
    and not killer:hasSkill('hs__yiji', true) and not killer:hasSkill('tiandu', true), 'Duanchang skill loss after reveal')
  check(killer:getTableMark('@hs__duanchang')[1] == 'mainGeneral', 'Duanchang persistent public mark')
  room:setPlayerMark(killer, 'tqs_qa_duanchang_phase', 2)
end

local function runJiananMark(room, target, lord)
  room:setPlayerProperty(target, 'general', 'hs__guojia')
  room:setPlayerProperty(target, 'deputyGeneral', 'anjiang')
  room:setPlayerProperty(target, 'kingdom', 'wei')
  room:setPlayerProperty(lord, 'general', 'ld__lordcaocao')
  room:setPlayerProperty(lord, 'kingdom', 'wei')
  room:handleAddLoseSkills(lord, 'jianan', nil, false, true)
  local skill = 'jianan__ld__jieyue'
  check(lord:hasSkill('jianan') and not target:hasSkill(skill, true), 'Jianan initial skills')
  local cost = give(room, target, function(c) return c.name == 'slash' end)
  room:setPlayerProperty(target, 'phase', Player.Start)
  room.logic:trigger(fk.EventPhaseStart, target, {who = target, phase = Player.Start})
  local mark = target:getTableMark('@jianan_skills')
  check(#mark == 1 and mark[1] == skill and target:hasSkill(skill), 'Jianan actual skill gain')
  check(room:getCardArea(cost) == Card.DiscardPile, 'Jianan actual discard')
  check(table.contains(target:getTableMark(MarkEnum.RevealProhibited), 'd'), 'Jianan deputy reveal prohibited')
  local gate = Request:new(lord, 'AskForSkillInvoke')
  gate.timeout = 30
  gate.receive_decode = false
  gate:setData(lord, {'tqs_qa_jianan_mark_gate', 'snapshot readiness'})
  check(gate:getResult(lord) ~= '', 'Jianan snapshot gate reply')
  room:setCurrent(lord)
  room.logic:trigger(fk.TurnStart, lord, {who = lord})
  check(target:getMark('@jianan_skills') == 0 and target:getMark(MarkEnum.RevealProhibited) == 0
    and not target:hasSkill(skill, true), 'Jianan actual lord turn expiry')
end

local function runXuanhuoMark(room, target, holder, outsider, revealConflict)
  room:setPlayerProperty(target, 'general', 'hs__liubei')
  room:setPlayerProperty(target, 'kingdom', 'shu')
  room:setPlayerProperty(holder, 'general', 'ld__fazheng')
  room:setPlayerProperty(holder, 'kingdom', 'shu')
  room:setPlayerProperty(outsider, 'general', 'hs__guojia')
  room:setPlayerProperty(outsider, 'kingdom', 'wei')
  room:handleAddLoseSkills(holder, 'ld__xuanhuo', nil, false, true)
  local attached = 'ld__xuanhuo_other&'
  local skill = 'xuanhuo__hs__tieqi'
  check(holder:hasShownSkill('ld__xuanhuo') and target:hasSkill(attached)
    and not outsider:hasSkill(attached) and not holder:hasSkill(attached), 'Xuanhuo immediate ally attachment')
  room:changeKingdom(outsider, 'shu', false)
  room:handleAddLoseSkills(outsider, 'ld__xuanhuo', nil, false, true)
  check(target:hasSkill(attached) and holder:hasSkill(attached) and outsider:hasSkill(attached),
    'Xuanhuo two same-faction holders confer attachment to each other')
  room:handleAddLoseSkills(outsider, '-ld__xuanhuo', nil, false, true)
  check(target:hasSkill(attached) and outsider:hasSkill(attached) and not holder:hasSkill(attached),
    'Xuanhuo first loss preserves remaining holder attachments')
  room:changeKingdom(outsider, 'wei', false)
  check(not outsider:hasSkill(attached), 'Xuanhuo faction change revokes attachment')
  room:setCurrent(target)
  room:setPlayerProperty(target, 'phase', Player.Play)
  local first = give(room, target, function(c) return c.name == 'slash' end)
  local second = give(room, target, function(c) return c.name == 'peach' end)
  local third = give(room, target, function(c) return c.name == 'jink' end)
  local hand = target:getCardIds('h')
  check(#hand == 3 and hand[1] == first and hand[2] == second and hand[3] == third, 'Xuanhuo fixed hand')
  local request = Request:new(target, 'PlayCard')
  request.timeout = 12
  local reply = request:getResult(target)
  check(type(reply) == 'table' and type(reply.card) == 'table' and reply.card.skill == attached
    and #reply.card.subcards == 1 and reply.card.subcards[1] == first and #reply.targets == 0, 'Xuanhuo active PlayCard reply')
  room:handleUseCardReply(target, reply)
  local mark = target:getTableMark('@ld__xuanhuo_skills-turn')
  check(#mark == 1 and mark[1] == skill and target:hasSkill(skill), 'Xuanhuo actual skill gain')
  check(table.contains(holder:getCardIds('h'), first) and room:getCardArea(second) == Card.DiscardPile
    and table.contains(target:getCardIds('h'), third), 'Xuanhuo actual give and selected discard')
  check(target:usedSkillTimes(attached, Player.HistoryPhase) == 1, 'Xuanhuo once per phase history')
  local gate = Request:new(holder, 'AskForSkillInvoke')
  gate.timeout = 30
  gate.receive_decode = false
  gate:setData(holder, {'tqs_qa_xuanhuo_mark_gate', 'snapshot readiness'})
  check(gate:getResult(holder) ~= '', 'Xuanhuo snapshot gate reply')
  if revealConflict then
    room:setPlayerProperty(outsider, 'deputyGeneral', 'hs__machao')
    room:handleAddLoseSkills(outsider, 'hs__tieqi', nil, false, true)
    check(outsider:hasShownSkill('hs__tieqi'), 'Xuanhuo revealed deputy has Tieqi')
    room.logic:trigger(fk.GeneralRevealed, outsider, {'hs__machao'})
    check(target:getMark('@ld__xuanhuo_skills-turn') == 0 and not target:hasSkill(skill, true),
      'Xuanhuo actual reveal conflict revokes borrowed skill')
  else
    room:setPlayerProperty(target, 'phase', Player.Finish)
    room.logic:trigger(fk.EventPhaseStart, target, {who = target, phase = Player.Finish})
    check(target:getMark('@ld__xuanhuo_skills-turn') == 0 and not target:hasSkill(skill, true), 'Xuanhuo finish phase expiry')
  end
  room:handleAddLoseSkills(holder, '-ld__xuanhuo', nil, false, true)
  check(not target:hasSkill(attached) and not outsider:hasSkill(attached) and not holder:hasSkill(attached),
    'Xuanhuo last loss removes all attachments')
end

local function runXiongnveMark(room, owner, target, victim)
  room:setPlayerProperty(owner, 'general', 'ld__sunchen')
  room:setPlayerProperty(owner, 'deputyGeneral', 'hs__zhangfei')
  room:setPlayerProperty(owner, 'kingdom', 'wild')
  room:setPlayerProperty(target, 'general', 'hs__caocao')
  room:setPlayerProperty(target, 'kingdom', 'wei')
  room:setPlayerProperty(victim, 'general', 'hs__guojia')
  room:setPlayerProperty(victim, 'deputyGeneral', 'hs__xiahoudun')
  room:setPlayerProperty(victim, 'kingdom', 'wei')
  room:handleAddLoseSkills(owner, 'shilus|xiongnve', nil, false, true)
  check(owner:hasSkill('shilus') and owner:hasSkill('xiongnve'), 'Xiongnve initial skills')
  room:killPlayer({who = victim})
  check(victim.dead and not target.dead and not owner.dead, 'Shilus actual death')
  local massacre = owner:getTableMark('@&massacre')
  check(#massacre == 2 and massacre[1] == 'hs__guojia' and massacre[2] == 'hs__xiahoudun', 'Shilus actual massacre acquisition')
  local initialHand = #owner:getCardIds('h')
  room:setPlayerProperty(owner, 'phase', Player.Start)
  room.logic:trigger(fk.EventPhaseStart, owner, {who = owner, phase = Player.Start})
  local mark = owner:getTableMark('@xiongnve-turn')
  massacre = owner:getTableMark('@&massacre')
  check(#mark == 1 and mark[1] == 'wei' and #massacre == 1 and massacre[1] == 'hs__xiahoudun', 'Xiongnve actual mark and massacre consumption')
  check(owner.deputyGeneral == 'hs__guojia' and owner:getMark('__heg_deputy') == 'hs__guojia', 'Xiongnve actual deputy replacement')
  check(#owner:getCardIds('h') == initialHand + 2, 'Xiongnve actual draw two')
  local hp = target.hp
  room:damage({from = owner, to = target, damage = 1, skillName = 'tqs_qa'})
  check(target.hp == hp - 2, 'Xiongnve matching kingdom damage bonus')
  room:setPlayerProperty(target, 'kingdom', 'shu')
  hp = target.hp
  room:damage({from = owner, to = target, damage = 1, skillName = 'tqs_qa'})
  check(target.hp == hp - 1, 'Xiongnve nonmatching kingdom no bonus')
  room:setPlayerProperty(target, 'kingdom', 'wei')
  local gate = Request:new(target, 'AskForSkillInvoke')
  gate.timeout = 30
  gate.receive_decode = false
  gate:setData(target, {'tqs_qa_xiongnve_mark_gate', 'snapshot readiness'})
  check(gate:getResult(target) ~= '', 'Xiongnve snapshot gate reply')
  room:clearHistory(Player.HistoryTurn)
  check(owner:getMark('@xiongnve-turn') == 0, 'Xiongnve turn history expiry')
  hp = target.hp
  room:damage({from = owner, to = target, damage = 1, skillName = 'tqs_qa'})
  check(target.hp == hp - 1, 'Xiongnve no damage bonus after expiry')
  room:handleAddLoseSkills(owner, '-shilus', nil, false, true)
  check(owner:getMark('@&massacre') == 0, 'Shilus massacre cleanup on loss')
end

local function runJiancaiMark(room, owner, ally, outsider)
  local utility = require 'packages.utility.utility'
  local skill, key = 'm_heg__jiancai', '@[private]&m_heg__jiancai'
  room:setPlayerProperty(owner, 'general', 'hs__zhaoyun')
  room:setPlayerProperty(owner, 'deputyGeneral', 'm_heg__xushu')
  room:setPlayerProperty(owner, 'kingdom', 'shu')
  room:setPlayerMark(owner, '__heg_deputy', 'm_heg__xushu')
  room:setPlayerMark(owner, '__heg_kingdom', 'shu')
  room:setPlayerProperty(ally, 'kingdom', 'shu')
  room:setPlayerProperty(outsider, 'kingdom', 'wei')
  room:handleAddLoseSkills(owner, skill, nil, false, true)
  check(owner:hasSkill(skill) and room:getBanner('RoundCount') == 1, 'Jiancai initial skill and round')
  room.logic:trigger(fk.GeneralRevealed, owner, {'m_heg__xushu'})
  local first = table.simpleClone(utility.getPrivateMark(owner, '&m_heg__jiancai'))
  check(#first == 3 and table.every(first, function(g)
    return table.contains(room.general_pile, g) and Fk.generals[g]:hasKingdom('shu')
  end), 'Jiancai reveal learns three available Shu generals')
  local removed = room:findGenerals(function(g) return g == first[1] end, 1)
  check(#removed == 1, 'Jiancai one known general leaves pool')
  room:setBanner('RoundCount', 2)
  room.logic:trigger(fk.RoundStart, owner, {})
  local second = utility.getPrivateMark(owner, '&m_heg__jiancai')
  check(#second == 6 and not table.contains(second, first[1])
    and table.contains(second, first[2]) and table.contains(second, first[3])
    and table.every(second, function(g)
      return table.contains(room.general_pile, g) and Fk.generals[g]:hasKingdom('shu')
    end), 'Jiancai round two prunes and replenishes six')
  local gate = Request:new(ally, 'AskForSkillInvoke')
  gate.timeout = 30
  gate.receive_decode = false
  gate:setData(ally, {'tqs_qa_jiancai_mark_gate', 'snapshot readiness'})
  check(gate:getResult(ally) ~= '', 'Jiancai snapshot gate reply')
  local oldHp = ally.hp
  room:damage({from = outsider, to = ally, damage = oldHp + ally.shield, skillName = 'tqs_qa'})
  check(ally.hp == oldHp and not ally.dead, 'Jiancai prevents actual lethal allied damage')
  check(owner.deputyGeneral ~= 'm_heg__xushu' and owner:getMark('__heg_deputy') == owner.deputyGeneral
    and Fk.generals[owner.deputyGeneral]:hasKingdom('shu'), 'Jiancai actual deputy replacement')
  check(not owner:hasSkill(skill, true) and owner:getMark(key) == 0, 'Jiancai private mark cleanup on skill loss')
  room:returnToGeneralPile(removed)
end

local function runYiguiMark(room, owner, target, outsider)
  local utility = require 'packages.utility.utility'
  local key, skill = '@[private]&ld__hun', 'ld__yigui'
  room:setPlayerProperty(owner, 'general', 'ld__zuoci')
  room:setPlayerProperty(owner, 'kingdom', 'qun')
  room:setPlayerProperty(owner, 'maxHp', 10)
  room:setPlayerProperty(owner, 'hp', 10)
  room:setPlayerProperty(owner, 'shield', 0)
  room:setPlayerProperty(target, 'kingdom', 'wei')
  room:setPlayerProperty(outsider, 'kingdom', 'shu')
  room:handleAddLoseSkills(owner, 'ld__yigui|ld__jihun', nil, false, true)
  check(owner:hasSkill(skill) and owner:hasSkill('ld__jihun'), 'Yigui initial skills')
  local soul = table.find(room.general_pile, function(name)
    return table.contains({'wei', 'shu', 'wu', 'qun'}, Fk.generals[name].kingdom)
  end)
  local rescueSoul = table.find(room.general_pile, function(name)
    return name ~= soul and table.contains({'wei', 'shu', 'wu'}, Fk.generals[name].kingdom)
  end)
  check(soul ~= nil and rescueSoul ~= nil, 'Yigui known kingdom soul available')
  room:setPlayerProperty(target, 'kingdom', Fk.generals[soul].kingdom)
  table.removeOne(room.general_pile, soul)
  table.removeOne(room.general_pile, rescueSoul)
  table.insert(room.general_pile, 1, rescueSoul)
  table.insert(room.general_pile, 1, soul)
  room.logic:trigger(fk.GeneralRevealed, owner, {'ld__zuoci'})
  local first = table.simpleClone(utility.getPrivateMark(owner, '&ld__hun'))
  check(#first == 2 and first[1] == soul and first[2] == rescueSoul and owner:getMark('ld__yigui_show') == 1,
    'Yigui reveal obtains two actual souls')
  local templates = owner:getTableMark('ld__yigui_cards')
  local slash = table.find(templates, function(id) return Fk:getCardById(id).name == 'slash' end)
  check(slash and slash <= -2 and room:getCardArea(slash) == Card.Void, 'Yigui real printed template')
  room:damage({from = outsider, to = owner, damage = 1, skillName = 'tqs_qa'})
  local acquired = table.simpleClone(utility.getPrivateMark(owner, '&ld__hun'))
  check(#acquired == 3 and acquired[1] == first[1] and acquired[2] == first[2], 'Jihun actual damage acquires soul')
  local request = Request:new(owner, 'PlayCard')
  request.timeout = 15
  local reply = request:getResult(owner)
  check(type(reply) == 'table' and type(reply.card) == 'table' and reply.card.skill == skill
    and #reply.card.subcards == 1 and reply.card.subcards[1] == slash and reply.interaction_data == soul
    and #reply.targets == 1 and reply.targets[1] == target.id, 'Yigui physical template and soul reply')
  local hp = target.hp
  room:handleUseCardReply(owner, reply)
  local remaining = table.simpleClone(utility.getPrivateMark(owner, '&ld__hun'))
  check(#remaining == 2 and remaining[1] == acquired[2] and remaining[2] == acquired[3]
    and table.contains(room.general_pile, soul), 'Yigui actual soul consumed')
  check(target.hp == hp - 1, 'Yigui actual Slash damage')
  check(table.contains(owner:getTableMark('@$ld__yigui-turn'), 'slash') and
    table.contains(owner:getTableMark('ld__yigui_useds-turn'), 'slash'), 'Yigui public and internal use history')
  room:setPlayerProperty(outsider, 'kingdom', Fk.generals[rescueSoul].kingdom)
  local function checkSlashVariants(allowed)
    local viewAs = Fk.skills[skill]
    local previous = viewAs.interaction.data
    viewAs.interaction.data = rescueSoul
    room:setPlayerMark(owner, 'ld__yigui_extra_data', {bypass_times = true, bypass_distances = true})
    for _, name in ipairs({'slash', 'fire__slash', 'thunder__slash'}) do
      local id = table.find(templates, function(cid) return Fk:getCardById(cid).name == name end)
      check(id and Fk:getCardById(id).trueName == 'slash', 'Yigui native Slash variant template ' .. name)
      check(not not viewAs:cardFilter(owner, id, {}, {}) == allowed,
        'Yigui native trueName ' .. (allowed and 'available after expiry ' or 'blocked in same turn ') .. name)
    end
    room:setPlayerMark(owner, 'ld__yigui_extra_data', 0)
    viewAs.interaction.data = previous
  end
  checkSlashVariants(false)
  local gate = Request:new(target, 'AskForSkillInvoke')
  gate.timeout = 30
  gate.receive_decode = false
  gate:setData(target, {'tqs_qa_yigui_mark_gate', 'snapshot readiness'})
  check(gate:getResult(target) ~= '', 'Yigui snapshot gate reply')
  room:clearHistory(Player.HistoryTurn)
  check(owner:getMark('@$ld__yigui-turn') == 0 and owner:getMark('ld__yigui_useds-turn') == 0,
    'Yigui turn history expiry')
  checkSlashVariants(true)
  room:setPlayerProperty(outsider, 'maxHp', 10)
  room:setPlayerProperty(outsider, 'hp', 1)
  room:setPlayerProperty(outsider, 'shield', 0)
  room:damage({from = target, to = outsider, damage = 1, skillName = 'tqs_qa'})
  check(not outsider.dead and outsider.hp == 1, 'Yigui actual dying rescue via fixed Peach')
  local afterRescue = table.simpleClone(utility.getPrivateMark(owner, '&ld__hun'))
  check(#afterRescue == 2 and afterRescue[1] == remaining[2] and
    not table.contains(room.general_pile, afterRescue[2]) and
    (table.contains(room.general_pile, rescueSoul) ~= table.contains(afterRescue, rescueSoul)),
    'Jihun actual different-kingdom AfterDying replenishes soul')
  check(table.contains(owner:getTableMark('@$ld__yigui-turn'), 'peach') and
    table.contains(owner:getTableMark('ld__yigui_useds-turn'), 'peach'), 'Yigui Peach use history')
  local response = room:askToResponse(owner, {skill_name = 'tqs_qa', pattern = 'slash',
    prompt = 'tqs_qa_yigui_response'})
  check(response == nil and #utility.getPrivateMark(owner, '&ld__hun') == #afterRescue,
    'Yigui cannot supply a response card')
  room:clearHistory(Player.HistoryTurn)
  check(owner:getMark('@$ld__yigui-turn') == 0 and owner:getMark('ld__yigui_useds-turn') == 0,
    'Yigui Peach history expiry')
  room:handleAddLoseSkills(owner, '-ld__yigui', nil, false, true)
  check(not owner:hasSkill(skill, true, true), 'Yigui actual skill loss')
  check(owner:getMark(key) == 0, 'Yigui skill loss clears private mark')
  check(#afterRescue == 2 and table.every(afterRescue, function(name)
    return #table.filter(room.general_pile, function(g) return g == name end) == 1
  end), 'Yigui skill loss returns both remaining souls once')
end

-- Exercise the pinned producers and their normal removal effects on the same room.
local function runSpecialPiles(room, source, target, third)
  room:setPlayerProperty(target, 'hp', 2)
  room:setPlayerProperty(source, 'kingdom', 'wei')
  room:setPlayerProperty(target, 'kingdom', 'shu')
  room:setPlayerProperty(third, 'kingdom', 'wu')
  room:handleAddLoseSkills(source, 'yicheng', nil, false, true)
  local function play(name, to)
    local id = give(room, source, function(c) return c.name == name end)
    local request = Request:new(source, 'PlayCard')
    request.timeout = 12
    local reply = request:getResult(source)
    check(type(reply) == 'table' and reply.card == id and #reply.targets == 1
      and reply.targets[1] == to.id, 'pile physical PlayCard '..name)
    local use = room:handleUseCardReply(source, reply)
    check(type(use) == 'table', 'pile PlayCard dispatch '..name)
    use.extraUse = true
    room:useCard(use)
    return id
  end
  local first = give(room, target, function(c) return c.name == 'peach' end)
  local second = give(room, target, function(c) return c.name == 'slash' end)
  local extra = give(room, target, function(c) return c.name == 'duel' end)
  local initial = {first, second, extra}
  play('slash', target)
  local yicheng = table.simpleClone(target:getPile('heg__yicheng'))
  check(#yicheng == 2 and yicheng[1] ~= yicheng[2]
    and table.every(yicheng, function(id) return table.contains(initial, id) end)
    and target.hp == 1, 'Yicheng actual Slash and pile')
  local remaining = table.filter(initial, function(id) return not table.contains(yicheng, id) end)
  check(#remaining == 1 and table.contains(target:getCardIds('h'), remaining[1]), 'Yicheng unselected card stays in hand')
  room:throwCard(remaining, 'tqs_qa', target, target)
  room:handleAddLoseSkills(target, 'hs__kongcheng', nil, false, true)
  local gift = give(room, source, function(c) return c.name == 'peach' end)
  room:moveCardTo(gift, Card.PlayerHand, target, fk.ReasonGive, 'tqs_qa', nil, false, source)
  check(target:isKongcheng() and #target:getPile('zither') == 1
    and target:getPile('zither')[1] == gift, 'Kongcheng actual gift redirected')
  room:handleAddLoseSkills(third, 'm_heg__qianxun', nil, false, true)
  local hp = third.hp
  local duel = play('duel', third)
  check(third.hp == hp and #third:getPile('$m_heg__qianxun') == 1
    and third:getPile('$m_heg__qianxun')[1] == duel, 'Qianxun actual sole target cancellation')
  local chainedBefore = third.chained
  local chain1 = play('iron_chain', third)
  local chain2 = play('iron_chain', third)
  local jie = table.simpleClone(third:getPile('$m_heg__qianxun'))
  check(#jie == 3 and table.contains(jie, duel) and table.contains(jie, chain1)
    and table.contains(jie, chain2) and third.chained == chainedBefore, 'Qianxun three Jie and cancels both chains')
  local fourth = play('iron_chain', third)
  check(#third:getPile('$m_heg__qianxun') == 3 and room:getCardArea(fourth) == Card.DiscardPile
    and third.chained ~= chainedBefore, 'Qianxun full pile permits fourth trick effect')
  local gate = Request:new(source, 'AskForSkillInvoke')
  gate.timeout = 30
  gate.receive_decode = false
  gate:setData(source, {'tqs_qa_special_piles_gate', 'snapshot readiness'})
  check(gate:getResult(source) ~= '', 'special piles snapshot gate reply')
  room.logic:trigger(fk.TurnEnd, source, {who = source})
  check(#target:getPile('heg__yicheng') == 0 and table.every(yicheng, function(id)
    return table.contains(target:getCardIds('h'), id)
  end), 'Yicheng actual TurnEnd return')
  check(#third:getPile('$m_heg__qianxun') == 3 and table.every(jie, function(id)
    return table.contains(third:getPile('$m_heg__qianxun'), id)
  end),
    'Qianxun retains Jie across TurnEnd')
  room:setPlayerProperty(target, 'phase', Player.Draw)
  room.logic:trigger(fk.EventPhaseStart, target, {who = target, phase = Player.Draw})
  check(#target:getPile('zither') == 0 and room:getCardArea(gift) == Card.PlayerHand, 'Kongcheng actual Draw return')
  room:handleAddLoseSkills(third, 'm_heg__duoshi', nil, false, true)
  room:setPlayerProperty(source, 'phase', Player.NotActive)
  room:setPlayerProperty(source, 'maxHp', 10)
  room:setPlayerProperty(source, 'hp', 10)
  room:setPlayerProperty(source, 'shield', 0)
  room:setCurrent(third)
  room:setPlayerProperty(third, 'phase', Player.Play)
  local request = Request:new(third, 'PlayCard')
  request.timeout = 12
  local reply = request:getResult(third)
  check(type(reply) == 'table' and type(reply.card) == 'table' and reply.card.skill == 'm_heg__duoshi'
    and reply.interaction_data == 'fire__slash' and #reply.card.subcards == 3
    and table.every(jie, function(id) return table.contains(reply.card.subcards, id) end)
    and #reply.targets == 1 and reply.targets[1] == source.id, 'Duoshi actual three Jie reply')
  room:handleUseCardReply(third, reply)
  check(source.hp == 9 and #third:getPile('$m_heg__qianxun') == 0 and table.every(jie, function(id)
    return room:getCardArea(id) == Card.DiscardPile
  end) and third:usedSkillTimes('m_heg__duoshi', Player.HistoryPhase) == 1, 'Duoshi actual Fire Slash consumes three Jie')
end

local function runFormationPiles(room, source, farmer, sorcerer)
  room:setPlayerProperty(source, 'kingdom', 'wei')
  room:setPlayerProperty(farmer, 'kingdom', 'qun')
  room:setPlayerProperty(sorcerer, 'kingdom', 'qun')
  room:setPlayerProperty(farmer, 'maxHp', 10)
  room:setPlayerProperty(farmer, 'hp', 10)
  room:handleAddLoseSkills(farmer, 'ld__tuntian', nil, false, true)
  local function harvest(suit)
    local lost = give(room, farmer, function(c) return c.name == 'peach' end)
    local judge = table.find(room.draw_pile, function(id) return Fk:getCardById(id).suit == suit end)
    assert(judge, 'fixture judgement unavailable')
    table.removeOne(room.draw_pile, judge)
    table.insert(room.draw_pile, 1, judge)
    room:throwCard(lost, 'tqs_qa', farmer, farmer)
    return judge
  end
  local first = harvest(Card.Spade)
  local second = harvest(Card.Club)
  local heart = harvest(Card.Heart)
  check(#farmer:getPile('ld__dengai_field') == 2 and table.contains(farmer:getPile('ld__dengai_field'), first)
    and table.contains(farmer:getPile('ld__dengai_field'), second) and room:getCardArea(heart) == Card.DiscardPile,
    'Tuntian actual off-turn loss and nonheart judgement, heart excluded')
  room:handleAddLoseSkills(sorcerer, 'qianhuan', nil, false, true)
  local sorcery = {}
  for _, suit in ipairs({Card.Spade, Card.Heart}) do
    local id = give(room, sorcerer, function(c) return c.suit == suit end)
    room:damage{from=source, to=farmer, damage=1, skillName='tqs_qa'}
    table.insert(sorcery, id)
    check(#sorcerer:getPile('yuji_sorcery') == #sorcery and table.contains(sorcerer:getPile('yuji_sorcery'), id), 'Qianhuan actual allied damage and distinct suit')
  end
  local gate = Request:new(source, 'AskForSkillInvoke')
  gate.timeout = 30
  gate.receive_decode = false
  gate:setData(source, {'tqs_qa_special_piles_gate', 'snapshot readiness'})
  check(gate:getResult(source) ~= '', 'formation piles snapshot gate reply')
  local hp = farmer.hp
  local slash = give(room, source, function(c) return c.name == 'slash' end)
  local request = Request:new(source, 'PlayCard')
  request.timeout = 12
  local reply = request:getResult(source)
  check(type(reply) == 'table' and reply.card == slash and reply.targets[1] == farmer.id, 'Qianhuan physical Slash reply')
  local use = room:handleUseCardReply(source, reply)
  check(type(use) == 'table', 'Qianhuan Slash dispatch')
  use.extraUse = true
  room:useCard(use)
  check(farmer.hp == hp and #sorcerer:getPile('yuji_sorcery') == 1, 'Qianhuan actual sole target cancellation')
  local delayed = give(room, source, function(c) return c.name == 'indulgence' end)
  room:moveCardTo(delayed, Card.PlayerJudge, farmer, fk.ReasonJustMove, 'tqs_qa', nil, true, source)
  check(#sorcerer:getPile('yuji_sorcery') == 0 and room:getCardArea(delayed) == Card.DiscardPile
    and table.every(sorcery, function(id) return room:getCardArea(id) == Card.DiscardPile end), 'Qianhuan actual delayed trick move cancellation')
  room:handleAddLoseSkills(sorcerer, '-qianhuan', nil, false, true)
  room:handleAddLoseSkills(farmer, 'ld__jixi', nil, false, true)
  local gift = give(room, source, function(c) return c.name == 'peach' end)
  room:setPlayerProperty(source, 'phase', Player.NotActive)
  room:setCurrent(farmer)
  room:setPlayerProperty(farmer, 'phase', Player.Play)
  local jixi = Request:new(farmer, 'PlayCard')
  jixi.timeout = 12
  local choice = jixi:getResult(farmer)
  check(type(choice) == 'table' and type(choice.card) == 'table' and choice.card.skill == 'ld__jixi'
    and #choice.card.subcards == 1 and table.contains({first, second}, choice.card.subcards[1])
    and choice.targets[1] == source.id, 'Jixi actual field token reply')
  room:handleUseCardReply(farmer, choice)
  check(#farmer:getPile('ld__dengai_field') == 1 and room:getCardArea(choice.card.subcards[1]) == Card.DiscardPile
    and table.contains(farmer:getCardIds('h'), gift), 'Jixi actual Snatch consumes field and gains target card')
  local last = farmer:getPile('ld__dengai_field')[1]
  room:handleAddLoseSkills(farmer, 'ziliang', nil, false, true)
  room:damage{from=source, to=sorcerer, damage=1, skillName='tqs_qa'}
  check(#farmer:getPile('ld__dengai_field') == 0 and table.contains(sorcerer:getCardIds('h'), last), 'Ziliang actual allied damage and field gift')
end

local function runPowerPiles(room, source, lord, online)
  for _, p in ipairs(room.players) do
    room:setPlayerProperty(p, 'maxHp', 10)
    room:setPlayerProperty(p, 'hp', 10)
    room:setPlayerProperty(p, 'shield', 0)
  end
  local baseLimit = lord:getMaxCards() - lord.hp
  room:handleAddLoseSkills(lord, 'ld__quanji', nil, false, true)
  room:damage{from=source, to=lord, damage=1, skillName='tqs_qa'}
  room:damage{from=source, to=lord, damage=1, skillName='tqs_qa'}
  check(#lord:getPile('ld__zhonghui_power') == 1, 'lord Quanji damage received once per turn')
  room:damage{from=lord, to=source, damage=1, skillName='tqs_qa'}
  room:damage{from=lord, to=source, damage=1, skillName='tqs_qa'}
  check(#lord:getPile('ld__zhonghui_power') == 2 and lord:getMaxCards() == lord.hp + baseLimit + 2,
    'lord Quanji damage dealt once per turn and maxcards bonus')
  room:handleAddLoseSkills(online, 'ol_heg__quanji', nil, false, true)
  for i = 1, 2 do
    room:damage{from=source, to=online, damage=1, skillName='tqs_qa'}
    check(#online:getPile('ol_heg__zhonghui_quan') == i, 'online Quanji actual damage accumulation')
  end
  room:handleAddLoseSkills(lord, 'hs__buqu', nil, false, true)
  room:setPlayerProperty(lord, 'hp', 1)
  for _, rank in ipairs({3, 7}) do
    local scar = table.find(room.draw_pile, function(id) return Fk:getCardById(id).number == rank end)
    assert(scar, 'fixture scar unavailable')
    table.removeOne(room.draw_pile, scar)
    table.insert(room.draw_pile, 1, scar)
    room:loseHp(lord, 1, 'tqs_qa', source)
    check(lord.hp == 1 and not lord.dead and table.contains(lord:getPile('hs__buqu_scar'), scar),
      'Buqu actual dying distinct rank recovery')
  end
  check(#lord:getPile('hs__buqu_scar') == 2, 'Buqu two distinct scars')
  local gate = Request:new(source, 'AskForSkillInvoke')
  gate.timeout = 30
  gate.receive_decode = false
  gate:setData(source, {'tqs_qa_special_piles_gate', 'snapshot readiness'})
  check(gate:getResult(source) ~= '', 'power piles snapshot gate reply')
  room:handleAddLoseSkills(lord, 'ld__paiyi', nil, false, true)
  room:setPlayerProperty(source, 'phase', Player.NotActive)
  room:setCurrent(lord)
  room:setPlayerProperty(lord, 'phase', Player.Play)
  local power = table.simpleClone(lord:getPile('ld__zhonghui_power'))
  local hand = lord:getHandcardNum()
  local request = Request:new(lord, 'PlayCard')
  request.timeout = 12
  local reply = request:getResult(lord)
  check(type(reply) == 'table' and type(reply.card) == 'table' and reply.card.skill == 'ld__paiyi'
    and #reply.card.subcards == 1 and table.contains(power, reply.card.subcards[1])
    and reply.targets[1] == lord.id, 'lord Paiyi actual power token reply')
  room:handleUseCardReply(lord, reply)
  check(#lord:getPile('ld__zhonghui_power') == 1 and room:getCardArea(reply.card.subcards[1]) == Card.DiscardPile
    and lord:getHandcardNum() == hand + 1 and lord:usedSkillTimes('ld__paiyi', Player.HistoryPhase) == 1
    and lord:getMaxCards() == lord.hp + baseLimit + 1, 'lord Paiyi consumes power, draws remaining count and updates maxcards')
  local peach = give(room, source, function(c) return c.name == 'peach' end)
  local duplicate = table.find(room.draw_pile, function(id) return Fk:getCardById(id).number == 3 end)
  assert(duplicate, 'fixture duplicate scar unavailable')
  table.removeOne(room.draw_pile, duplicate)
  table.insert(room.draw_pile, 1, duplicate)
  local originalScars = table.simpleClone(lord:getPile('hs__buqu_scar'))
  room:loseHp(lord, 1, 'tqs_qa', source)
  check(lord.hp == 1 and not lord.dead and room:getCardArea(duplicate) == Card.DiscardPile
    and room:getCardArea(peach) == Card.DiscardPile and #lord:getPile('hs__buqu_scar') == 2
    and table.every(originalScars, function(id) return table.contains(lord:getPile('hs__buqu_scar'), id) end),
    'Buqu duplicate rank discarded and physical Peach rescue retains original scars')
  room:handleAddLoseSkills(lord, '-ld__quanji|-hs__buqu', nil, false, true)
  check(#lord:getPile('ld__zhonghui_power') == 0 and #lord:getPile('hs__buqu_scar') == 0
    and lord:getMaxCards() == lord.hp + baseLimit, 'lord power and scar actual skill-loss cleanup')
  check(table.every(originalScars, function(id) return room:getCardArea(id) == Card.DiscardPile end),
    'original Buqu scars reach discard')
  check(table.every(power, function(id) return room:getCardArea(id) == Card.DiscardPile end),
    'lord power reaches discard')
  room:handleAddLoseSkills(online, 'ol_heg__paiyi', nil, false, true)
  room:setPlayerProperty(lord, 'phase', Player.NotActive)
  room:setCurrent(online)
  room:setPlayerProperty(online, 'phase', Player.Discard)
  local quan = table.simpleClone(online:getPile('ol_heg__zhonghui_quan'))
  local hp = source.hp
  room.logic:trigger(fk.EventPhaseEnd, online, {who=online, phase=Player.Discard})
  check(#online:getPile('ol_heg__zhonghui_quan') == 0 and table.every(quan, function(id)
    return table.contains(source:getCardIds('h'), id)
  end) and source.hp == hp - 1, 'online Paiyi actual Discard end power gift and damage')
end

local function runLetterInfidelityPiles(room, source, mengda, gongsun)
  for _, p in ipairs(room.players) do
    room:setPlayerProperty(p, 'maxHp', 10)
    room:setPlayerProperty(p, 'hp', 10)
    room:setPlayerProperty(p, 'shield', 0)
  end
  room:handleAddLoseSkills(mengda, 'ld__qiuan|ld__liangfan', nil, false, true)
  local function slashMengda()
    local id = give(room, source, function(c) return c.name == 'slash' end)
    local request = Request:new(source, 'PlayCard')
    request.timeout = 12
    local reply = request:getResult(source)
    check(type(reply) == 'table' and reply.card == id and reply.targets[1] == mengda.id,
      'Qiuan actual Slash reply')
    local use = room:handleUseCardReply(source, reply)
    check(type(use) == 'table', 'Qiuan Slash dispatch')
    use.extraUse = true
    room:useCard(use)
    return id
  end
  local letter = slashMengda()
  check(mengda.hp == 10 and #mengda:getPile('ld__mengda_letter') == 1
    and mengda:getPile('ld__mengda_letter')[1] == letter, 'Qiuan actual damage card stored and damage prevented')
  local second = slashMengda()
  check(mengda.hp == 9 and #mengda:getPile('ld__mengda_letter') == 1
    and room:getCardArea(second) == Card.DiscardPile, 'Qiuan capacity one')
  room:handleAddLoseSkills(gongsun, 'ld__huaiyi|ld__zisui', nil, false, true)
  local equip = give(room, source, function(c) return c.type == Card.TypeEquip end)
  room:moveCardTo(equip, Card.PlayerEquip, source, fk.ReasonJustMove, 'tqs_qa', nil, true, source)
  local gift = give(room, mengda, function(c) return c.name == 'peach' end)
  local red = {}
  for i = 1, 2 do red[i] = give(room, gongsun, function(c) return c.color == Card.Red end) end
  local black = give(room, gongsun, function(c) return c.color == Card.Black end)
  room:setPlayerProperty(source, 'phase', Player.NotActive)
  room:setCurrent(gongsun)
  room:setPlayerProperty(gongsun, 'phase', Player.Play)
  local request = Request:new(gongsun, 'PlayCard')
  request.timeout = 12
  local reply = request:getResult(gongsun)
  check(type(reply) == 'table' and type(reply.card) == 'table' and reply.card.skill == 'ld__huaiyi',
    'Huaiyi actual active skill reply')
  room:handleUseCardReply(gongsun, reply)
  check(#gongsun:getPile('ld__gongsunyuan_infidelity') == 1
    and gongsun:getPile('ld__gongsunyuan_infidelity')[1] == equip
    and table.contains(gongsun:getCardIds('h'), gift) and table.contains(gongsun:getCardIds('h'), black)
    and table.every(red, function(id) return room:getCardArea(id) == Card.DiscardPile end)
    and gongsun:usedSkillTimes('ld__huaiyi', Player.HistoryPhase) == 1, 'Huaiyi color cost and equip/non-equip destinations')
  local draw = {who=gongsun, n=2}
  room.logic:trigger(fk.DrawNCards, gongsun, draw)
  check(draw.n == 3, 'Zisui draw count from actual pile')
  local gate = Request:new(source, 'AskForSkillInvoke')
  gate.timeout = 30
  gate.receive_decode = false
  gate:setData(source, {'tqs_qa_special_piles_gate', 'snapshot readiness'})
  check(gate:getResult(source) ~= '', 'letter infidelity snapshot gate reply')
  local prey = give(room, source, function(c) return c.name == 'peach' end)
  room:setPlayerProperty(gongsun, 'phase', Player.NotActive)
  room:setCurrent(mengda)
  room:setPlayerProperty(mengda, 'phase', Player.Start)
  room.logic:trigger(fk.EventPhaseStart, mengda, {who=mengda, phase=Player.Start})
  check(#mengda:getPile('ld__mengda_letter') == 0 and room:getCardArea(letter) == Card.DiscardPile
    and source.hp == 9 and mengda.hp == 9 and table.contains(mengda:getCardIds('h'), prey),
    'Liangfan actual letter use damage and prey')
  room:handleAddLoseSkills(gongsun, '-ld__zisui', nil, false, true)
  check(#gongsun:getPile('ld__gongsunyuan_infidelity') == 0 and room:getCardArea(equip) == Card.DiscardPile,
    'Zisui derived pile skill-loss cleanup')
end

local function runHeavenlyArmyPile(room, source, lord, ally)
  for _, p in ipairs(room.players) do
    room:setPlayerProperty(p, 'maxHp', 10)
    room:setPlayerProperty(p, 'hp', 10)
    room:setPlayerProperty(p, 'shield', 0)
  end
  room:setPlayerProperty(source, 'general', 'hs__guojia')
  room:setPlayerProperty(source, 'kingdom', 'wei')
  room:setPlayerProperty(lord, 'general', 'ld__lordzhangjiao')
  room:setPlayerProperty(lord, 'kingdom', 'qun')
  room:setPlayerProperty(ally, 'general', 'hs__zhangjiao')
  room:setPlayerProperty(ally, 'kingdom', 'qun')
  room:handleAddLoseSkills(lord, 'hongfa', nil, false, true)
  check(lord:hasShownSkill('hongfa') and lord:hasSkill('heavenly_army_skill&')
    and ally:hasSkill('heavenly_army_skill&') and not source:hasSkill('heavenly_army_skill&'), 'Hongfa actual faction attachment')
  local first = table.find(room.draw_pile, function(id) return Fk:getCardById(id).name == 'peach' end)
  local second = table.find(room.draw_pile, function(id)
    local card = Fk:getCardById(id)
    return card.name == 'slash' and card.suit == Card.Spade and card.number == 7
  end)
  assert(first and second, 'fixture heavenly army cards unavailable')
  table.removeOne(room.draw_pile, second)
  table.removeOne(room.draw_pile, first)
  table.insert(room.draw_pile, 1, second)
  table.insert(room.draw_pile, 1, first)
  room:setPlayerProperty(source, 'phase', Player.NotActive)
  room:setCurrent(lord)
  room:setPlayerProperty(lord, 'phase', Player.Start)
  for _ = 1, 2 do
    room.logic:trigger(fk.EventPhaseStart, lord, {who=lord, phase=Player.Start})
    local pile = lord:getPile('heavenly_army')
    check(#pile == 2 and pile[1] == first and pile[2] == second, 'Hongfa actual Start fills once from draw pile')
  end
  local gate = Request:new(source, 'AskForSkillInvoke')
  gate.timeout = 30
  gate.receive_decode = false
  gate:setData(source, {'tqs_qa_special_piles_gate', 'snapshot readiness'})
  check(gate:getResult(source) ~= '', 'heavenly army snapshot gate reply')
  room:loseHp(lord, 1, 'tqs_qa', source)
  check(lord.hp == 10 and #lord:getPile('heavenly_army') == 1
    and lord:getPile('heavenly_army')[1] == second and room:getCardArea(first) == Card.DiscardPile,
    'Heavenly Army actual HP loss prevention consumes selected pile card')
  room:setPlayerProperty(lord, 'phase', Player.NotActive)
  room:setCurrent(ally)
  room:setPlayerProperty(ally, 'phase', Player.Play)
  local request = Request:new(ally, 'PlayCard')
  request.timeout = 12
  local reply = request:getResult(ally)
  check(type(reply) == 'table' and type(reply.card) == 'table' and reply.card.skill == 'heavenly_army_skill&'
    and #reply.card.subcards == 0 and reply.interaction_data == Fk:getCardById(second):toLogString()
    and reply.targets[1] == source.id, 'Heavenly Army actual ally view-as reply')
  room:handleUseCardReply(ally, reply)
  check(source.hp == 9 and #lord:getPile('heavenly_army') == 0 and room:getCardArea(second) == Card.DiscardPile,
    'Heavenly Army actual ally Slash consumes lord pile card')
  room:handleAddLoseSkills(lord, '-hongfa', nil, false, true)
  check(not lord:hasSkill('heavenly_army_skill&') and not ally:hasSkill('heavenly_army_skill&'), 'Hongfa actual loss detaches faction skill')
end

local function runBeaconGrainPiles(room, source, lord, ally)
  for _, p in ipairs(room.players) do
    room:setPlayerProperty(p, 'maxHp', 10)
    room:setPlayerProperty(p, 'hp', 10)
    room:setPlayerProperty(p, 'shield', 0)
  end
  room:setPlayerProperty(source, 'general', 'hs__guojia')
  room:setPlayerProperty(source, 'kingdom', 'wei')
  room:setPlayerProperty(lord, 'general', 'ld__lordsunquan')
  room:setPlayerProperty(lord, 'kingdom', 'wu')
  room:setPlayerProperty(ally, 'general', 'hs__lvmeng')
  room:setPlayerProperty(ally, 'kingdom', 'wu')
  room:handleAddLoseSkills(lord, 'jiahe', nil, false, true)
  room.logic:trigger(fk.GeneralRevealed, lord, {'ld__lordsunquan'})
  check(lord:hasSkill('#fenghuotu') and lord:hasSkill('ld__jiahe_other&')
    and ally:hasSkill('ld__jiahe_other&') and not source:hasSkill('ld__jiahe_other&'),
    'Jiahe actual reveal faction attachment')
  room:setPlayerProperty(source, 'phase', Player.NotActive)
  local beacons = {}
  for _, p in ipairs({lord, ally}) do
    room:setCurrent(p)
    room:setPlayerProperty(p, 'phase', Player.Play)
    local equip = give(room, p, function(c) return c.type == Card.TypeEquip end)
    local request = Request:new(p, 'PlayCard')
    request.timeout = 12
    local reply = request:getResult(p)
    check(type(reply) == 'table' and type(reply.card) == 'table' and reply.card.skill == 'ld__jiahe_other&'
      and #reply.card.subcards == 1 and reply.card.subcards[1] == equip, 'Jiahe actual equip choice')
    room:handleUseCardReply(p, reply)
    table.insert(beacons, equip)
    check(#lord:getPile('lord_fenghuo') == #beacons and lord:getPile('lord_fenghuo')[#beacons] == equip
      and p:usedSkillTimes('ld__jiahe_other&', Player.HistoryPhase) == 1, 'Jiahe actual pile and phase history')
    room:setPlayerProperty(p, 'phase', Player.NotActive)
  end
  room:handleAddLoseSkills(ally, 'ofl_heg__tunchu|ofl_heg__shuliang', nil, false, true)
  room:setCurrent(ally)
  room:setPlayerProperty(ally, 'phase', Player.Draw)
  local draw = {who=ally, n=2}
  room.logic:trigger(fk.DrawNCards, ally, draw)
  check(draw.n == 4 and ally:getMark('@@ofl_heg__tunchu_prohibit-turn') == 1
    and ally:prohibitUse(Fk:cloneCard('slash')), 'Tunchu actual draw bonus and Slash prohibition')
  ally:drawCards(draw.n, 'tqs_qa')
  local hand = table.simpleClone(ally:getCardIds('h'))
  room.logic:trigger(fk.AfterDrawNCards, ally, draw)
  local grains = table.simpleClone(ally:getPile('ofl_heg__lifeng_liang'))
  check(#grains == 2 and #ally:getCardIds('h') == 2
    and table.every(grains, function(id) return table.contains(hand, id) end), 'Tunchu actual two hand cards stored')
  room:setPlayerProperty(ally, 'phase', Player.NotActive)
  local gate = Request:new(source, 'AskForSkillInvoke')
  gate.timeout = 30
  gate.receive_decode = false
  gate:setData(source, {'tqs_qa_special_piles_gate', 'snapshot readiness'})
  check(gate:getResult(source) ~= '', 'beacon grain snapshot gate reply')
  room:setCurrent(source)
  room:setPlayerProperty(source, 'phase', Player.Play)
  for i, name in ipairs({'slash', 'duel'}) do
    local id = give(room, source, function(c) return c.name == name end)
    local request = Request:new(source, 'PlayCard')
    request.timeout = 12
    local reply = request:getResult(source)
    check(type(reply) == 'table' and reply.card == id and reply.targets[1] == lord.id, 'Fenghuotu actual damage card reply')
    local use = room:handleUseCardReply(source, reply)
    check(type(use) == 'table', 'Fenghuotu actual damage card dispatch')
    use.extraUse = true
    room:useCard(use)
    check(lord.hp == 10-i and #lord:getPile('lord_fenghuo') == 2-i
      and room:getCardArea(beacons[i]) == Card.DiscardPile, 'Fenghuotu actual damage consumes selected beacon')
  end
  room:setPlayerProperty(source, 'phase', Player.Finish)
  room.logic:trigger(fk.EventPhaseStart, source, {who=source, phase=Player.Finish})
  check(#ally:getPile('ofl_heg__lifeng_liang') == 2, 'Shuliang excludes enemy')
  room:setPlayerProperty(source, 'phase', Player.NotActive)
  room:setCurrent(lord)
  room:setPlayerProperty(lord, 'phase', Player.Finish)
  local before = #lord:getCardIds('h')
  room.logic:trigger(fk.EventPhaseStart, lord, {who=lord, phase=Player.Finish})
  check(#ally:getPile('ofl_heg__lifeng_liang') == 1 and #lord:getCardIds('h') == before+2
    and room:getCardArea(grains[1]) == Card.DiscardPile, 'Shuliang actual allied draw and grain cost')
  room:clearHistory(Player.HistoryTurn)
  check(ally:getMark('@@ofl_heg__tunchu_prohibit-turn') == 0
    and not ally:prohibitUse(Fk:cloneCard('slash')), 'Tunchu actual turn expiry')
  room:handleAddLoseSkills(ally, '-ofl_heg__tunchu', nil, false, true)
  check(#ally:getPile('ofl_heg__lifeng_liang') == 0 and room:getCardArea(grains[2]) == Card.DiscardPile,
    'Tunchu derived pile skill-loss cleanup')
  room:handleAddLoseSkills(lord, '-#fenghuotu|-jiahe', nil, false, true)
  check(not lord:hasSkill('ld__jiahe_other&') and not ally:hasSkill('ld__jiahe_other&'), 'Fenghuotu faction detach')
end

local function runRiceDesperationPiles(room, source, zhanglu, fuqian)
  for _, p in ipairs(room.players) do
    room:setPlayerProperty(p, 'maxHp', 10)
    room:setPlayerProperty(p, 'hp', 10)
    room:setPlayerProperty(p, 'shield', 0)
  end
  room:setPlayerProperty(zhanglu, 'general', 'os_heg__zhanglu')
  room:setPlayerProperty(zhanglu, 'kingdom', 'qun')
  room:setPlayerProperty(fuqian, 'general', 'os_heg__fuqian')
  room:setPlayerProperty(fuqian, 'kingdom', 'shu')
  room:handleAddLoseSkills(zhanglu, 'yishe|bushi|midao', nil, false, true)
  room:handleAddLoseSkills(fuqian, 'jueyong|poxiang', nil, false, true)
  room:setPlayerProperty(source, 'phase', Player.NotActive)
  room:setPlayerProperty(zhanglu, 'hp', 9)
  room:setCurrent(zhanglu)
  room:setPlayerProperty(zhanglu, 'phase', Player.Finish)
  room.logic:trigger(fk.EventPhaseStart, zhanglu, {who=zhanglu, phase=Player.Finish})
  local rice = table.simpleClone(zhanglu:getPile('zhanglu_mi'))
  check(#rice == 2 and zhanglu:isKongcheng(), 'Yishe actual draw and store two cards')
  room.logic:trigger(fk.EventPhaseStart, zhanglu, {who=zhanglu, phase=Player.Finish})
  check(table.contains(zhanglu:getPile('zhanglu_mi'), rice[1])
    and table.contains(zhanglu:getPile('zhanglu_mi'), rice[2]) and #zhanglu:getPile('zhanglu_mi') == 2
    and zhanglu:isKongcheng(), 'Yishe does not refill nonempty pile')
  room:setPlayerProperty(zhanglu, 'phase', Player.NotActive)
  room:setCurrent(source)
  room:setPlayerProperty(source, 'phase', Player.Play)
  local captured = {}
  for _, name in ipairs({'slash', 'duel'}) do
    local id = give(room, source, function(c) return c.name == name end)
    local request = Request:new(source, 'PlayCard')
    request.timeout = 12
    local reply = request:getResult(source)
    check(type(reply) == 'table' and reply.card == id and reply.targets[1] == fuqian.id, 'Jueyong actual card reply')
    local use = room:handleUseCardReply(source, reply)
    check(type(use) == 'table', 'Jueyong physical card dispatch')
    use.extraUse = true
    room:useCard(use)
    table.insert(captured, id)
    check(fuqian.hp == 10 and #fuqian:getPile('jueyong_desperation') == #captured
      and fuqian:getPile('jueyong_desperation')[#captured] == id, 'Jueyong actual cancellation and ordered capture')
  end
  local gate = Request:new(source, 'AskForSkillInvoke')
  gate.timeout = 30
  gate.receive_decode = false
  gate:setData(source, {'tqs_qa_special_piles_gate', 'snapshot readiness'})
  check(gate:getResult(source) ~= '', 'rice desperation snapshot gate reply')
  room:damage{from=zhanglu, to=fuqian, damage=1, skillName='tqs_qa'}
  check(fuqian.hp == 9 and #zhanglu:getPile('zhanglu_mi') == 1
    and zhanglu:getPile('zhanglu_mi')[1] == rice[2] and table.contains(fuqian:getCardIds('h'), rice[1])
    and zhanglu.hp == 9, 'Bushi actual damage recipient chooses rice')
  local initial = room.draw_pile[1]
  check(initial ~= nil, 'Midao fixture initial judge')
  room:judge{who=source, reason='tqs_qa', pattern='.'}
  check(#zhanglu:getPile('zhanglu_mi') == 0 and zhanglu.hp == 10
    and room:getCardArea(rice[2]) == Card.DiscardPile and room:getCardArea(initial) == Card.DiscardPile,
    'Midao actual retrial consumes rice and Yishe recovers on last removal')
  room:setPlayerProperty(source, 'phase', Player.NotActive)
  room:setCurrent(fuqian)
  room:setPlayerProperty(fuqian, 'phase', Player.Finish)
  room.logic:trigger(fk.EventPhaseStart, fuqian, {who=fuqian, phase=Player.Finish})
  check(fuqian.hp == 7 and #fuqian:getPile('jueyong_desperation') == 0
    and fuqian:getMark('jueyong') == 0
    and table.every(captured, function(id) return room:getCardArea(id) == Card.DiscardPile end),
    'Jueyong actual Finish replays cards and clears source records')
end

local function runChivalryPile(room, source, liubei)
  room:setPlayerProperty(liubei, 'general', 'os_heg__liubei')
  room:setPlayerProperty(liubei, 'kingdom', 'shu')
  room:handleAddLoseSkills(liubei, 'os__shenyi|os__xinghan', nil, false, true)
  local hpBeforeDamage = liubei.hp
  room:damage{from=source, to=liubei, damage=1, skillName='tqs_qa'}
  check(liubei.hp == hpBeforeDamage-1, 'Shenyi receives actual damage')
  local pile = liubei:getPile('os__chivalry')
  check(liubei:getTableMark('@$os__shenyi')[1] == 'jink', 'Shenyi actual Jink name choice')
  check(#pile == 1 and Fk:getCardById(pile[1]).trueName == 'jink', 'Shenyi actual Jink enters pile')
  local jink = pile[1]
  local hp = liubei.hp
  local gate = Request:new(source, 'AskForSkillInvoke')
  gate.timeout = 30
  gate.receive_decode = false
  gate:setData(source, {'tqs_qa_special_piles_gate', 'snapshot readiness'})
  check(gate:getResult(source) ~= '', 'chivalry snapshot gate reply')
  local slash = give(room, source, function(c) return c.name == 'slash' end)
  local request = Request:new(source, 'PlayCard')
  request.timeout = 12
  local reply = request:getResult(source)
  check(type(reply) == 'table' and reply.card == slash and reply.targets[1] == liubei.id, 'Xinghan actual Slash reply')
  local use = room:handleUseCardReply(source, reply)
  check(type(use) == 'table', 'Xinghan physical Slash dispatch')
  room:useCard(use)
  check(liubei.hp == hp and #liubei:getPile('os__chivalry') == 0
    and room:getCardArea(jink) == Card.DiscardPile, 'Xinghan uses Jink from chivalry outside own turn')
  room:handleAddLoseSkills(liubei, '-os__shenyi|-os__xinghan', nil, false, true)
  check(liubei:getMark('@$os__shenyi') == 0, 'Shenyi mark resets on skill loss')
end

local function runTroopPiles(room, source, zumao, xusheng)
  room:setPlayerProperty(zumao, 'general', 'os_heg__zumao')
  room:setPlayerProperty(xusheng, 'general', 'ol_ex_heg__xusheng')
  room:handleAddLoseSkills(zumao, 'yinbing', nil, false, true)
  room:handleAddLoseSkills(xusheng, 'ol_ex__pojun', nil, false, true)
  room:setPlayerProperty(zumao, 'phase', Player.Finish)
  room:setCurrent(zumao)
  local arsenal = {
    give(room, zumao, function(c) return c.name == 'duel' end),
    give(room, zumao, function(c) return c.name == 'fire_attack' end),
  }
  room.logic:trigger(fk.EventPhaseStart, zumao, {who=zumao, phase=Player.Finish})
  local troops = zumao:getPile('$yinbing')
  check(#troops == 2 and table.every(arsenal, function(id) return table.contains(troops, id) end),
    'Yinbing actual nonbasic selection')
  local chosen = troops[1]
  room:setPlayerProperty(zumao, 'phase', Player.NotActive)
  room:setPlayerProperty(source, 'phase', Player.NotActive)
  room:setCurrent(xusheng)
  room:setPlayerProperty(xusheng, 'phase', Player.Play)
  local prey = give(room, source, function(c) return c.name == 'peach' end)
  local slash = give(room, xusheng, function(c) return c.name == 'slash' end)
  room:setPlayerProperty(source, 'shield', 0)
  local hp = source.hp
  room:useCard{from=xusheng, tos={source}, card=Fk:getCardById(slash), extraUse=true}
  check(#source:getPile('$ol_ex__pojun') == 1 and source:getPile('$ol_ex__pojun')[1] == prey
    and source.hp == hp-2, 'Pojun actual Slash capture and bonus damage')
  local function promptControlSeat(seat, name)
    local request = Request:new(seat, 'AskForSkillInvoke')
    request.timeout = 12
    request.receive_decode = false
    request:setData(seat, {name, 'troop pile control readiness'})
    check(request:getResult(seat) ~= '', 'troop pile control request reply')
  end
  xusheng:control(zumao)
  check(xusheng:isControlling(zumao), 'troop pile control acquired')
  promptControlSeat(zumao, 'tqs_qa_troop_control')
  room:setPlayerPile(zumao, '$yinbing', {troops[2], troops[1]})
  xusheng:uncontrol(zumao)
  check(not xusheng:isControlling(zumao), 'troop pile control released')
  promptControlSeat(xusheng, 'tqs_qa_troop_return')
  room:setPlayerPile(zumao, '$yinbing', {troops[2], troops[1]})
  room:setPlayerPile(source, '$ol_ex__pojun', {prey})
  local gate = Request:new(xusheng, 'AskForSkillInvoke')
  gate.timeout = 30
  gate.receive_decode = false
  gate:setData(xusheng, {'tqs_qa_special_piles_gate', 'snapshot readiness'})
  check(gate:getResult(xusheng) ~= '', 'troop piles snapshot gate reply')
  room:setPlayerProperty(xusheng, 'phase', Player.PhaseNone)
  room.logic:trigger(fk.TurnEnd, xusheng, TurnData:new(xusheng, 'game_rule'))
  check(#source:getPile('$ol_ex__pojun') == 0 and table.contains(source:getCardIds('h'), prey),
    'Pojun returns the captured card at TurnEnd')
  local attack = give(room, source, function(c) return c.name == 'slash' end)
  room:setPlayerProperty(source, 'phase', Player.Play)
  room:setCurrent(source)
  room:useCard{from=source, tos={zumao}, card=Fk:getCardById(attack), extraUse=true}
  check(#zumao:getPile('$yinbing') == 1 and room:getCardArea(chosen) == Card.DiscardPile,
    'Yinbing actual Slash damage consumes the chosen pile card')
  room:handleAddLoseSkills(zumao, '-yinbing', nil, false, true)
  check(#zumao:getPile('$yinbing') == 0 and table.every(arsenal, function(id)
    return room:getCardArea(id) == Card.DiscardPile
  end), 'Yinbing derived pile cleanup on skill loss')
end

local function runAmbushCarriagePiles(room, source, chengyu, carrier)
  room:setPlayerProperty(chengyu, 'general', 'os_heg__chengyu')
  room:handleAddLoseSkills(chengyu, 'shefu', nil, false, true)
  room:setPlayerProperty(chengyu, 'phase', Player.Finish)
  room:setCurrent(chengyu)
  local trap = give(room, chengyu, function(c) return c.name == 'duel' end)
  room.logic:trigger(fk.EventPhaseStart, chengyu, {who=chengyu, phase=Player.Finish})
  check(#chengyu:getPile('$shefu') == 1 and chengyu:getPile('$shefu')[1] == trap
    and Fk:getCardById(trap):getMark('@shefu') == Fk:translate('slash'), 'Shefu actual card and declared Slash')
  room:setPlayerProperty(chengyu, 'phase', Player.NotActive)
  room:setPlayerProperty(source, 'phase', Player.NotActive)
  room:setCurrent(carrier)
  room:setPlayerProperty(carrier, 'phase', Player.Play)
  local ox = give(room, carrier, function(c) return c.name == 'wooden_ox' end)
  room:useCard{from=carrier, tos={carrier}, card=Fk:getCardById(ox), extraUse=true}
  check(carrier:hasSkill('wooden_ox_skill'), 'Wooden Ox physical equip attaches active skill')
  local cargo = give(room, carrier, function(c) return c.name == 'slash' end, 'tqs_qa_carriage')
  local request = Request:new(carrier, 'PlayCard')
  request.timeout = 12
  local reply = request:getResult(carrier)
  check(type(reply) == 'table' and type(reply.card) == 'table' and reply.card.skill == 'wooden_ox_skill'
    and reply.card.subcards[1] == cargo, 'Wooden Ox actual stow reply')
  room:handleUseCardReply(carrier, reply)
  check(#carrier:getPile('$sa_carriage') == 1
    and carrier:getPile('$sa_carriage')[1] == cargo, 'Wooden Ox stows selected hand card')
  local gate = Request:new(source, 'AskForSkillInvoke')
  gate.timeout = 30
  gate.receive_decode = false
  gate:setData(source, {'tqs_qa_special_piles_gate', 'snapshot readiness'})
  check(gate:getResult(source) ~= '', 'ambush carriage snapshot gate reply')
  room:setPlayerProperty(carrier, 'phase', Player.NotActive)
  room:setPlayerProperty(source, 'phase', Player.Play)
  room:setCurrent(source)
  local slash = give(room, source, function(c) return c.name == 'slash' end)
  local hp = chengyu.hp
  room:useCard{from=source, tos={chengyu}, card=Fk:getCardById(slash), extraUse=true}
  check(chengyu.hp == hp and #chengyu:getPile('$shefu') == 0 and room:getCardArea(trap) == Card.DiscardPile
    and Fk:getCardById(trap):getMark('@shefu') == 0, 'Shefu nullifies matching hand card and clears its mark')
  room:setPlayerProperty(source, 'phase', Player.NotActive)
  room:setPlayerProperty(source, 'shield', 0)
  room:setCurrent(carrier)
  room:setPlayerProperty(carrier, 'phase', Player.Play)
  local before = source.hp
  local attack = Request:new(carrier, 'PlayCard')
  attack.timeout = 12
  reply = attack:getResult(carrier)
  check(type(reply) == 'table' and reply.card == cargo, 'Wooden Ox cargo reply resolves to the stowed card')
  local use = room:handleUseCardReply(carrier, reply)
  check(type(use) == 'table', 'Wooden Ox cargo dispatch')
  room:useCard(use)
  check(source.hp == before-1 and #carrier:getPile('$sa_carriage') == 0
    and room:getCardArea(cargo) == Card.DiscardPile, 'Wooden Ox uses cargo as a hand card')
end

local function runAidGloryPiles(room, source, sundeng, guanqiujian)
  room:setPlayerProperty(sundeng, 'general', 'os_heg__sundeng')
  room:setPlayerProperty(sundeng, 'deputyGeneral', 'hs__lvmeng')
  room:setPlayerProperty(sundeng, 'kingdom', 'wu')
  room:setPlayerProperty(guanqiujian, 'general', 'os_heg__guanqiujian')
  room:setPlayerProperty(source, 'phase', Player.NotActive)
  room:setPlayerProperty(source, 'maxHp', 10)
  room:setPlayerProperty(source, 'hp', 10)
  room:setPlayerProperty(source, 'shield', 0)
  room:handleAddLoseSkills(sundeng, 'kuangbi', nil, false, true)
  room:handleAddLoseSkills(guanqiujian, 'os__zhengrong|os__qingce', nil, false, true)
  room:setCurrent(sundeng)
  room:setPlayerProperty(sundeng, 'phase', Player.Play)
  local contribution = give(room, source, function(c) return c.name == 'peach' end)
  local request = Request:new(sundeng, 'PlayCard')
  request.timeout = 12
  local reply = request:getResult(sundeng)
  check(type(reply) == 'table' and type(reply.card) == 'table' and reply.card.skill == 'kuangbi',
    'Kuangbi actual PlayCard reply')
  room:handleUseCardReply(sundeng, reply)
  check(#sundeng:getPile('$kuangbi') == 1 and sundeng:getPile('$kuangbi')[1] == contribution
    and sundeng:getMark('kuangbi') == source.id, 'Kuangbi contributor card and recorded seat')
  room:setPlayerProperty(sundeng, 'phase', Player.NotActive)
  room:setCurrent(guanqiujian)
  room:setPlayerProperty(guanqiujian, 'phase', Player.Play)
  local prey = give(room, source, function(c) return c.name == 'peach' end)
  for _, name in ipairs({'slash', 'duel'}) do
    local card = give(room, guanqiujian, function(c) return c.name == name end)
    room:useCard{from=guanqiujian, tos={source}, card=Fk:getCardById(card), extraUse=true}
  end
  check(guanqiujian:getMark('_os__zhengrong_count') == 2 and #guanqiujian:getPile('$os__glory') == 1
    and guanqiujian:getPile('$os__glory')[1] == prey, 'Zhengrong actual second card capture')
  local gate = Request:new(source, 'AskForSkillInvoke')
  gate.timeout = 30
  gate.receive_decode = false
  gate:setData(source, {'tqs_qa_special_piles_gate', 'snapshot readiness'})
  check(gate:getResult(source) ~= '', 'aid glory snapshot gate reply')
  local discard = give(room, source, function(c) return c.name == 'jink' end)
  local attack = Request:new(guanqiujian, 'PlayCard')
  attack.timeout = 12
  reply = attack:getResult(guanqiujian)
  check(type(reply) == 'table' and type(reply.card) == 'table' and reply.card.skill == 'os__qingce'
    and reply.card.subcards[1] == prey and reply.targets[1] == source.id, 'Qingce actual glory selection')
  room:handleUseCardReply(guanqiujian, reply)
  check(#guanqiujian:getPile('$os__glory') == 0 and room:getCardArea(prey) == Card.DiscardPile
    and room:getCardArea(discard) == Card.DiscardPile, 'Qingce consumes glory and discards exact target card')
  room:setPlayerProperty(guanqiujian, 'phase', Player.NotActive)
  room:setCurrent(sundeng)
  room:setPlayerProperty(sundeng, 'phase', Player.PhaseNone)
  local hand = #source:getCardIds('h')
  room.logic:trigger(fk.TurnStart, sundeng, TurnData:new(sundeng, 'game_rule'))
  check(#sundeng:getPile('$kuangbi') == 0 and sundeng:getMark('kuangbi') == 0
    and table.contains(sundeng:getCardIds('h'), contribution) and #source:getCardIds('h') == hand+1,
    'Kuangbi obtains exactly the contribution and rewards the contributor')
end

local function runPlayerMarks(room, owner, grantee)
  local utility = require 'packages.utility.utility'
  local marks = {
    {'@hs__tieqi-turn', {'hs__guojia'}},
    {'@hs__duanchang', {'hs__caocao', 'deputyGeneral'}},
    {'@jianan_skills', {'jianan__ld__jieyue'}},
    {'@ld__xuanhuo_skills-turn', {'xuanhuo__hs__tieqi'}},
    {'@ol_heg__chenglue-turn', {'log_spade', 'log_heart'}},
    {'@ty_heg__zhente-turn', {'red', 'black'}},
    {'@xiongnve-turn', {'wei', 'shu'}},
    {'@$ld__yigui-turn', {'slash'}},
    {'_hs__duanchang_anjiang', {'hs__guojia'}},
  }
  local function populate()
    for _, mark in ipairs(marks) do room:setPlayerMark(owner, mark[1], mark[2]) end
    utility.setPrivateMark(owner, '&ld__hun', {'hs__guojia', 'hs__caocao'})
    utility.setPrivateMark(owner, '&m_heg__jiancai', {'hs__caocao'}, {grantee.id})
  end
  local function reset()
    for _, mark in ipairs(marks) do
      room:setPlayerMark(owner, mark[1], 0)
      check(owner:getMark(mark[1]) == 0, 'list mark reset')
    end
    for _, mark in ipairs({'@[private]&ld__hun', '@[private]&m_heg__jiancai'}) do
      room:setPlayerMark(owner, mark, 0)
      check(owner:getMark(mark) == 0, 'private mark reset')
    end
  end
  local function reconnectGate(holder)
    local gate = Request:new(holder, 'AskForSkillInvoke')
    gate.timeout = 30
    gate.receive_decode = false
    gate:setData(holder, {'tqs_qa_player_marks_gate', 'reconnect readiness'})
    check(gate:getResult(holder) ~= '', 'player marks reconnect gate reply')
  end
  populate()
  reconnectGate(grantee)
  reset()
  populate()
  reconnectGate(owner)
  reset()
end

director:addEffect(fk.GameStart, {
  global = true, priority = 1000,
  can_trigger = function(self, event, target, player, data)
    local room=player.room
    local suffix = room:getSettings('roomName'):match('^TQSQA/skill%-parity/(0x%d+)$')
    if ran or player ~= room.players[1] or not (suffix == '0x1' or suffix == '0x16' or suffix == '0x17' or suffix == '0x18' or suffix == '0x19' or suffix == '0x20' or suffix == '0x21' or suffix == '0x22' or suffix == '0x23' or suffix == '0x24' or suffix == '0x25' or suffix == '0x26' or suffix == '0x27' or suffix == '0x28' or suffix == '0x29' or suffix == '0x30' or suffix == '0x31' or suffix == '0x32' or suffix == '0x33' or suffix == '0x34'
      or suffix == '0x36' or suffix == '0x37' or suffix == '0x38' or suffix == '0x39'
      or hiddenCases[suffix] or tlCases[suffix]) or #room.players ~= config.maxPlayers then return false end
    return table.every(room.players,function(p) return table.contains(config.allowedUsers,p._splayer:getScreenName()) end)
  end,
  on_trigger = function(self,event,target,player,data)
    ran=true
    local room,enemy=player.room,player.room.players[2]
    check(room.card_wire_version==1,'v1')
    for _,p in ipairs(room.players) do clearFake(p); clearHand(room,p) end
    room:setCurrent(player)
    room:setPlayerProperty(player,'phase',Player.Play)
    room:setPlayerProperty(enemy,'maxHp',10)
    room:setPlayerProperty(enemy,'hp',10)
    room:setPlayerProperty(enemy,'shield',0)
    local suffix = room:getSettings('roomName'):match('0x%d+$')
    if suffix == '0x38' then
      runAidGloryPiles(room, player, enemy, room.players[3])
      fk.qInfo('[TQS_QA_SKILL_PARITY] SUMMARY PASS')
      room:gameOver('')
      return
    end
    if suffix == '0x37' then
      runAmbushCarriagePiles(room, player, enemy, room.players[3])
      fk.qInfo('[TQS_QA_SKILL_PARITY] SUMMARY PASS')
      room:gameOver('')
      return
    end
    if suffix == '0x36' then
      runTroopPiles(room, player, enemy, room.players[3])
      fk.qInfo('[TQS_QA_SKILL_PARITY] SUMMARY PASS')
      room:gameOver('')
      return
    end
    if suffix == '0x34' then
      runRiceDesperationPiles(room, player, enemy, room.players[3])
      fk.qInfo('[TQS_QA_SKILL_PARITY] SUMMARY PASS')
      room:gameOver('')
      return
    end
    if suffix == '0x33' then
      runBeaconGrainPiles(room, player, enemy, room.players[3])
      fk.qInfo('[TQS_QA_SKILL_PARITY] SUMMARY PASS')
      room:gameOver('')
      return
    end
    if suffix == '0x32' then
      runHeavenlyArmyPile(room, player, enemy, room.players[3])
      fk.qInfo('[TQS_QA_SKILL_PARITY] SUMMARY PASS')
      room:gameOver('')
      return
    end
    if suffix == '0x31' then
      runLetterInfidelityPiles(room, player, enemy, room.players[3])
      fk.qInfo('[TQS_QA_SKILL_PARITY] SUMMARY PASS')
      room:gameOver('')
      return
    end
    if suffix == '0x30' then
      runPowerPiles(room, player, enemy, room.players[3])
      fk.qInfo('[TQS_QA_SKILL_PARITY] SUMMARY PASS')
      room:gameOver('')
      return
    end
    if suffix == '0x29' then
      runFormationPiles(room, player, enemy, room.players[3])
      fk.qInfo('[TQS_QA_SKILL_PARITY] SUMMARY PASS')
      room:gameOver('')
      return
    end
    if suffix == '0x28' then
      runSpecialPiles(room, player, enemy, room.players[3])
      fk.qInfo('[TQS_QA_SKILL_PARITY] SUMMARY PASS')
      room:gameOver('')
      return
    end
    if suffix == '0x27' then
      runYiguiMark(room, player, enemy, room.players[3])
      fk.qInfo('[TQS_QA_SKILL_PARITY] SUMMARY PASS')
      room:gameOver('')
      return
    end
    if suffix == '0x26' then
      runJiancaiMark(room, player, enemy, room.players[3])
      fk.qInfo('[TQS_QA_SKILL_PARITY] SUMMARY PASS')
      room:gameOver('')
      return
    end
    if suffix == '0x25' then
      runXiongnveMark(room, player, enemy, room.players[3])
      fk.qInfo('[TQS_QA_SKILL_PARITY] SUMMARY PASS')
      room:gameOver('')
      return
    end
    if suffix == '0x24' or suffix == '0x39' then
      runXuanhuoMark(room, player, enemy, room.players[3], suffix == '0x39')
      fk.qInfo('[TQS_QA_SKILL_PARITY] SUMMARY PASS')
      room:gameOver('')
      return
    end
    if suffix == '0x23' then
      runJiananMark(room, player, enemy)
      fk.qInfo('[TQS_QA_SKILL_PARITY] SUMMARY PASS')
      room:gameOver('')
      return
    end
    if suffix == '0x22' then
      runDuanchangMark(room, player, enemy, room.players[3])
      fk.qInfo('[TQS_QA_SKILL_PARITY] SUMMARY PASS')
      room:gameOver('')
      return
    end
    if suffix == '0x21' then
      runTieqiMark(room, player, enemy)
      fk.qInfo('[TQS_QA_SKILL_PARITY] SUMMARY PASS')
      room:gameOver('')
      return
    end
    if suffix == '0x20' then
      runChenglueMark(room, player, enemy)
      fk.qInfo('[TQS_QA_SKILL_PARITY] SUMMARY PASS')
      room:gameOver('')
      return
    end
    if suffix == '0x19' then
      runZhenteMark(room, player, enemy)
      fk.qInfo('[TQS_QA_SKILL_PARITY] SUMMARY PASS')
      room:gameOver('')
      return
    end
    if suffix == '0x18' then
      runPlayerMarks(room, player, enemy)
      fk.qInfo('[TQS_QA_SKILL_PARITY] SUMMARY PASS')
      room:gameOver('')
      return
    end
    if suffix == '0x17' then
      runYingshis(room, player, enemy, room.players[3])
      fk.qInfo('[TQS_QA_SKILL_PARITY] SUMMARY PASS')
      room:gameOver('')
      return
    end
    if suffix == '0x16' then
      runLiaoye(room, player, enemy, room.players[3])
      fk.qInfo('[TQS_QA_SKILL_PARITY] SUMMARY PASS')
      room:gameOver('')
      return
    end
    local case = hiddenCases[suffix]
    if case then
      runHidden(room, player, enemy, case)
      fk.qInfo('[TQS_QA_SKILL_PARITY] SUMMARY PASS')
      room:gameOver('')
      return
    end
    local tlCase = tlCases[suffix]
    local modes = chainLane and {'chain'} or tlCase and {tlCase} or {'physical','success','cancel','prevent'}
    for _,mode in ipairs(modes) do
      clearHand(room,player); clearHand(room,enemy)
      room:setPlayerProperty(enemy,'hp',10)
      local physical = mode == 'physical'
      if not physical and (tlCase or mode == 'success' or mode == 'chain') then
        room:handleAddLoseSkills(player,'ld__chenglue',nil,false,true)
      end
      room:randomseed(20261127, 4)
      local selected = give(room,player,function(c)
        if tlCase or chainLane then
          return physical and c.name == 'fire_attack' and c.suit == Card.Heart and c.number == 3 or
            not physical and c.name == 'slash' and c.suit == Card.Spade and c.number == 5
        end
        return physical and c.name == 'fire_attack' or not physical and c.type == Card.TypeBasic
      end)
      local shown = give(room,enemy,function(c)
        if tlCase then return c.name == 'jink' and c.suit == Card.Heart and c.number == 2 end
        if chainLane then return c.name == 'jink' and c.suit == Card.Heart end
        return c.suit == Card.Heart
      end, chainLane and 'tqs_qa_parity_shown' or nil)
      local cost = give(room,player,function(c)
        if tlCase or chainLane then return c.name == 'peach' and c.suit == Card.Heart and c.number == 4 end
        return c.suit == Card.Heart
      end)
      local third, thirdCard
      if chainLane then
        third = room.players[3]
        room:setPlayerProperty(third, 'maxHp', 10)
        room:setPlayerProperty(third, 'hp', 10)
        room:setPlayerProperty(third, 'shield', 0)
        thirdCard = give(room, third, function(c) return c.name == 'slash' and c.suit == Card.Spade end, 'tqs_qa_parity_third')
        enemy:setChainState(true)
        third:setChainState(true)
        check(enemy.chained and third.chained and not player.chained, 'chain setup')
      end
      local hand = player:getCardIds('he')
      check(#hand == 2 and hand[1] == selected and hand[2] == cost, 'fixed PlayCard hand '..mode)
      prevent = mode == 'prevent'
      -- Use the real request and the same reply dispatcher as Phase:main.
      -- The fixture bounds the phase to one PlayCard per case.
      local req = Request:new(player, 'PlayCard')
      req.timeout = 12
      local reply = req:getResult(player)
      check(type(reply) == 'table' and #reply.targets == 1 and reply.targets[1] == enemy.id, 'PlayCard target '..mode)
      if physical then
        check(reply.card == selected, 'physical PlayCard reference')
      else
        check(type(reply.card) == 'table' and reply.card.skill == 'ld__chenglue' and
          #reply.card.subcards == 1 and reply.card.subcards[1] == selected, 'view-as PlayCard reference '..mode)
      end
      activeMode = mode
      directDamage, chainDamage = 0, 0
      tlConfirmed, tlResolutions, tlAttempts = 0, 0, 0
      tlShown, tlCost = shown, cost
      local use = room:handleUseCardReply(player, reply)
      if type(use) == 'table' then room:useCard(use) end
      activeMode = nil
      local hits = (physical or mode == 'success' or chainLane) and 1 or 0
      fk.qInfo('[TQS_QA_SKILL_PARITY] damage counts '..mode..' direct='..directDamage..' chain='..chainDamage)
      check(tlConfirmed == 1 and tlResolutions == 1 and tlAttempts == (mode == 'cancel' and 0 or chainLane and 2 or 1), 'TL event counts '..mode)
      fk.qInfo('[TQS_QA_SKILL_PARITY] TL case '..mode..' actionSeed=20261127:4 confirmed='..tlConfirmed..' resolutions='..tlResolutions..' attempts='..tlAttempts)
      check(directDamage == hits and chainDamage == (chainLane and 1 or 0), 'damage event count '..mode)
      if chainLane then
        check(third.hp == 9 and not third.chained and not enemy.chained, 'chain HP and unlink')
        check(room:getCardArea(thirdCard) == Card.PlayerHand and table.contains(third:getCardIds('h'), thirdCard), 'third-seat card retained')
      end
      check(room:getCardArea(selected) == Card.DiscardPile, 'PlayCard consumed '..mode)
      check(enemy.hp == (hits == 1 and 9 or 10), 'Fire Attack HP '..mode)
      check(room:getCardArea(shown) == ((mode == 'success' or chainLane) and Card.DiscardPile or Card.PlayerHand), 'Fire Attack shown-card area '..mode)
      check(room:getCardArea(cost) == (mode == 'cancel' and Card.PlayerHand or Card.DiscardPile), 'Fire Attack cost '..mode)
      check(not prevent, 'damage prevention consumed '..mode)
    end
    room:handleAddLoseSkills(player,'-ld__chenglue',nil,false,true)
    for _,deputy in ipairs((chainLane or tlCase) and {} or {false,true}) do
      local slot=deputy and 'deputyGeneral' or 'general'
      local mark=deputy and '__heg_deputy' or '__heg_general'
      room:changeHero(enemy,'ld__yanbaihu',false,deputy,false,false,false)
      room:setPlayerMark(enemy,mark,'ld__yanbaihu')
      check(enemy:hasSkill('ld__jilix'),'Jilix acquired '..slot)
      for _,mode in ipairs({'effect','remove'}) do
        clearHand(room,enemy); clearHand(room,player)
        room:setPlayerProperty(enemy,'hp',10)
        local id=give(room,player,function(c) return c.name=='slash' and c.color==Card.Red end)
        room:useCard{from=player,tos={enemy},card=Fk:getCardById(id),extraUse=true}
        check(enemy.hp==(mode=='effect' and 8 or 9),'Jilix HP '..slot..' '..mode)
        check(enemy[slot]==(mode=='effect' and 'ld__yanbaihu' or 'blank_shibing'),'Jilix slot '..slot..' '..mode)
        check(enemy:hasSkill('ld__jilix')==(mode=='effect'),'Jilix skill '..slot..' '..mode)
      end
    end
    fk.qInfo('[TQS_QA_SKILL_PARITY] SUMMARY PASS')
    room:gameOver('')
  end,
})
director:addEffect(fk.TurnStart, {
  global = true, priority = 1000,
  can_trigger = function(self, event, target, player, data)
    local room = player.room
    return not ran and player == target and #room.players == config.maxPlayers
      and room:getSettings('roomName') == 'TQSQA/skill-parity/0x35'
      and table.every(room.players, function(p) return table.contains(config.allowedUsers, p._splayer:getScreenName()) end)
  end,
  on_trigger = function(self, event, target, player, data)
    ran = true
    local room = player.room
    check(player == room.players[1] and room.card_wire_version == 1, 'chivalry first turn and v1')
    for _, p in ipairs(room.players) do clearFake(p); clearHand(room, p) end
    room:setPlayerProperty(player, 'phase', Player.Play)
    local liubei = room.players[2]
    room:setPlayerProperty(liubei, 'maxHp', 10)
    room:setPlayerProperty(liubei, 'hp', 10)
    room:setPlayerProperty(liubei, 'shield', 0)
    runChivalryPile(room, player, liubei)
    fk.qInfo('[TQS_QA_SKILL_PARITY] SUMMARY PASS')
    room:gameOver('')
  end,
})
extension:loadSkillSkels({director})
return extension
