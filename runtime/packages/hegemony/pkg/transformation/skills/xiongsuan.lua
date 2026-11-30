
local xiongsuan = fk.CreateSkill{
  name = "xiongsuan",
  tags = { Skill.Limited },
}

Fk:loadTranslationTable{
  ["xiongsuan"] = "凶算",
  [":xiongsuan"] = "限定技，出牌阶段，你可以弃置一张手牌并选择与你势力相同的一名角色，"..
  "你对其造成1点伤害，然后你摸三张牌，选择其一个已发动过的限定技，令该技能于此回合结束后视为未发动过。",

  ["#xiongsuan"] = "凶算：弃一张手牌，对一名角色造成1点伤害，你摸三张牌并重置其一个限定技",
  ["#xiongsuan-reset"] = "凶算：请重置 %dest 的一项技能",

  ["$xiongsuan1"] = "此战虽凶，得益颇高。",
  ["$xiongsuan2"] = "谋算计策，吾二人尚有险招。",
}

local H = require "packages.hegemony.util"

xiongsuan:addEffect("active", {
  anim_type = "offensive",
  can_use = function(self, player)
    return player:usedSkillTimes(xiongsuan.name, Player.HistoryGame) == 0
  end,
  card_num = 1,
  target_num = 1,
  card_filter = function(self, player, to_select, selected)
    return #selected == 0 and table.contains(player:getCardIds("h"), to_select) and not player:prohibitDiscard(to_select)
  end,
  target_filter = function(self, player, to_select, selected)
    return #selected == 0 and H.compareKingdomWith(to_select, player)
  end,
  on_use = function (self, room, effect)
    local player = effect.from
    local target = effect.tos[1]
    room:throwCard(effect.cards, xiongsuan.name, player, player)
    if player.dead or target.dead then return false end
    room:damage{
      from = player,
      to = target,
      damage = 1,
      skillName = xiongsuan.name,
    }
    if player.dead then return false end
    player:drawCards(3, xiongsuan.name)
    if player.dead or target.dead then return false end
    local skills = table.filter(target.player_skills, function(s)
      return s:hasTag(Skill.Limited) and target:usedSkillTimes(s.name, Player.HistoryGame) > 0
    end)
    if #skills == 0 then return false end
    local skillNames = table.map(skills, Util.NameMapper)
    local skill = room:askToChoice(player, {
      choices = skillNames,
      skill_name = xiongsuan.name,
      prompt = "#xiongsuan-reset::" .. target.id,
    })
    room:sendLog{
      type = "#Choice",
      from = player.id,
      arg = skill,
    }
    room:setPlayerMark(player, "xiongsuan-turn", { skill, target })
  end,
})

xiongsuan:addEffect(fk.TurnEnd, {
  mute = true,
  is_delay_effect = true,
  can_trigger = function(self, event, target, player, data)
    return target == player and player:getMark("xiongsuan-turn") ~= 0
  end,
  on_use = function(self, event, target, player, data)
    local mark = player:getTableMark("xiongsuan-turn")
    local skill = mark[1]
    target = mark[2]
    target:addSkillUseHistory(skill, -1)
  end,
})

xiongsuan:addAI(Fk.Ltk.AI.newActiveStrategy {
  think = function(_, ai)
    local cards = ai:getEnabledCards()
    ai:sortCards(cards, "keep_value")
    local id = cards[1]
    if not id then return end
    ai:selectCard(id, true)
    local best, bestValue = nil, 0
    for _, target in ipairs(ai:getEnabledTargets()) do
      if target.hp >= 3 and ai:isFriend(target) then
        local limited = {}
        if target == ai.player then
          limited = target:getAllSkills()
        else
          for _, name in ipairs({ target.general, target.deputyGeneral }) do
            local general = name ~= "anjiang" and Fk.generals[name]
            if general then
              for _, skillName in ipairs(general:getSkillNameList(true)) do
                local skill = Fk.skills[skillName]
                if skill then table.insertIfNeed(limited, skill) end
              end
            end
          end
        end
        local reset = table.find(limited, function(skill)
          return skill.name ~= xiongsuan.name and skill:hasTag(Skill.Limited) and
            target:usedSkillTimes(skill.name, Player.HistoryGame) > 0
        end)
        local value = (reset and 165 or 0) + (target.shield > 0 and 55 or 0) - 16 * ai:getCardValue(id)
        ai:selectTarget(target, true)
        if ai:okButtonEnabled() and value > bestValue then best, bestValue = target, value end
        ai:selectTarget(target, false)
      end
    end
    if best then return { { id }, { best } }, bestValue end
  end,
})

xiongsuan:addAI(Fk.Ltk.AI.newChoiceStrategy {
  think = function(_, ai)
    return table.find(ai.data[1], function(name) return name ~= xiongsuan.name end) or ai.data[1][1]
  end,
})

return xiongsuan
