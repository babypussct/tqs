import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseChoicePrompt, validChoiceReply } from '../src/engine/choiceSelection';
import { GameConnection, type SocketHandlers } from '../src/engine/connection';
import { PacketType, encodePacket } from '../src/engine/packet';

const payload = [['main', 'deputy'], ['main', 'deputy', 'disabled'], [1, 2], false, 'reveal', 'Choose', false, false];

test('native choice limits reject disabled, duplicate, missing and excess selections', () => {
  const prompt = parseChoicePrompt(payload)!;
  assert.ok(prompt);
  assert.equal(validChoiceReply(prompt, ['main', 'deputy']), true);
  for (const invalid of [[], ['disabled'], ['main', 'main'], ['main', 'deputy', 'disabled'], 'main'])
    assert.equal(validChoiceReply(prompt, invalid), false);
  assert.equal(validChoiceReply({ ...prompt, cancelable: true }, []), true);
  const single = parseChoicePrompt([['transformDeputy', 'Cancel'], ['transformDeputy', 'Cancel'], [1, 1], true, 'overbearing_skill', '', false, true])!;
  assert.equal(validChoiceReply(single, []), false);
  assert.equal(validChoiceReply(single, ['Cancel']), true);
  assert.equal(validChoiceReply(single, ['transformDeputy']), true);
  assert.equal(parseChoicePrompt([['a'], ['a'], [2, 1], false, '', '', false, false]), null);
  assert.equal(parseChoicePrompt([['a', 'a'], ['a'], [1, 2], false, '', '', false, false]), null);
  assert.equal(parseChoicePrompt([['a'], ['b'], [1, 1], false, '', '', false, true]), null);
});

test('choice skill and prompt fields are bounded at the dialog boundary', () => {
  assert.equal(parseChoicePrompt([['ok'], ['ok'], [0, 1], false, 'x'.repeat(257), '', false, true]), null);
  assert.equal(parseChoicePrompt([['ok'], ['ok'], [0, 1], false, 'skill', 'x'.repeat(10_001), false, true]), null);
});

test('choice replies cannot send after reentrant cleanup disconnects or replaces a request', () => {
  for (const replacement of ['disconnect', 'same-id-request']) {
    let socketHandlers!: SocketHandlers;
    const sent: Uint8Array[] = [];
    let mutate = false;
    const conn = new GameConnection({
      files: new Map(), username: 'test', password: 'test', md5: 'test', uuid: 'test',
      openSocket: (handlers) => { socketHandlers = handlers; return { send: (p) => sent.push(p), close: () => {} }; },
      onUi: () => {}, onRequest: (request) => {
        if (request || !mutate) return;
        mutate = false;
        if (replacement === 'disconnect') conn.abortTransport('test cleanup');
        else receive();
      },
    });
    conn.connect();
    conn['setStatus']({ kind: 'online' });
    conn.lua.receive = () => conn['handleLuaUi']('AskForChoices', payload);
    const receive = () => socketHandlers.onData(encodePacket({
      requestId: 1, type: PacketType.REQUEST | PacketType.SRC_SERVER | PacketType.DEST_CLIENT,
      command: 'AskForChoices', data: new Uint8Array(), timeout: 30, timestamp: Date.now(),
    }));
    receive();
    conn.lua.call = <T>(name: string): T => {
      if (name === '__web_reply_hex') return '81446d61696e' as T;
      if (name === '__web_reply') conn['sendFromLua']('reply', '', '81446d61696e');
      return undefined as T;
    };
    mutate = true;
    assert.throws(() => conn.respondToChoices(1, ['main']), /chưa đến máy chủ/);
    assert.equal(sent.length, 0);
    assert.equal(conn['pendingRequest']?.requestId ?? null, replacement === 'disconnect' ? null : 1);
  }
});

test('Quân Lệnh renders all six Vietnamese effects while keeping native reply keys', async () => {
  const { createElement } = await import('react');
  const { renderToStaticMarkup } = await import('react-dom/server');
  const { default: ChoicePanel } = await import('../src/ChoicePanel');
  const keys = Array.from({ length: 6 }, (_, i) => 'command' + (i + 1));
  const render = (choices: string[], skill: string) => {
    const prompt = parseChoicePrompt([choices, choices, [1, 1], true, skill, '', true, true])!;
    assert.equal(validChoiceReply(prompt, [choices[0]]), true);
    assert.equal(validChoiceReply(prompt, ['Quân Lệnh 1']), false);
    return renderToStaticMarkup(createElement(ChoicePanel, { prompt, busy: false, respond() {},
      request: { command: 'AskForChoices', requestId: 1, timeout: 15, receivedAt: 1, expiresAt: null } }));
  };
  const html = render(keys, 'start_command');
  assert.match(html, /Chọn Quân Lệnh/);
  for (const [i, effect] of ['Gây 1 sát thương', 'Rút 1 lá', 'Mất 1 máu', 'khóa định', 'Lật mặt tướng', 'khu trang bị'].entries()) {
    assert.ok(html.includes('Quân Lệnh ' + (i + 1)) && html.includes(effect));
  }
  assert.doesNotMatch(html, /command[1-6]|[\u4e00-\u9fff]/u);
  const execute = render(['command2', 'Cancel'], 'do_command');
  assert.match(execute, /Thi hành Quân Lệnh 2/);
  assert.match(execute, /Từ chối thi hành/);
});
