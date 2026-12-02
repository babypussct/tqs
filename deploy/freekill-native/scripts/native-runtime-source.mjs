import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

export function editOnce(file, before, after, label, previousAfter) {
  const source = fs.readFileSync(file, 'utf8');
  if (source.includes(after)) return source;
  const anchor = previousAfter && source.includes(previousAfter) ? previousAfter : before;
  assert.equal(source.split(anchor).length, 2, `${label}: source anchor drifted`);
  const next = source.replace(anchor, after);
  fs.writeFileSync(file, next);
  return next;
}

function applyReviewedSections(file, reviewedFile, sections) {
  const reviewed = fs.readFileSync(reviewedFile, 'utf8');
  for (const [anchor, next, label, previous] of sections) {
    const start = reviewed.indexOf(anchor);
    const end = reviewed.indexOf(next, start + anchor.length);
    assert.ok(start >= 0 && end > start + anchor.length, `Missing reviewed source: ${label}`);
    editOnce(file, anchor + next, reviewed.slice(start, end) + next, label,
      previous && anchor + previous + next);
  }
}

export function updateRequestPacing(core, reviewedFile) {
  const previousDelay = `  if self.ai_start_time and room:getSettings("gameMode") == "new_heg_mode" then
    if self.ai_has_action and not room.game_finished then
      local pace = self.command == "PlayCard" and 280 or 140
      local remaining = pace - (os.getms() - self.ai_start_time) / 1000
      if remaining > 0 then room:delay(remaining) end
    end
    return
  end

`;
  applyReviewedSections(path.join(core, 'lua/server/request.lua'), reviewedFile, [
    ['    if use_ai then --使用人机或托管则ai接管\n', '      player.ai.command = self.command', 'track the bot play decision'],
    ['        reply = ai_reply\n', '      end\n    else\n', 'track a bot action'],
    ['  room.last_request = self\n\n', '  for _, isHuman in pairs(self.send_success) do', 'pace Hegemony bot actions', previousDelay],
  ]);
}

export function updateBotCardPresentation(core, reviewedFile) {
  applyReviewedSections(path.join(core, 'ltk/server/events/usecard.lua'), reviewedFile, [
    ['local UseCardEventWrappers = {} -- mixin\n\n', '---@return boolean', 'hold public bot cards'],
    ['    room:showVirtualCard(useCardData.card, useCardData.from, footnote, self.id)\n  end\n\n',
      '  if not useCardData.extraUse then', 'pace the revealed bot card'],
    ['    room:showVirtualCard(respondCardData.card, respondCardData.from, footnote, self.id)\n  end\n\n',
      '  logic:trigger(fk.CardResponding, from, respondCardData)', 'pace the revealed bot response'],
  ]);
}

export function updateRpcStreamSource(core) {
  // A clean EOF between RPC messages is the worker shutdown signal. A truncated
  // object still goes through the ordinary decoder and raises an error.
  editOnce(path.join(core, 'lua/server/rpc/cbor.lua'),
    '  return fh:read(len);', [
      '  if len == 0 then return "" end',
      '  local bytes = fh:read(len);',
      '  assert(type(bytes) == "string" and #bytes == len, "truncated CBOR payload");',
      '  return bytes;',
    ].join('\n'), 'strict CBOR payload length');
  editOnce(path.join(core, 'lua/server/rpc/stdio.lua'),
    '    if fk._rpc_finished then return "" end',
    '    if fk._rpc_finished then return n == 0 and "" or nil end',
    'RPC stdio EOF after finish');
  editOnce(path.join(core, 'lua/server/rpc/cbor.lua'),
    '  decode_file = read_object,', [
      '  decode_file = function(fh, opts)',
      '    local byte, err = fh:read(1)',
      '    if byte == nil then',
      '      assert(err == nil, "CBOR stream read failed")',
      '      return nil',
      '    end',
      '    local header = byte:byte()',
      '    return decoder[b_rshift(header, 5)](fh, header % 32, opts)',
      '  end,',
    ].join('\n'), 'clean RPC CBOR stream EOF');
}
