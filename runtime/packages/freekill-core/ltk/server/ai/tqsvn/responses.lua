-- SPDX-License-Identifier: GPL-3.0-or-later

return function(SmartAI, AIGameLogic, AI, HegemonyViewAs, HegemonyMarks, markFallback, promptPart, nullificationTargetId, peachTargetId, safePlayerById, safeCardById, tryPhysicalCardUse, visitViewAsCards, replayViewAsCandidate, tryActiveSkillStrategies)
  -- Response-card requests can select a ViewAs skill (急救/龙胆/武圣 and
  -- similar) through the same dashboard handler.  Prefer a legal strategy
  -- reply; retain TrustAI's conservative physical-card fallback for skills that
  -- have no bounded strategy yet.
  local function tryViewAsResponse(self, pattern, selectTargets)
    if not self:isHegemonyAI() or not self.handler or type(self.handler.getUsingCard) ~= "function" then return end
    local expression = Exppattern:Parse(pattern)
    local names = self:getEnabledSkills()
    local selected = self:getSelectedSkill()
    if selected then table.insertIfNeed(names, selected) end
    table.sort(names)
    local best, bestValue, bestSkill
    for _, name in ipairs(names) do
      local rejected = self.mem and self.mem.rejectedResponseSkills
      local deferredCost = HegemonyViewAs.deferredCost(name)
      if deferredCost and (not best or -deferredCost > bestValue) then
        local skill = Fk.skills[name]
        if skill and skill.pattern and expression:matchExp(skill.pattern) then
          if self:getSelectedSkill() ~= name then self:selectSkill(name, true) end
          if self:getSelectedSkill() == name then
            local reply = self:doOKButton()
            if reply ~= "" then best, bestValue, bestSkill = reply, -deferredCost, name end
          end
          self:unSelectAll()
        end
      elseif not deferredCost and ((rejected and rejected[name]) or not self:findStrategyOfSkill(AI.ActiveStrategy, name)) then
        visitViewAsCards(self, name, function(card, interaction, subcards)
          if not expression:match(card) then return end
          local value = 0
          if selectTargets and not self:okButtonEnabled() then
            local cardSkill = card:getSkill(self.player)
            local strategy = cardSkill and self:findStrategyOfSkill(AI.CardSkillStrategy, cardSkill.name)
            if not strategy then return end
            local targets
            targets, value = strategy:chooseTargets(self)
            self:unSelectAllTargets()
            if value < 0 and self.handler.cancelable ~= false then return end
            for _, target in ipairs(targets) do self:selectTarget(target, true) end
          end
          value = value - (HegemonyMarks.conversionCost(name, interaction) or HegemonyViewAs.cost(self, name, card, subcards))
          if not best or value > bestValue then
            local reply = self:doOKButton()
            if reply ~= "" then best, bestValue, bestSkill = reply, value, name end
          end
          self:unSelectAllTargets()
        end)
      end
    end
    if best then
      self._last_ai_reply = best
      self._ai_metric_skill = bestSkill
    end
    return best
  end

  local function respondWithPhysicalCard(ai, pattern, rank)
    if ai.handler and ai.handler.skill_name then return end
    local cards = ai:getEnabledCards(pattern)
    local scores = {}
    local reserve = #cards > 1 and ai:isHegemonyAI() and ai.player:hasSkill("leiji")
      and ai.player:hasSkill("guidao")
    for _, id in ipairs(cards) do
      local card = Fk:getCardById(id)
      scores[id] = rank(card)
      if reserve and card.trueName == "jink" and card.suit == Card.Spade then
        scores[id] = scores[id] - 2
      end
    end
    table.sort(cards, function(a, b)
      return scores[a] > scores[b] or (scores[a] == scores[b] and a < b)
    end)
    for _, id in ipairs(cards) do
      ai:selectCard(id, true)
      local reply = ai:doOKButton()
      if reply ~= "" then return reply end
      ai:selectCard(id, false)
    end
  end

  local function dodgeRewardsEquip(ai, prompt)
    local prefix = promptPart(prompt, 1)
    local from = (prefix == "#slash-jink" or prefix == "#slash-jink-multi") and
      safePlayerById(ai.room, promptPart(prompt, 2))
    return from and ai:isEnemy(from) and table.find(from:getCardIds("e"), function(id)
      local card = safeCardById(id)
      return card and card.package and card.package.name == "nine_variations"
    end)
  end

  -- These conversions have a fixed cost, no menu, and can be used again on the
  -- next response. Leave other conversions to their own runtime policies.
  local repeatableResponseMaterials = {
    qingguo = 1, longdan = 1, hs__longdan = 1, wusheng = 1, hs__wusheng = 1, ["spear_skill&"] = 2,
  }

  -- Count disjoint material sets. A physical response and a conversion may
  -- represent the same card, and two Spear responses cannot share material.
  local function reserveIncompleteResponse(ai, data)
    if not ai:isHegemonyAI() or not ai.handler or not ai.handler.scene or ai.handler.skill_name then return false end
    local pattern, prompt = data[2], data[3]
    local prefix = promptPart(prompt, 1)
    local index, total
    if prefix == "#slash-jink-multi" then
      index, total = tonumber(promptPart(prompt, 4)), tonumber(promptPart(prompt, 5))
    elseif prefix == "#AskForResponseMultiCard" then
      local expected = promptPart(prompt, 4)
      if expected == "slash" or expected == "jink" then
        index, total = tonumber(promptPart(prompt, 5)), tonumber(promptPart(prompt, 6))
      end
    end
    if not index or not total or index % 1 ~= 0 or total % 1 ~= 0 or index < 1 or index >= total then return false end
    local cards = ai:getEnabledCards(pattern)
    if #cards >= total - index + 1 then return false end
    if prefix == "#slash-jink-multi" and dodgeRewardsEquip(ai, prompt) and table.find(cards, function(id)
      return Fk:getCardById(id).name == "rob__jink"
    end) then return false end
    local expression = Exppattern:Parse(pattern)
    -- Rebuild the plan from this request. A response can change the next
    -- request's hand, weapon or skills before the server asks again.
    local mayChange = false
    for _, skill in ipairs(ai.player:getAllSkills()) do
      local skeleton = skill:getSkeleton()
      for _, effect in ipairs(skeleton and skeleton.effect_spec_list or Util.DummyTable) do
        local event = effect[1]
        if event == fk.CardResponding or event == fk.CardRespondFinished or event == fk.CardUseFinished or
            event == fk.CardUsing or event == fk.AfterCardsMove then
          mayChange = true
        end
      end
    end

    local options = table.map(cards, function(id) return {materials = {id}, cost = ai:getCardValue(id)} end)
    local weapons = {}
    for _, weapon in ipairs(ai.player:getEquipCards(Card.SubtypeWeapon)) do
      if weapon.name == "spear" then table.insert(weapons, weapon:getEffectiveId()) end
    end
    for name in pairs(ai.handler.scene:getAllItems("SkillButton")) do
      local skill = Fk.skills[name]
      if skill and skill:isInstanceOf(ViewAsSkill) and skill.pattern and expression:matchExp(skill.pattern) then
        local size = repeatableResponseMaterials[name]
        if not size or skill.interaction or skill.sub_data or skill.click_count then
          mayChange = true
        elseif table.contains(ai:getEnabledSkills(), name) then
          ai:selectSkill(name, true)
          local initial = #ai:getEnabledCards()
          ai:unSelectAll()
          -- visitViewAsCards gives ordinary skills 64 nodes. These limits fit
          -- the entire selection tree inside that bound for these recipes.
          if initial > (size == 1 and 32 or 6) then return false end
          local seen = {}
          visitViewAsCards(ai, name, function(card)
            if not expression:match(card) or not ai:okButtonEnabled() then return end
            local materials = ai:getSelectedCards()
            local sorted = table.simpleClone(materials)
            table.sort(sorted)
            local key = table.concat(sorted, "+")
            if not seen[key] then
              local cost = 0
              for _, id in ipairs(materials) do cost = cost + ai:getCardValue(id) end
              seen[key] = true
              table.insert(options, {materials = materials, skill = name, cost = cost,
                requires = name == "spear_skill&" and weapons or nil})
            end
          end)
        end
      end
    end

    -- Keep known one-card resources first, then select a conversion that is
    -- part of a complete answer rather than blindly picking the first pair.
    table.sort(options, function(a, b)
      if #a.materials ~= #b.materials then return #a.materials < #b.materials end
      if (a.skill == nil) ~= (b.skill == nil) then return a.skill == nil end
      if a.cost ~= b.cost then return a.cost < b.cost end
      if a.materials[1] ~= b.materials[1] then return a.materials[1] < b.materials[1] end
      if a.materials[2] ~= b.materials[2] then return a.materials[2] < b.materials[2] end
      return (a.skill or "") < (b.skill or "")
    end)
    local used, budget = {}, 512
    local function pack(remaining)
      if remaining == 0 then return true end
      for _, option in ipairs(options) do
        budget = budget - 1
        if budget <= 0 then return false end
        if (not option.requires or table.find(option.requires, function(id) return not used[id] end)) and
            not table.find(option.materials, function(id) return used[id] end) then
          for _, id in ipairs(option.materials) do used[id] = true end
          if pack(remaining - 1) then return true, option end
          for _, id in ipairs(option.materials) do used[id] = nil end
        end
      end
      return false
    end
    local remaining = total - index + 1
    if #options < remaining then return not mayChange end
    local possible, option = pack(remaining)
    if not possible then return not mayChange and budget > 0 end
    if option.skill then
      return false, replayViewAsCandidate(ai, option.skill, {
        card = {skill = option.skill, subcards = option.materials},
        targets = {},
      })
    end
    ai:selectCard(option.materials[1], true)
    local reply = ai:doOKButton()
    ai:unSelectAll()
    return false, reply ~= "" and reply or nil
  end

  local function currentCardEffect(ai)
    local logic = ai.room and ai.room.logic
    local event = logic and logic.getCurrentEvent and logic:getCurrentEvent()
    if not event or type(event.findParent) ~= "function" then return end
    event = event:findParent(GameEvent.CardEffect, true)
    return event and event.data
  end

  function SmartAI:estimatePublicCardEffect(effect, target)
    if not effect or not effect.card or not target then return end
    if effect.card.sub_type == Card.SubtypeDelayedTrick then
      return -AIGameLogic.delayedTrickPressure(effect.card, target) * self:getFactionAttitude(target)
    end
    local skill = effect.card.skill
    local strategy = skill and self:findStrategyOfSkill(AI.CardSkillStrategy, skill.name)
    if not strategy then return end
    local estimate = table.simpleClone(effect)
    estimate.from, estimate.to, estimate.card = effect.from, target, effect.card
    estimate.extra_data = effect.extra_data and table.simpleClone(effect.extra_data)
    return self:getBenefitOfEvents(function(simulation)
      if not simulation:isCardEffectBlocked(estimate.card, target, estimate.from) then
        simulation:predictCardEffect(strategy, estimate)
      end
    end)
  end

  function SmartAI:shouldNullifyFaction(effect)
    local current = effect and effect.to
    if not self:isHegemonyAI() or not current or current.kingdom == "unknown" then return false end
    local H = require "packages.hegemony.util"
    local targets = effect.tos or Util.DummyTable
    local position = table.indexOf(targets, current)
    if position < 1 or position >= #targets then return false end
    local alreadyNullified = effect.use and effect.use.nullifiedTargets or Util.DummyTable
    local useful = false
    for index = position + 1, #targets do
      local target = targets[index]
      if not target.dead and not table.contains(alreadyNullified, target) and
          H.compareKingdomWith(target, current) then
        local value = self:estimatePublicCardEffect(effect, target)
        if type(value) ~= "number" or value >= 0 then return false end
        useful = true
      end
    end
    return useful
  end

  -- Counter-nullifications have no player target. Follow the server's live
  -- effect links so the actual trick and its public target decide the sign.
  local function liveNullificationBenefit(ai)
    local effect = currentCardEffect(ai)
    local sign, seen, againstTrick = 1, {}, true
    while effect and effect.card and effect.card.trueName == "nullification" do
      if seen[effect] then return 0 end
      seen[effect], sign = true, -sign
      effect = effect.responseToEvent
      againstTrick = false
    end
    if not effect then return end
    local value = ai:estimatePublicCardEffect(effect, effect.to)
    if type(value) == "number" then return sign * value, againstTrick and effect or nil, effect end
  end

  function SmartAI:handleAskForResponseCard(data)
    if type(data) ~= "table" or type(data[2]) ~= "string" then
      markFallback(self, "malformed_data")
      return ""
    end
    local reserve, planned = reserveIncompleteResponse(self, data)
    if reserve then return "" end
    if planned then return planned end
    local expected = promptPart(data[3], 1) == "#AskForResponseMultiCard" and promptPart(data[3], 4) or data[2]
    if self:isHegemonyAI() and (expected == "slash" or expected == "jink") then
      local reply = respondWithPhysicalCard(self, data[2], function(card)
        return card.name == expected and 1 or 0
      end)
      if reply then return reply end
    end
    local reply = tryActiveSkillStrategies(self)
    if reply then return reply end
    local physical = TrustAI.handleAskForResponseCard(self, data)
    if physical ~= "" then return physical end
    self:unSelectAll()
    return tryViewAsResponse(self, data[2]) or ""
  end

  function SmartAI:handleAskForUseCard(data)
    if type(data) ~= "table" or type(data[2]) ~= "string" then
      markFallback(self, "malformed_data")
      return ""
    end
    local card_ids = self:getEnabledCards()
    local skill_name, pattern, prompt = data[1], data[2], data[3]
    local extra_data = type(data[5]) == "table" and data[5] or {}
    local hegemony = self:isHegemonyAI()
    local reserve, planned = reserveIncompleteResponse(self, data)
    if reserve then return "" end
    if planned then return planned end
    local rescue = hegemony and (extra_data.analepticRecover == true or
      promptPart(prompt, 1) == "#AskForPeaches" or promptPart(prompt, 1) == "#AskForPeachesSelf")
    if rescue then
      local id = promptPart(prompt, 1) == "#AskForPeachesSelf" and self.player.id or
        (extra_data.must_targets and extra_data.must_targets[1]) or peachTargetId(prompt)
      local target = safePlayerById(self.room, id)
      local relation = target and self:getFactionRelation(target)
      if not relation or not self:shouldProtect(target, relation) then return "" end
      -- Avoid spending a rescue on a temporary partner when we are also
      -- vulnerable or the first Peach alone cannot pull them out of dying.
      if relation.strategic == "counterweight" and (self.player.hp <= 1 or target.hp < 0) then return "" end
      local reply = respondWithPhysicalCard(self, pattern, function(card)
        return target == self.player and card.trueName == "analeptic" and 1 or 0
      end)
      return reply or tryActiveSkillStrategies(self) or tryViewAsResponse(self, pattern) or ""
    end
    local prefix = promptPart(prompt, 1)
    if pattern == "jink" or (hegemony and (prefix == "#slash-jink" or prefix == "#slash-jink-multi")) then
      if hegemony then
        local reward = dodgeRewardsEquip(self, prompt)
        local reply = respondWithPhysicalCard(self, pattern, function(card)
          return card.name == "rob__jink" and (reward and 1 or -1) or 0
        end)
        return reply or tryActiveSkillStrategies(self) or tryViewAsResponse(self, pattern) or ""
      end
      -- A native BOT may hold non-Jink cards before its reserved Jink.  Filter
      -- through the server-provided pattern before selecting; trying the first
      -- hand card made a legal Jink response look like a no-decision fallback.
      for _, id in ipairs(self:getEnabledCards(pattern)) do
        self:selectCard(id, true) -- 默认按下卡牌后直接可确定 懒得管了
        local reply = self:doOKButton()
        if reply ~= "" then return reply end
        self:selectCard(id, false)
      end
      return tryActiveSkillStrategies(self) or tryViewAsResponse(self, pattern) or ""
    elseif pattern == "nullification" then
      local liveBenefit, effect, root
      if hegemony then liveBenefit, effect, root = liveNullificationBenefit(self) end
      if type(liveBenefit) == "number" then
        if liveBenefit >= 0 then return "" end
        -- A counter-counter can restore a weak single-target trick. Save
        -- the last physical counter unless an endangered seat is involved.
        if not effect and root and root.to and root.to.hp and root.to.hp > 2
            and root.card and (root.card.trueName == "snatch" or root.card.trueName == "dismantlement")
            and liveBenefit > -6 and #card_ids == 1 and #self.room.alive_players > 2 then return "" end
        local preferFaction = effect ~= nil and self:shouldNullifyFaction(effect)
        -- Preserve a sole counter for a later serious threat. This threshold
        -- only applies to the original effect on a healthy seat.
        if effect and effect.to and effect.to.hp > 2 and not preferFaction and liveBenefit > -10
            and #card_ids == 1 and #self.room.alive_players > 2 and effect.card
            and effect.card.sub_type ~= Card.SubtypeDelayedTrick then return "" end
        local reply = respondWithPhysicalCard(self, pattern, function(candidate)
          local faction = candidate.name == "heg__nullification"
          return faction == preferFaction and 1 or 0
        end)
        return reply or tryActiveSkillStrategies(self) or tryViewAsResponse(self, pattern) or ""
      end
      if hegemony and promptPart(prompt, 1) == "#AskForNullificationWithoutTo" then return "" end
      local from, to, card
      if extra_data.effectFrom then
        from = safePlayerById(self.room, extra_data.effectFrom)
        if extra_data.effectCardId then
          card = safeCardById(extra_data.effectCardId)
        end
      elseif extra_data.effectCardId then
        card = safeCardById(extra_data.effectCardId)
      end
      to = extra_data.effectTo or nullificationTargetId(prompt)
      if to then
        to = safePlayerById(self.room, to)
      end
      if not to then
        markFallback(self, "malformed_prompt")
        return ""
      end
      local should_use = false
      if hegemony and card and card.sub_type == Card.SubtypeDelayedTrick then
        should_use = self:estimatePublicCardEffect({card = card}, to) < 0
      elseif from and card then
        local benefit = self:getBenefitOfEvents(function(logic)
          logic:useCard{
            from = from,
            tos = { to },
            card = card,
          }
        end)
        should_use = benefit < 0
      else
        should_use = to and self:shouldProtect(to) or false
      end
      if should_use then
        local skill_reply = tryActiveSkillStrategies(self)
        if skill_reply then return skill_reply end
        for _, id in ipairs(card_ids) do
          self:selectCard(id, true)
          local reply = self:doOKButton()
          if reply ~= "" then return reply end
          self:selectCard(id, false)
        end
        return tryViewAsResponse(self, pattern) or ""
      end
      return ""
    elseif pattern:startsWith("peach") then
      local to = type(prompt) == "string" and prompt:startsWith("#AskForPeachesSelf")
        and self.player.id or peachTargetId(prompt)
      if to then
        to = safePlayerById(self.room, to)
        if to and self:shouldProtect(to) then
          local skill_reply = tryActiveSkillStrategies(self)
          if skill_reply then return skill_reply end
          for _, cd in ipairs(card_ids) do
            self:selectCard(cd, true)
            local reply = self:doOKButton()
            if reply ~= "" then return reply end
            self:selectCard(cd, false)
          end
          return tryViewAsResponse(self, pattern) or ""
        end
      end
      return ""
    end

    if hegemony and pattern == "slash" then
      local effect = currentCardEffect(self)
      local collateral = promptPart(prompt, 1) == "#collateral-slash" or
        (effect and effect.card and effect.card.name == "collateral")
      if collateral then
        for _, id in ipairs(type(extra_data.must_targets) == "table" and extra_data.must_targets or {}) do
          local target = safePlayerById(self.room, id)
          if target and self:shouldProtect(target) then return "" end
        end
      end
      local physical = tryPhysicalCardUse(self, pattern, card_ids)
      if physical then return physical end
    end

    -- Explicit AskForUseCard requests (not only PlayCard) can expose ViewAs
    -- skills such as 武圣/乱击/火计.  Their registered strategies perform the
    -- target and resource comparison; physical-card candidates below retain
    -- precedence when they already have a dedicated card AI.
    local viewas_reply = tryActiveSkillStrategies(self)
    if viewas_reply then return viewas_reply end

    local skill_ai_list = {}
    for _, id in ipairs(card_ids) do
      local cd = safeCardById(id)
      if cd and cd.skill then
        local ai = fk.ai_skills[cd.skill.name]
        if ai then
          table.insertIfNeed(skill_ai_list, ai)
        end
      end
    end
    for _, sname in ipairs(self:getEnabledSkills()) do
      local ai = fk.ai_skills[sname]
      if ai then
        table.insertIfNeed(skill_ai_list, ai)
      end
    end
    if self._debug then
      verbose(1, "======== use-card evaluation started candidates=%d ========", #skill_ai_list)
    end

    local value_func = function(ai)
      if not ai then return -500 end
      local val = ai:getEstimatedBenefit(self)
      return val or 0
    end

    local best_ret, best_val = "", -100000
    for _, ai, val in fk.sorted_pairs(skill_ai_list, value_func) do
      if self._debug then
        verbose(1, "[*] 考虑 %s (预估收益%g)", ai.skill.name, val)
      end
      self:selectSkill(ai.skill.name, true)
      local ret, real_val = ai:think(self)
      if self._debug then
        verbose(1, "%s: result_type=%s value_type=%s", ai.skill.name, type(ret), type(real_val))
      end
      real_val = real_val or -100000
      if ret ~= nil and ret ~= "" and type(ret) ~= "table" then
        markFallback(self, "invalid_strategy_reply")
        ret = ""
        real_val = -100000
      end
      -- if ret and ret ~= "" then return ret end
      if best_val < real_val then
        if self._debug then
          verbose(1, "candidate replaced value=%g => %g", best_val, real_val)
        end
        best_ret, best_val = ret, real_val
      end
      self:unSelectAll()
    end
    if self._debug then
      verbose(1, "best use-card result_type=%s", type(best_ret))
    end
    if best_ret and best_ret ~= "" then return best_ret end
    -- A parent skill can ask for a normal Slash (or another physical card) in
    -- an AskForUseCard request.  The skill strategy list is intentionally about
    -- ViewAs/active strategies, so finish with the native physical-card path
    -- before classifying the request as no_strategy.
    local physical_reply = (not hegemony or pattern ~= "slash") and
      tryPhysicalCardUse(self, pattern, card_ids)
    if physical_reply then return physical_reply end
    local generic_reply = tryViewAsResponse(self, pattern, true)
    if generic_reply then return generic_reply end
    if #skill_ai_list == 0 then markFallback(self, "no_strategy") end
    return ""
  end
end
