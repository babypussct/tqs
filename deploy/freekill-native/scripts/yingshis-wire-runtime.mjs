import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

// Keep these exact additions composable with the reviewed card-wire guards.
const roomAnchor = `function ServerRoomBase:projectCardWire(seat, physical, command, data, batch)
  return require("server.card_wire_projection").project(
    self, seat, physical, command, data, batch)
end`;
const dispatchAnchor = '    pending[#pending + 1] = { physical = physical, payload = payload, counted = counted }';
const dispatchSendAnchor = '    item.physical:doNotify(command, item.payload)';
const reconnectStageAnchor = '  local ok, payload, negotiation = pcall(function()';
const reconnectReturnAnchor = `    return cbor.encode(projected), cbor.encode {
      protocol = "TQS_HEG_CARD_WIRE", cardWireVersion = 1, mode = "new_heg_mode",
    }`;
const reconnectSendAnchor = `  physical:doNotify("CardWireNegotiated", negotiation)
  physical:doNotify(command, payload)`;
const requestAnchor = '  controller:doRequest(self.command, jsonData, self.timeout, self.timestamp)';

const edits = [
  ['lua/server/roombase.lua', roomAnchor, roomAnchor + `

function ServerRoomBase:stageYingshisWire(seat, physical, force)
  assert(self.card_wire_version == 1 and self:hasCardWireCapability(physical),
    "YingshisViews requires a negotiated physical connection")
  return require("server.card_wire_projection").stageYingshis(self, seat, physical, force)
end

function ServerRoomBase:sendYingshisWire(physical, staged)
  return require("server.card_wire_projection").sendYingshis(self, physical, staged)
end`],
  ['lua/server/serverplayer_base.lua', dispatchAnchor, `    local yingshis
    if privateWire and room.stageYingshisWire then
      yingshis = room:stageYingshisWire(self, physical, command == "ChangeSelf")
    end
    pending[#pending + 1] = { physical = physical, payload = payload, counted = counted, yingshis = yingshis }`],
  ['lua/server/serverplayer_base.lua', dispatchSendAnchor, dispatchSendAnchor + `
    if item.yingshis then room:sendYingshisWire(item.physical, item.yingshis) end`],
  ['lua/server/serverplayer_base.lua', reconnectStageAnchor,
    '  local ok, payload, negotiation, yingshis = pcall(function()'],
  ['lua/server/serverplayer_base.lua', reconnectReturnAnchor, reconnectReturnAnchor +
    ', room.stageYingshisWire and room:stageYingshisWire(self, physical, true)'],
  ['lua/server/serverplayer_base.lua', reconnectSendAnchor, reconnectSendAnchor + `
  if yingshis then room:sendYingshisWire(physical, yingshis) end`],
  ['lua/server/roombase.lua', '    local ok, payload, negotiation = pcall(function()\n      local projected = self:projectCardWire(observee, player, "Observe", summary, batch)',
    '    local ok, payload, negotiation, yingshis = pcall(function()\n      local projected = self:projectCardWire(observee, player, "Observe", summary, batch)'],
  ['lua/server/roombase.lua', `      return cbor.encode(projected), cbor.encode {
        protocol = "TQS_HEG_CARD_WIRE", cardWireVersion = 1, mode = "new_heg_mode",
      }`, `      return cbor.encode(projected), cbor.encode {
        protocol = "TQS_HEG_CARD_WIRE", cardWireVersion = 1, mode = "new_heg_mode",
      }, self.stageYingshisWire and self:stageYingshisWire(observee, player, true)`],
  ['lua/server/roombase.lua', '    player:doNotify("Observe", payload)',
    '    player:doNotify("Observe", payload)\n    if yingshis then self:sendYingshisWire(player, yingshis) end'],
  ['lua/server/request.lua', '  if not table.contains(player._observers, controller) then',
    '  local switchedView = false\n  if not table.contains(player._observers, controller) then'],
  ['lua/server/request.lua', '      controller:doNotify("ChangeSelf", cbor.encode(player.id))',
    '      switchedView = true\n      controller:doNotify("ChangeSelf", cbor.encode(player.id))'],
  ['lua/server/request.lua', requestAnchor, `  if self.room.card_wire_version == 1 and self.room.stageYingshisWire and
      controller:getState() ~= fk.Player_Robot then
    local staged = self.room:stageYingshisWire(player, controller, switchedView)
    if staged then self.room:sendYingshisWire(controller, staged) end
  end
` + requestAnchor],
];

export function normalizeYingshisWire(source, relative) {
  for (const [file, before, after] of edits) {
    if (file === relative && source.includes(after)) {
      assert.equal(source.split(after).length, 2, 'duplicate Yingshis wire hook');
      source = source.replace(after, before);
    }
  }
  return source;
}

export function updateYingshisWire(core, mode = '--apply') {
  assert.ok(mode === '--apply' || mode === '--check');
  const files = new Map();
  for (const [relative, before, after] of edits) {
    const file = path.join(core, relative);
    assert.equal(fs.realpathSync(file), file, 'Yingshis wire hook must not be a symlink');
    let source = files.get(file) ?? fs.readFileSync(file, 'utf8');
    if (!source.includes(after)) {
      assert.equal(mode, '--apply', `Yingshis wire hook missing: ${relative}`);
      assert.equal(source.split(before).length, 2, `Yingshis wire source anchor drifted: ${relative}`);
      source = source.replace(before, after);
    }
    assert.equal(source.split(after).length, 2, `duplicate Yingshis wire hook: ${relative}`);
    files.set(file, source);
  }
  if (mode === '--apply') for (const [file, source] of files) fs.writeFileSync(file, source);
}
