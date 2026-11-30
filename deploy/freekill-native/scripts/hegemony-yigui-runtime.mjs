import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const pinnedHash = '896fe7c153791ed024f8223b8e51e112ec76ca1bdcb027d6cf5cff67a7be9fc7';
const misplacedCallback = `  on_lose = function(self, player, is_death)
    local room = player.room
    room:returnToGeneralPile(U.getPrivateMark(player, "&ld__hun"))
    room:setPlayerMark(player, "@[private]&ld__hun", 0)
  end,
`;
const loseEffect = `yigui:addLoseEffect(function(self, player, is_death)
    local room = player.room
    room:returnToGeneralPile(U.getPrivateMark(player, "&ld__hun"))
    room:setPlayerMark(player, "@[private]&ld__hun", 0)
end)

`;
const lossAnchor = '--排除目标\n';
const digest = source => createHash('sha256').update(source).digest('hex');

// The pinned core only invokes skeleton loss callbacks registered by
// addLoseEffect. The two identical trigger-spec callbacks are otherwise inert.
export function updateYiguiRuntime(hegemony, mode = '--apply') {
  assert.ok(mode === '--apply' || mode === '--check');
  const file = path.join(hegemony, 'pkg/transformation/skills/yigui.lua');
  assert.equal(fs.realpathSync(file), file, 'Refusing symlinked Yigui source');
  const source = fs.readFileSync(file, 'utf8');
  if (source.includes(loseEffect)) {
    assert.equal(source.split(loseEffect).length, 2);
    assert.equal(source.includes(misplacedCallback), false);
    // Reconstruct the frozen bytes to verify that only this seam changed.
    const original = source.replace(loseEffect, '')
      .replace('  end,\n})\n\nyigui:addEffect(fk.PreCardUse', '  end,\n' + misplacedCallback + '})\n\nyigui:addEffect(fk.PreCardUse')
      .replace('  end,\n})\n\n' + lossAnchor, '  end,\n' + misplacedCallback + '})\n\n' + lossAnchor);
    assert.equal(digest(original), pinnedHash, 'Yigui compatibility source drift');
    return;
  }
  assert.equal(mode, '--apply', 'Yigui loss callback is missing');
  assert.equal(digest(source), pinnedHash, 'Yigui pinned source drift');
  assert.equal(source.split(misplacedCallback).length, 3);
  assert.equal(source.split(lossAnchor).length, 2);
  fs.writeFileSync(file, source.replaceAll(misplacedCallback, '').replace(lossAnchor, loseEffect + lossAnchor));
  updateYiguiRuntime(hegemony, '--check');
}
