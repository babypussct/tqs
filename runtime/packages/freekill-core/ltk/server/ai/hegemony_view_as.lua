-- SPDX-License-Identifier: GPL-3.0-or-later

local HegemonyViewAs = {}

local profiles = {
  guose = { reserve = 18 },
  guishu = { reserve = 20 },
  hs__duanliang = { reserve = 20 },
  hs__shuangxiong = { reserve = 22 },
  ld__jixi = { reserve = 38 },
  qingguo = { reserve = 0 },
  weijing = { reserve = 62 },
  heg__yinsha = { reserve = 50, materialWeight = 18 },
  heg__bingxin = { reserve = 12, draw = 24, reveal = 7 },
  m_heg__miewu = { reserve = 58, draw = 26 },
  heg__xiace = { reserve = 22 },
  heg__yimie = { reserve = 34 },
  heg__yinfu = { reserve = 50 },
  ld__aocai = { reserve = 82, deferred = true },
  ld__chenglue = { reserve = 22 },
  ld__diaogui = { reserve = 30, formationDraw = true },
  ld__yigui = { reserve = 58, templateOnly = true },
  m_heg__duoshi = { reserve = 22, materialWeight = 9 },
  m_heg__tianfu = { reserve = 21 },
  ol_heg__daohuo = { reserve = 28 },
}

function HegemonyViewAs.hasProfile(name)
  return profiles[name] ~= nil
end

function HegemonyViewAs.deferredCost(name)
  local profile = profiles[name]
  return profile and profile.deferred and profile.reserve
end

function HegemonyViewAs.cost(ai, name, card, selected)
  local profile = profiles[name]
  local cost = profile and profile.reserve or 35
  local weight = profile and profile.materialWeight or 12
  local seen = {}
  if profile and profile.templateOnly then selected = Util.DummyTable end
  for _, ids in ipairs({ selected, Card:getIdList(card), card.fake_subcards or Util.DummyTable }) do
    for _, id in ipairs(ids) do
      if not seen[id] then
        seen[id] = true
        cost = cost + weight * ai:getCardValue(id)
      end
    end
  end
  if profile then
    cost = cost - (profile.draw or 0)
    if profile.reveal then
      cost = cost + profile.reveal * ai.player:getHandcardNum()
    end
    if profile.formationDraw then
      local H = require "packages.hegemony.util"
      for _, player in ipairs(ai.room.alive_players) do
        if player.kingdom ~= "unknown" and H.inFormationRelation(player, ai.player) then
          cost = cost - 55 * ai:getFactionAttitude(player)
        end
      end
    end
  end
  return cost
end

return HegemonyViewAs
