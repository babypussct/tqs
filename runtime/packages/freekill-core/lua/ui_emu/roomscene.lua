local common = require 'ui_emu.common'
local OKScene = require 'ui_emu.okscene'
local CardItem = common.CardItem
local Photo = common.Photo
local SkillButton = common.SkillButton

---@class RoomScene: OKScene
local RoomScene = OKScene:subclass("RoomScene")
RoomScene.scene_name = "Room"

---@param parent RequestHandler
function RoomScene:initialize(parent)
  OKScene.initialize(self, parent)
  local player = parent.player

  for _, p in ipairs(parent.room.alive_players) do
    self:addItem(Photo:new(self, p.id))
  end
  for _, cid in ipairs(player:getCardIds("h")) do
    self:addItem(CardItem:new(self, cid))
  end
  -- Hegemony and other modes expose selected-general skills as fake skills.
  -- They still participate in native response/nullification requests, so the
  -- request scene must expose their buttons alongside ordinary skills.
  local seenSkills = {}
  for _, skill in ipairs(table.connect(player:getAllSkills(), rawget(player, "_fake_skills") or Util.DummyTable)) do
    if not seenSkills[skill.name] and
        (skill:isInstanceOf(ActiveSkill) or skill:isInstanceOf(ViewAsSkill)) then
      seenSkills[skill.name] = true
      self:addItem(SkillButton:new(self, skill.name))
    end
  end
end

--- 取消选择此牌外的所有牌，一般用于选真牌使用
function RoomScene:unselectOtherCards(cid)
  local dat = { selected = false }
  for id, item in pairs(self:getAllItems("CardItem")) do
    if id ~= cid and item.selected ~= false then
      self:update("CardItem", id, dat)
    end
  end
end

--- 取消此目标外的所有目标
function RoomScene:unselectOtherTargets(pid)
  local dat = { selected = false }
  for id, item in pairs(self:getAllItems("Photo")) do
    if id ~= pid and item.selected ~= false then
      self:update("Photo", id, dat)
    end
  end
end

RoomScene.unselectAllCards = RoomScene.unselectOtherCards
RoomScene.unselectAllTargets = RoomScene.unselectOtherTargets

-- 若所有角色都不可选则将state设为normal; 反之只要有可选的就设candidate
-- 这样更美观
function RoomScene:updateTargetEnability(pid, enabled)
  self:update("Photo", pid, { enabled = not not enabled })
end

-- 这样更美观
function RoomScene:updateTargetState(target_fixed)
  local photoTab = self.items["Photo"]
  local photo_state = "normal"
  if target_fixed then
    for _, v in pairs(photoTab) do
      if v.enabled then
        photo_state = "candidate"
        break
      end
    end
  else
    photo_state = "candidate"
  end
  for id, _ in pairs(photoTab) do
    self:update("Photo", id, { state = photo_state })
  end
end

function RoomScene:disableAllTargets()
  for id, _ in pairs(self.items["Photo"]) do
    self:update("Photo", id, {
      state = "normal",
      selected = false,
      enabled = false,
    })
  end
end

return RoomScene
