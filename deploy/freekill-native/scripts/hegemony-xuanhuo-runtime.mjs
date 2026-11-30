import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const pinnedHash = 'ce4948ab5b2d62eed8ad49274799f345dd6d6ae6ae5633046c6cd8471fadb217';
const broken = '          table.insert("-" .. skillName)\n';
const fixed = '          table.insert(detachList, "-" .. skillName)\n';
const digest = source => createHash('sha256').update(source).digest('hex');
const attachmentHash = 'be9ddfff42e765ae4a03c058a507a4b502d54eec93d60e97d4416e1122997a9f';
const patchedAttachmentHash = '308d4c775afed07ef4ee47ecbbe65226c7719323cb61c98785cd3448c1c695a7';
const attachmentEdits = [
  ['  attached_skill_name = "ld__xuanhuo_other&",\n', ''],
  ['local spec = {', 'local attachedSkill = "ld__xuanhuo_other&"\n\nlocal spec = {'],
  ['xuanhuo.attached_skill_name', 'attachedSkill'],
  [`local addLoseEffect = function (self, player)
  local room = player.room
  for _, p in ipairs(room.alive_players) do
    if p ~= player and H.compareKingdomWith(player, p) then
      room:handleAddLoseSkills(p, attachedSkill, nil, false, true)
    end
  end
end
xuanhuo:addAcquireEffect(addLoseEffect)
xuanhuo:addLoseEffect(addLoseEffect)`, `local function updateAfterSkillChange(self, player)
  spec.on_refresh(self, nil, player, player)
end
xuanhuo:addAcquireEffect(updateAfterSkillChange)
xuanhuo:addLoseEffect(updateAfterSkillChange)`],
];

export function updateXuanhuoRuntime(hegemony, mode = '--apply') {
  assert.ok(mode === '--apply' || mode === '--check');
  const file = path.join(hegemony, 'pkg/power/skills/xuanhuo_other.lua');
  assert.equal(fs.realpathSync(file), file, 'Refusing symlinked Xuanhuo source');
  const source = fs.readFileSync(file, 'utf8');
  if (source.includes(fixed)) {
    assert.equal(digest(source.replace(fixed, broken)), pinnedHash, 'Xuanhuo compatibility source drift');
  } else {
    assert.equal(mode, '--apply', 'Xuanhuo reveal fix is missing');
    assert.equal(digest(source), pinnedHash, 'Xuanhuo pinned source drift');
    assert.equal(source.split(broken).length, 2);
    fs.writeFileSync(file, source.replace(broken, fixed));
  }

  // The generic attachment mechanic distributes the skill to every seat.
  // Xuanhuo already computes eligibility from all revealed faction holders.
  const attachmentFile = path.join(hegemony, 'pkg/power/skills/xuanhuo.lua');
  assert.equal(fs.realpathSync(attachmentFile), attachmentFile, 'Refusing symlinked Xuanhuo source');
  const attachmentSource = fs.readFileSync(attachmentFile, 'utf8');
  if (digest(attachmentSource) === attachmentHash) {
    assert.equal(mode, '--apply', 'Xuanhuo attachment fix is missing');
    const patched = attachmentEdits.reduce((lua, [before, after]) => lua.replaceAll(before, after), attachmentSource);
    assert.equal(digest(patched), patchedAttachmentHash, 'Unexpected Xuanhuo attachment patch');
    fs.writeFileSync(attachmentFile, patched);
  } else {
    assert.equal(digest(attachmentSource), patchedAttachmentHash, 'Xuanhuo attachment source drift');
  }
}
