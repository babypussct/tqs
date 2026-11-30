import assert from "node:assert/strict";
import { constants, createHmac, publicEncrypt, randomBytes, randomUUID } from "node:crypto";
import net from "node:net";
import { createRequire } from "node:module";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { setTimeout as delay } from "node:timers/promises";

import { CLIENT_NOTIFY, CLIENT_REPLY, encodePacket, encodeTextArray, PacketStream, RawPacketStream } from "../../../../game/web/src/engine/packet.ts";
var fixtureDir = dirname(fileURLToPath(import.meta.url));
var secret = process.env.TQS_GAME_TICKET_SECRET;
assert.match(secret, /^[0-9a-f]{64}$/);
var md5 = process.env.TQS_QA_MANIFEST_MD5;
var open = /* @__PURE__ */ new Set();
var timings = [];
var prefix = "tqs_cup_qa";
const gatewayUrl = process.env.TQS_SKILL_PARITY_GATEWAY;

function connect() {
  if (gatewayUrl) {
    assert.equal(gatewayUrl, "ws://127.0.0.1:19682/ws");
    const requireGateway = createRequire(new URL("../../../../game/gateway/package.json", import.meta.url));
    const { WebSocket, createWebSocketStream } = requireGateway("ws");
    return createWebSocketStream(new WebSocket(gatewayUrl, { origin: "http://127.0.0.1:19682" }));
  }
  const socket = net.createConnection({ host: "127.0.0.1", port: 19681 });
  socket.setNoDelay(true);
  return socket;
}
function publicKey(bytes) {
  const header = bytes[0];
  assert.ok([2, 3].includes(header >> 5));
  const sizeClass = header & 31;
  assert.ok(sizeClass < 26);
  const start = sizeClass === 25 ? 3 : sizeClass === 24 ? 2 : 1;
  const size = sizeClass === 25 ? bytes[1] << 8 | bytes[2] : sizeClass === 24 ? bytes[1] : sizeClass;
  assert.equal(bytes.length, start + size);
  const key = Buffer.from(bytes.subarray(start)).toString("utf8");
  assert.match(key, /^-----BEGIN (RSA )?PUBLIC KEY-----/);
  return key;
}
function login(index, device, reconnect = false, onSocket?: (socket) => void) {
  const account = prefix + "_" + index;
  const expiry = Math.floor(Date.now() / 1e3) + 180;
  const mac = createHmac("sha256", secret).update(`TQS1|${account}|${expiry}`).digest("hex");
  const ticket = `TQS1|${expiry}|${mac}`;
  const socket = connect();
  onSocket?.(socket);
  open.add(socket);
  socket.once("close", () => open.delete(socket));
  const stream = new PacketStream();
  const raw = new RawPacketStream();
  let snapshotBytes = 0;
  let v1 = false;
  let playerId: number | undefined;
  const start = performance.now();
  return new Promise((resolve, reject) => {
    let finished = false;
    const timer = setTimeout(() => failure("login timeout"), 1e4);
    function done(outcome) {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      if (outcome === "admitted") timings.push(Math.round(performance.now() - start));
      else if (outcome !== "resumed") socket.destroy();
      resolve({ outcome, socket, snapshotBytes, v1, playerId, elapsedMs: Math.round(performance.now() - start) });
    }
    function failure(reason) {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      socket.destroy();
      reject(Error(reason));
    }
    socket.once("error", () => failure("connection error"));
    socket.once("close", () => failure("closed before admission result"));
    socket.on("data", (chunk) => {
      try {
        if (reconnect && !finished) {
          for (const packet of raw.push(chunk)) {
            if (packet.command === "Reconnect") snapshotBytes = packet.bytes.length;
          }
        }
        for (const packet of stream.push(chunk)) {
          if (finished) break;
          if (packet.command === "NetworkDelayTest") {
            const cipher = publicEncrypt(
              { key: publicKey(packet.data), padding: constants.RSA_PKCS1_PADDING },
              Buffer.from(randomBytes(16).toString("hex") + ticket, "utf8")
            );
            const setup = encodePacket({
              requestId: -2,
              type: CLIENT_NOTIFY,
              command: "Setup",
              data: encodeTextArray([account, cipher, md5, "0.5.25", device])
            });
            socket.write(setup.subarray(0, 1));
            setTimeout(() => socket.write(setup.subarray(1, 2)), 80);
            setTimeout(() => socket.write(setup.subarray(2)), 160);
          } else if (packet.command === "Setup") {
            playerId = decodeQa(packet.data)[0];
            assert.ok(Number.isSafeInteger(playerId));
          } else if (packet.command === "CardWireNegotiated") {
            v1 = true;
          } else if (packet.command === "Reconnect" && reconnect) {
            done("resumed");
          } else if (packet.command === "EnterLobby") {
            done("admitted");
          } else if (packet.command === "ErrorDlg") {
            const reason = Buffer.from(packet.data).toString("utf8");
            if (reason.includes("server is full")) done("capacity");
            else if (reason.includes("more new users on this device")) done("device");
            else {
              const category = ["banned", "invalid user", "not approved", "password", "whitelist", "online", "too many", "too fast", "rate limit"].find((item) => reason.includes(item));
              failure("unexpected native admission error (" + (category ?? "unclassified") + ")");
            }
          } else if (packet.command === "UpdatePackage") {
            failure("candidate runtime mismatch");
          }
        }
      } catch {
        failure("failed to process native authentication handshake");
      }
    });
  });
}
function cbor(value) {
  function head(major, n) {
    assert.ok(n >= 0 && n < 65536);
    if (n < 24) return Buffer.from([major << 5 | n]);
    if (n < 256) return Buffer.from([major << 5 | 24, n]);
    return Buffer.from([major << 5 | 25, n >> 8, n & 255]);
  }
  if (typeof value === "string") {
    const bytes = Buffer.from(value, "utf8");
    return Buffer.concat([head(3, bytes.length), bytes]);
  }
  if (typeof value === "number") return head(value >= 0 ? 0 : 1, value >= 0 ? value : -1 - value);
  if (typeof value === "boolean") return Buffer.from([value ? 245 : 244]);
  if (Array.isArray(value)) return Buffer.concat([head(4, value.length), ...value.map(cbor)]);
  assert.ok(value && typeof value === "object");
  const entries = Object.entries(value);
  return Buffer.concat([head(5, entries.length), ...entries.flatMap(([key, item]) => [cbor(key), cbor(item)])]);
}
function notify(socket, command, payload = "") {
  socket.write(encodePacket({ requestId: -2, type: CLIENT_NOTIFY, command, data: cbor(payload) }));
}
function roomId(packet, name) {
  const bytes = Buffer.from(packet.data);
  let offset = 0;
  function item() {
    const header = bytes[offset++];
    const major = header >> 5;
    const width = header & 31;
    let value = width;
    if (width === 24) {
      value = bytes[offset++];
    }
    if (width === 25) {
      value = bytes.readUInt16BE(offset);
      offset += 2;
    }
    if (width === 26) {
      value = bytes.readUInt32BE(offset);
      offset += 4;
    }
    if (major === 0) return value;
    if (major === 2 || major === 3) {
      const str = bytes.toString("utf8", offset, offset + value);
      offset += value;
      return str;
    }
    if (major === 4) return Array.from({ length: value }, item);
    if (major === 7 && [20, 21].includes(width)) return width === 21;
    throw Error("unexpected room list format");
  }
  const list = item();
  assert.ok(Array.isArray(list));
  const room = list.find((row) => Array.isArray(row) && row[1] === name);
  assert.ok(room && Number.isSafeInteger(room[0]), "fixture room missing in lobby list");
  return room[0];
}
function decodeQa(bytes, preserveTextBytes = false) {
  const b=Buffer.from(bytes); let i=0;
  function item() {
    const h=b[i++], major=h>>5, ai=h&31;
    if(major===7 && [20,21,22,23].includes(ai)) return ai===21?true:ai===20?false:null;
    let n=ai;
    if(ai===24) n=b[i++];
    if(ai===25) {n=b.readUInt16BE(i);i+=2;}
    if(ai===26) {n=b.readUInt32BE(i);i+=4;}
    if(ai===27) {n=Number(b.readBigUInt64BE(i));i+=8;}
    if(major===0) return n;
    if(major===1) return -1-n;
    if(major===2||major===3) {const x=b.subarray(i,i+n);i+=n;return major===2||preserveTextBytes?x:x.toString('utf8');}
    if(major===4) return Array.from({length:n},item);
    if(major===5) {const x=Object.create(null);for(let j=0;j<n;j++){const k=item();x[k]=item();}return x;}
    if(major===6) return {tag:n,value:item()};
    throw Error('unsupported QA CBOR');
  }
  let x=item();assert.equal(i,b.length);return Buffer.isBuffer(x)?decodeQa(x, preserveTextBytes):x;
}

const lane = process.env.TQS_SKILL_PARITY_LANE ?? "playcard";
const chainLane = lane === "chain";
const liaoyeLane = lane === "liaoye";
const yingshisLane = lane === "yingshis";
const playerMarksLane = lane === "player-marks";
const zhenteLane = lane === "zhente-mark";
const chenglueLane = lane === "chenglue-mark";
const tieqiLane = lane === "tieqi-mark";
const duanchangLane = lane === "duanchang-mark";
const jiananLane = lane === "jianan-mark";
const xuanhuoRevealLane = lane === "xuanhuo-reveal-mark";
const xuanhuoLane = lane === "xuanhuo-mark" || xuanhuoRevealLane;
const xiongnveLane = lane === "xiongnve-mark";
const jiancaiLane = lane === "jiancai-mark";
const yiguiLane = lane === "yigui-mark";
const formationLane = lane === "formation-piles";
const powerLane = lane === "power-piles";
const letterLane = lane === "letter-infidelity-piles";
const armyLane = lane === "heavenly-army-pile";
const beaconLane = lane === "beacon-grain-piles";
const riceLane = lane === "rice-desperation-piles";
const chivalryLane = lane === "chivalry-pile";
const troopLane = lane === "troop-piles";
const ambushCarriageLane = lane === "ambush-carriage-piles";
const aidGloryLane = lane === "aid-glory-piles";
const privatePileLane = troopLane || ambushCarriageLane || aidGloryLane;
const mixedPileLane = lane === "special-piles";
const pileSpecs = {
  "special-piles": {names: ["heg__yicheng", "zither", "$m_heg__qianxun"], counts: [2, 1, 3], owners: [1, 1, 2]},
  "formation-piles": {names: ["ld__dengai_field", "yuji_sorcery"], counts: [2, 2], owners: [1, 2]},
  "power-piles": {names: ["ld__zhonghui_power", "ol_heg__zhonghui_quan", "hs__buqu_scar"], counts: [2, 2, 2], owners: [1, 2, 1]},
  "letter-infidelity-piles": {names: ["ld__mengda_letter", "ld__gongsunyuan_infidelity"], counts: [1, 1], owners: [1, 2]},
  "heavenly-army-pile": {names: ["heavenly_army"], counts: [2], owners: [1]},
  "beacon-grain-piles": {names: ["lord_fenghuo", "ofl_heg__lifeng_liang"], counts: [2, 2], owners: [1, 2]},
  "rice-desperation-piles": {names: ["zhanglu_mi", "jueyong_desperation"], counts: [2, 2], owners: [1, 2]},
  "chivalry-pile": {names: ["os__chivalry"], counts: [1], owners: [1]},
  "troop-piles": {names: ["$yinbing", "$ol_ex__pojun"], counts: [2, 1], owners: [1, 0]},
  "ambush-carriage-piles": {names: ["$shefu", "$sa_carriage"], counts: [1, 1], owners: [1, 2]},
  "aid-glory-piles": {names: ["$kuangbi", "$os__glory"], counts: [1, 1], owners: [1, 2]},
};
const pileSpec = Object.hasOwn(pileSpecs, lane) ? pileSpecs[lane as keyof typeof pileSpecs] : undefined;
const pileLane = Boolean(pileSpec);
const publicPileLane = pileLane && !mixedPileLane && !privatePileLane;
const specialPileNames = pileSpec?.names ?? [];
const specialPileCounts = pileSpec?.counts ?? [];
const pileOwnerSeat = (index: number) => {
  assert.ok(pileSpec);
  return pileSpec.owners[index];
};
const pileVisible = (index: number, viewer: number, seats: number[], snapshot = false) => {
  if (privatePileLane) return viewer === seats[pileOwnerSeat(index)] || (aidGloryLane && !snapshot && viewer === seats[0]);
  return publicPileLane || index !== 2 || viewer === seats[2];
};
const yiguiKey = "@[private]&ld__hun";
const yiguiSoulViews: string[][] = [];
let yiguiTemplates: number[] = [];
let yiguiPrintedCards: unknown[][] = [];
const jiancaiKey = "@[private]&m_heg__jiancai";
const jiancaiViews: string[][] = [];
const producerLane = zhenteLane || chenglueLane || tieqiLane || duanchangLane || jiananLane || xuanhuoLane || xiongnveLane || jiancaiLane || yiguiLane;
const markLane = playerMarksLane || producerLane;
const publicPlayerMarks = {
  "@hs__tieqi-turn": ["hs__guojia"],
  "@hs__duanchang": ["hs__caocao", "deputyGeneral"],
  "@jianan_skills": ["jianan__ld__jieyue"],
  "@ld__xuanhuo_skills-turn": ["xuanhuo__hs__tieqi"],
  "@ol_heg__chenglue-turn": ["log_spade", "log_heart"],
  "@ty_heg__zhente-turn": ["red", "black"],
  "@xiongnve-turn": ["wei", "shu"],
  "@$ld__yigui-turn": ["slash"],
};
const auditedPlayerMarks = yiguiLane ? [yiguiKey, "ld__yigui_cards", "@$ld__yigui-turn", "ld__yigui_useds-turn"] : jiancaiLane ? [jiancaiKey] : xiongnveLane ? ["@&massacre", "@xiongnve-turn"] : xuanhuoLane ? ["@ld__xuanhuo_skills-turn"] : jiananLane ? ["@jianan_skills"] : zhenteLane ? ["@ty_heg__zhente-turn"] : chenglueLane ? ["@ol_heg__chenglue-turn"] : tieqiLane ? ["@hs__tieqi-turn"] : duanchangLane ? ["@hs__duanchang", "_hs__duanchang_anjiang"] : [...Object.keys(publicPlayerMarks),
  "_hs__duanchang_anjiang", "@[private]&ld__hun", "@[private]&m_heg__jiancai"];
function normalizeMark(value) {
  if (Buffer.isBuffer(value)) return value.toString("utf8");
  if (Array.isArray(value)) return value.map(normalizeMark);
  if (value && typeof value === "object") {
    const result = Object.fromEntries(Object.entries(value).map(([key, item]) => [key, normalizeMark(item)]));
    if (result.players && !Array.isArray(result.players) && Object.keys(result.players).length === 0) result.players = [];
    return result;
  }
  return value;
}
function jiancaiValue(seats, playerId, generals) {
  const owner = playerId === seats[0];
  return {value: owner ? generals : generals.map(() => "anjiang"), players: owner ? [playerId] : []};
}
function expectedPlayerMarks(seats, playerId) {
  if (yiguiLane) return {[yiguiKey]: jiancaiValue(seats, playerId, yiguiSoulViews[2]),
    "ld__yigui_cards": yiguiTemplates, "@$ld__yigui-turn": ["slash"], "ld__yigui_useds-turn": ["slash"]};
  if (jiancaiLane) return {[jiancaiKey]: jiancaiValue(seats, playerId, jiancaiViews[1])};
  if (xiongnveLane) return {"@&massacre": ["hs__xiahoudun"], "@xiongnve-turn": ["wei"]};
  if (xuanhuoLane) return {"@ld__xuanhuo_skills-turn": ["xuanhuo__hs__tieqi"]};
  if (jiananLane) return {"@jianan_skills": ["jianan__ld__jieyue"]};
  if (zhenteLane) return {"@ty_heg__zhente-turn": ["black"]};
  if (chenglueLane) return {"@ol_heg__chenglue-turn": ["log_spade", "log_heart"]};
  if (tieqiLane) return {"@hs__tieqi-turn": ["hs__guojia"]};
  if (duanchangLane) return {"@hs__duanchang": ["mainGeneral"], "_hs__duanchang_anjiang": playerId === seats[0] ? ["hs__guojia"] : 0};
  const owner = playerId === seats[0], grantee = playerId === seats[1];
  return {...publicPlayerMarks,
    "_hs__duanchang_anjiang": owner ? ["hs__guojia"] : 0,
    "@[private]&ld__hun": {value: owner ? ["hs__guojia", "hs__caocao"] : ["anjiang", "anjiang"], players: owner ? [playerId] : []},
    "@[private]&m_heg__jiancai": {value: grantee ? ["hs__caocao"] : ["anjiang"], players: grantee ? [playerId] : []},
  };
}
const tlSuffix = {"tl-physical":"0x12", "tl-success":"0x13", "tl-cancel":"0x14", "tl-prevent":"0x15"}[lane];
const hiddenSuffix = {"hidden-main-effect":"0x2", "hidden-deputy-remove":"0x3", "hidden-black":"0x4", "hidden-unlit":"0x5", "hidden-trick":"0x6", "hidden-delayed":"0x7", "hidden-multi":"0x8", "hidden-main-remove":"0x9", "hidden-deputy-effect":"0x10", "hidden-decline":"0x11"}[lane];
const playerCount = chainLane || liaoyeLane || yingshisLane || markLane || pileLane || lane === "hidden-multi" ? 3 : 2;
const hiddenPositive = ["hidden-main-effect", "hidden-deputy-remove", "hidden-trick", "hidden-main-remove", "hidden-deputy-effect"].includes(lane);
let hiddenGates = 0, hiddenInvokes = 0, hiddenCardChoices = 0;
let jilixChoices=0, discardPrompts=0, showPrompts=0, playPrompts=0;
let yichengChoices = 0;
let duoshiChoices = 0;
let armyCosts = 0, armyUses = 0;
let kuangbiUses = 0, kuangbiStores = 0, gloryTargets = 0, gloryChoices = 0, qingceUses = 0, qingceDiscards = 0;
let shefuStores = 0, shefuInvokes = 0, carriageStores = 0, carriageUses = 0;
let yinbingStores = 0, yinbingCosts = 0, pojunInvokes = 0;
let chivalryInvokes = 0, chivalryChoices = 0, chivalryUses = 0;
let riceInvokes = 0, riceStores = 0, riceGifts = 0, riceRetrials = 0, desperationCaptures = 0;
let beaconGifts = 0, beaconDamageCards = 0, beaconCosts = 0, grainInvokes = 0, grainStores = 0, grainCosts = 0;
let qiuanInvokes = 0, huaiyiChoices = 0, huaiyiTargets = 0, huaiyiPreys = 0, liangfanUses = 0, liangfanPreys = 0;
let lordPowerCosts = 0, onlinePowerCosts = 0, onlinePowerInvokes = 0, lordPaiyiChoices = 0, onlinePaiyiChoices = 0, duplicateScarRescues = 0;
let tuntianInvokes = 0, qianhuanCosts = 0, qianhuanDefenses = 0, jixiChoices = 0, ziliangChoices = 0;
const yichengSelectedRefs: string[] = [];
let zhenteInvokes = 0, zhenteChoices = 0;
let chenglueCosts = 0, chenglueChoices = 0;
let tieqiInvokes = 0, tieqiChoices = 0;
let duanchangChoices = 0;
let jiananCosts = 0, jiananChoices = 0;
let xuanhuoChoices = 0;
let shilusInvokes = 0, xiongnveChoices = 0;
let jiancaiInvokes = 0, jihunInvokes = 0;
let yiguiPeachRequests = 0, yiguiResponseRequests = 0;
function connectRecorder(socket, initialSeats: number[] = []) {
  const packets = new PacketStream();
  const raw = new RawPacketStream();
  let capture = false;
  const sizes = [];
  const marks = [], hpUpdates = [];
  const seen = /* @__PURE__ */ new Map();
  const queued = /* @__PURE__ */ new Map();
  let failure = "";
  let seats: number[] = initialSeats;
  const liaoyeLogs = [];
  const yingshisViews = [];
  const yingshisSeatChanges = [];
  const playerMarkUpdates = [], playerMarkSnapshots = [];
  let shefuLiveMarks = 0;
  const shefuSnapshotMarks: number[] = [];
  let jiancaiDialogCount = 0;
  const printedCards = [];
  const duanchangReveals = [], duanchangSnapshotPrivacy = [];
  let duanchangPhase = 0;
  let liaoyeSelections = 0;
  let liaoyeChoices = 0;
  let hiddenPrelightAcks = 0;
  let hiddenPhase = 0;
  const hiddenPrivateMarks = [], hiddenFakeSkills = [], hiddenPublicGenerals = [];
  let hiddenGateRequest: number | undefined;
  const chainMoves: {from: number, to: number, toArea: number, fromArea: number, ref: string | number, label: string, retired: (string | number)[]}[] = [];
  const pileMoves: {pile: string, entering: boolean, ref: string | number, toArea: number, retired: (string | number)[]}[] = [];
  const pileSnapshots: Record<string, (string | number)[]>[] = [];
  const pileReplacements: {pile: string, refs: (string | number)[]}[] = [];
  const pileSeatChanges: {seat: number, replacements: number}[] = [];
  const chainShows: {source: number, refs: (string | number)[]}[] = [];
  function cardRef(value: unknown): string | number {
    if (typeof value === "number") return value;
    assert.ok(typeof value === "string" || Buffer.isBuffer(value), "invalid card reference type");
    return String(value);
  }
  socket.on("data", (bytes) => {
    try {
      if (capture) {
        for (const wire of raw.push(bytes)) sizes.push(wire.bytes.length);
      } else raw.push(bytes);
      for (const packet of packets.push(bytes)) {
        if (packet.command === "ErrorDlg" || packet.command === "ErrorMsg") { failure = "native error packet"; const data=Buffer.from(packet.data).toString('utf8'); console.log(JSON.stringify({status:'DIAGNOSTIC',category:'native error packet',known:['Room creation failed','Failed to create room','failed','Lua','server','room','invalid','busy'].filter(x=>data.toLowerCase().includes(x.toLowerCase()))})); }
        seen.set(packet.command, (seen.get(packet.command) ?? 0) + 1);
        const payload = Buffer.from(packet.data);
        if (packet.command === "Heartbeat") {
          socket.write(encodePacket({requestId:-2,type:CLIENT_NOTIFY,command:"Heartbeat",data:new Uint8Array()}));
        }
        if (packet.command === "ArrangeSeats") {
          seats = decodeQa(payload);
          assert.equal(seats.length, playerCount);
          assert.ok(seats.every(Number.isSafeInteger));
        }
        if (yiguiLane && packet.command === "PrintCard") {
          const decoded = decodeQa(payload);
          printedCards.push(normalizeMark(decoded.cardWireVersion === 1 ? decoded.payload : decoded));
        }
        if (markLane && packet.command === "SetPlayerMark") {
          const [id, key, value] = decodeQa(payload);
          if (duanchangLane && id === seats[0] && String(key) === "tqs_qa_duanchang_phase") duanchangPhase = value;
          if (id === seats[0] && auditedPlayerMarks.includes(String(key))) {
            const normalized = normalizeMark(value);
            playerMarkUpdates.push([String(key), normalized]);
            if (yiguiLane && String(key) === yiguiKey && normalized !== 0 && normalized.value.every(name => name !== "anjiang")) {
              yiguiSoulViews.push(normalized.value);
            }
            if (yiguiLane && String(key) === "ld__yigui_cards" && !yiguiTemplates.length) {
              yiguiTemplates = normalized;
              yiguiPrintedCards = [...printedCards];
            }
          }
        }
        if (duanchangLane && duanchangPhase === 1 && packet.command === "PropertyUpdate") {
          const [id, key, value] = decodeQa(payload);
          if (id === seats[0] && ["general", "deputyGeneral"].includes(String(key))) {
            duanchangReveals.push([String(key), String(value)]);
          }
        }
        if (pileLane && ["Reconnect", "Observe"].includes(packet.command)) {
          const env = decodeQa(payload, true);
          assert.equal(env.cardWireVersion, 1);
          if (packet.command === "Observe") assert.equal(env.payload.settings.isObserver, true);
          const players = env.payload.players;
          if (ambushCarriageLane) {
            const marks = env.payload.card_manager.card_marks;
            const entries = marks ? Object.values(decodeQa(marks)) : [];
            shefuSnapshotMarks.push(entries.filter(entry => entry && typeof entry === "object" && "@shefu" in entry).length);
          }
          const piles = Object.fromEntries(specialPileNames.map((name, index) => {
            const seat = seats[pileOwnerSeat(index)];
            const snapshot = players[Array.isArray(players) ? seat - 1 : seat];
            assert.ok(snapshot && Array.isArray(snapshot.special_cards[name]), "missing producer pile snapshot");
            if (riceLane && name === "jueyong_desperation") {
              assert.equal(decodeQa(snapshot.mark).jueyong, 0, "Jueyong replay records crossed the snapshot boundary");
            }
            return [name, snapshot.special_cards[name].map(cardRef)];
          }));
          pileSnapshots.push(piles);
        }
        if (ambushCarriageLane && packet.command === "SetCardMark") {
          const [, name, value] = decodeQa(payload);
          if (String(name) === "@shefu" && value !== 0) shefuLiveMarks++;
        }
        if (riceLane && packet.command === "SetPlayerMark") {
          const [, key, value] = decodeQa(payload);
          if (String(key) === "jueyong") {
            assert.equal(value, 0, "Jueyong replay records crossed the notification boundary");
          }
        }
        if (pileLane && packet.command === "MoveCards") {
          // The v1 projection preserves the legacy outer [moves,eventId] shape.
          const decoded = decodeQa(payload);
          const body = decoded.cardWireVersion === 1 ? decoded.payload : decoded;
          for (const move of body[0]) {
            for (const info of move.moveInfo) {
              const entering = move.toArea === 4;
              const pile = String(entering ? move.specialName : info.fromSpecialName);
              if (specialPileNames.some(name => name === pile)) {
                pileMoves.push({pile, entering, ref: cardRef(info.cardId), toArea: move.toArea,
                  retired: (info.cardWireRetiredRefs ?? []).map(cardRef)});
              }
            }
          }
        }
        if (troopLane && packet.command === "SetPlayerPile") {
          const [, name, refs] = decodeQa(payload);
          pileReplacements.push({pile:String(name), refs:refs.map(cardRef)});
        }
        if (troopLane && packet.command === "ChangeSelf") {
          pileSeatChanges.push({seat:decodeQa(payload), replacements:pileReplacements.length});
        }
        if (markLane && ["Reconnect", "Observe"].includes(packet.command)) {
          const env = decodeQa(payload, true);
          assert.equal(env.cardWireVersion, 1);
          if (packet.command === "Observe") assert.equal(env.payload.settings.isObserver, true);
          const players = env.payload.players;
          const snapshot = players[Array.isArray(players) ? seats[0] - 1 : seats[0]];
          assert.ok(snapshot && Buffer.isBuffer(snapshot.mark));
          const marks = decodeQa(snapshot.mark);
          if (yiguiLane) {
            const snapshotCards = normalizeMark(env.payload.card_manager.printed_cards);
            assert.deepEqual(snapshotCards.map(card => card[0]), yiguiPrintedCards.map(card => card[0]));
            const banners = decodeQa(env.payload.banners);
            assert.ok(yiguiTemplates.every(id => banners.universal_cards.includes(id)));
          }
          if (duanchangLane) {
            assert.equal(marks.tqs_qa_duanchang_phase, 1);
            duanchangPhase = 1;
            const concealed = String(snapshot.properties.general) === "anjiang" &&
              String(snapshot.properties.deputyGeneral) === "anjiang" &&
              marks.__heg_general === undefined && marks.__heg_deputy === undefined &&
              Object.keys(snapshot.fake_skills).length === 0 && Object.keys(snapshot.prelighted_skills).length === 0;
            duanchangSnapshotPrivacy.push(concealed);
            if (packet.command === "Observe") assert.equal(concealed, true);
          }
          playerMarkSnapshots.push(Object.fromEntries(auditedPlayerMarks.map(key => [key, normalizeMark(marks[key] ?? 0)])));
        }
        if (yingshisLane && packet.command === "ChangeSelf") {
          yingshisSeatChanges.push({seat: decodeQa(payload), viewCount: yingshisViews.length});
        }
        if (yingshisLane && packet.command === "YingshisViews") {
          const views = decodeQa(payload);
          assert.ok(Array.isArray(views) && views.length <= 1);
          for (const view of views) {
            assert.deepEqual(Object.keys(view).sort(), ["cards", "player", "visible"]);
            assert.equal(view.player, seats[0]);
            assert.equal(view.visible, true);
            assert.ok(Array.isArray(view.cards) && view.cards.length === 3);
            for (const card of view.cards) {
              assert.deepEqual(Object.keys(card).sort(), ["name", "number", "suit"]);
              assert.ok((typeof card.name === "string" || Buffer.isBuffer(card.name)) && card.name.length > 0);
              card.name = String(card.name);
              assert.ok(Number.isInteger(card.number) && card.number >= 0 && card.number <= 13);
              assert.ok(Number.isInteger(card.suit) && card.suit >= 0 && card.suit <= 5);
            }
          }
          yingshisViews.push(views);
        }
        if (liaoyeLane && packet.command === "GameLog") {
          const decoded = decodeQa(payload);
          const log = decoded.cardWireVersion === 1 ? decoded.payload : decoded;
          if (String(log.type).startsWith("#heg__liaoye-")) {
            liaoyeLogs.push({ type: String(log.type), from: log.from,
              to: log.to ?? [], arg: log.arg === undefined ? undefined : String(log.arg) });
          }
        }
        if (chainLane && (packet.command === "MoveCards" || packet.command === "ShowCard")) {
          const decoded = decodeQa(payload);
          const body = decoded.cardWireVersion === 1 ? decoded.payload : decoded;
          if (packet.command === "MoveCards") {
            for (const move of body[0]) {
              for (const info of move.moveInfo) {
                chainMoves.push({from: move.from, to: move.to, toArea: move.toArea,
                  fromArea: info.fromArea, ref: cardRef(info.cardId), label: String(move.skillName ?? ""),
                  retired: (info.cardWireRetiredRefs ?? []).map(cardRef)});
              }
            }
          } else {
            chainShows.push({source: body[1], refs: body[0].map(cardRef)});
          }
        }
        if (hiddenSuffix && packet.command === "SetPlayerMark") {
          const [id, key, value] = decodeQa(payload);
          const mark = String(key);
          if (mark === "tqs_qa_hidden_phase") {
            assert.equal(id, seats[0]);
            assert.equal(value, hiddenPhase + 1);
            hiddenPhase = value;
          } else if (hiddenPhase === 1 && (mark === "__heg_general" || mark === "__heg_deputy")) {
            hiddenPrivateMarks.push({id, mark, value: String(value)});
          }
        }
        if (hiddenSuffix && hiddenPhase === 1 && packet.command === "AddSkill") {
          const [id, name, fake] = decodeQa(payload);
          if (fake === true) hiddenFakeSkills.push({id, name: String(name)});
        }
        if (hiddenSuffix && hiddenPhase === 1 && packet.command === "PropertyUpdate") {
          const [id, key, value] = decodeQa(payload);
          const slot = String(key);
          if (slot === "general" || slot === "deputyGeneral") hiddenPublicGenerals.push({id, slot, value: String(value)});
        }
        if (hiddenSuffix && packet.command === "PrelightSkill" && payload.includes(Buffer.from("ld__jilix"))) {
          hiddenPrelightAcks++;
          console.log(JSON.stringify({status:"DIAGNOSTIC",stage:"prelight acknowledgement"}));
          assert.ok(hiddenGateRequest !== undefined, "unsolicited Ký Ly prelight acknowledgement");
          socket.write(encodePacket({requestId:hiddenGateRequest,type:CLIENT_REPLY,command:"",data:cbor("1")}));
          hiddenGateRequest = undefined;
        }
        if (packet.type === 2 || ["PlayCard", "AskForChoices", "AskForUseActiveSkill", "AskForUseCard", "AskForResponseCard", "AskForSkillInvoke", "AskForCardChosen", "AskForPoxi", "CustomDialog"].includes(packet.command)) {
          let response;
          if (pileLane && packet.command === "AskForSkillInvoke" && payload.includes(Buffer.from("tqs_qa_special_piles_gate"))) {
            queued.set("SpecialPilesGate", [packet]);
          } else if (aidGloryLane && packet.command === "PlayCard") {
            const env = decodeQa(payload);
            assert.equal(env.cardWireVersion, 1);
            if (!pileSnapshots.length) {
              response = {card: {skill: "kuangbi", subcards: []}, targets: [seats[0]]};
              kuangbiUses++;
            } else {
              const choice = env.choices.find(item => cardRef(item.standing) === pileSnapshots[0]["$os__glory"][0]);
              assert.ok(choice && String(choice.token).startsWith("h:"));
              response = {card: {skill: "os__qingce", subcards: [String(choice.token)]}, targets: [seats[0]]};
              qingceUses++;
            }
          } else if (aidGloryLane && packet.command === "AskForUseActiveSkill" && payload.includes(Buffer.from("#kuangbi-ask"))) {
            const env = decodeQa(payload);
            assert.equal(env.cardWireVersion, 1);
            assert.equal(env.choices.length, 1);
            const token = String(env.choices[0].token);
            assert.ok(token.startsWith("h:"));
            response = {card: {skill: "choose_cards_skill", subcards: [token]}, targets: []};
            kuangbiStores++;
          } else if (aidGloryLane && packet.command === "AskForUseActiveSkill" && payload.includes(Buffer.from("#os__zhengrong-ask"))) {
            response = {card: {skill: "choose_players_skill", subcards: []}, targets: [seats[0]]};
            gloryTargets++;
          } else if (aidGloryLane && packet.command === "AskForCardChosen") {
            const env = decodeQa(payload);
            assert.equal(env.cardWireVersion, 1);
            assert.equal(env.choices.length, 1);
            assert.ok(String(env.choices[0].standing).startsWith("h:"));
            response = String(env.choices[0].token);
            assert.ok(response.startsWith("h:"));
            if (payload.includes(Buffer.from("os__zhengrong"))) gloryChoices++;
            else if (payload.includes(Buffer.from("os__qingce"))) qingceDiscards++;
            else assert.fail("unexpected glory card request");
          } else if (ambushCarriageLane && packet.command === "AskForUseActiveSkill" && payload.includes(Buffer.from("#shefu-ask"))) {
            const env = decodeQa(payload);
            assert.equal(env.cardWireVersion, 1);
            assert.equal(env.choices.length, 1);
            const token = String(env.choices[0].token);
            assert.ok(token.startsWith("h:"));
            response = {card: {skill: "shefu_active", subcards: [token]}, targets: [], interaction_data: "slash"};
            shefuStores++;
          } else if (ambushCarriageLane && packet.command === "AskForSkillInvoke" && payload.includes(Buffer.from("#shefu-invoke"))) {
            response = "1";
            shefuInvokes++;
          } else if (ambushCarriageLane && packet.command === "PlayCard") {
            const env = decodeQa(payload);
            assert.equal(env.cardWireVersion, 1);
            // The fixture gives exactly one hand card. The PlayCard
            // allowlist orders hand cards before equipped cards.
            const choice = pileSnapshots.length
              ? env.choices.find(item => cardRef(item.standing) === pileSnapshots[0]["$sa_carriage"][0])
              : env.choices[0];
            assert.ok(choice);
            const token = String(choice.token);
            assert.ok(token.startsWith("h:"));
            if (!pileSnapshots.length) {
              response = {card: {skill: "wooden_ox_skill", subcards: [token]}, targets: []};
              carriageStores++;
            } else {
              response = {card: token, targets: [seats[0]]};
              carriageUses++;
            }
          } else if (troopLane && packet.command === "AskForSkillInvoke" &&
              ["tqs_qa_troop_control", "tqs_qa_troop_return"].some(name => payload.includes(Buffer.from(name)))) {
            response = "1";
          } else if (troopLane && packet.command === "AskForSkillInvoke" && payload.includes(Buffer.from("#ol_ex__pojun-invoke"))) {
            response = "1";
            pojunInvokes++;
          } else if (troopLane && packet.command === "AskForUseActiveSkill" && payload.includes(Buffer.from("#yinbing-ask"))) {
            const env = decodeQa(payload);
            assert.equal(env.cardWireVersion, 1);
            assert.equal(env.choices.length, 2);
            const tokens = env.choices.map(choice => String(choice.token));
            assert.ok(tokens.every(token => token.startsWith("h:")));
            response = {card: {skill: "choose_cards_skill", subcards: tokens}, targets: []};
            yinbingStores++;
          } else if (troopLane && packet.command === "AskForUseActiveSkill" && payload.includes(Buffer.from("#yingbing-remove"))) {
            const env = decodeQa(payload);
            assert.equal(env.cardWireVersion, 1);
            const refs = pileSnapshots[0]["$yinbing"];
            const choice = env.choices.find(item => cardRef(item.standing) === refs[1]);
            assert.ok(choice && String(choice.token).startsWith("h:"));
            response = {card: {skill: "choose_cards_skill", subcards: [String(choice.token)]}, targets: []};
            yinbingCosts++;
          } else if (chivalryLane && packet.command === "AskForSkillInvoke" && payload.includes(Buffer.from("os__shenyi"))) {
            response = "1";
            chivalryInvokes++;
          } else if (chivalryLane && packet.command === "AskForChoices" && payload.includes(Buffer.from("#os__shenyi-choose"))) {
            const env = decodeQa(payload);
            assert.equal(env.cardWireVersion, 1);
            assert.ok(normalizeMark(env.payload)[0].includes("jink"));
            response = ["jink"];
            chivalryChoices++;
          } else if (chivalryLane && packet.command === "PlayCard") {
            const env = decodeQa(payload);
            assert.equal(env.cardWireVersion, 1);
            assert.equal(env.choices.length, 1);
            const token = String(env.choices[0].token);
            assert.ok(token.startsWith("h:"));
            response = {card: token, targets: [seats[1]]};
          } else if (chivalryLane && packet.command === "AskForUseCard" && payload.includes(Buffer.from("#slash-jink"))) {
            const env = decodeQa(payload);
            assert.equal(env.cardWireVersion, 1);
            const choice = env.choices.find(item => cardRef(item.standing) === pileSnapshots[0].os__chivalry[0]);
            assert.ok(choice && String(choice.token).startsWith("h:"));
            response = {card: String(choice.token), targets: []};
            chivalryUses++;
          } else if (riceLane && packet.command === "PlayCard") {
            const env = decodeQa(payload);
            assert.equal(env.cardWireVersion, 1);
            assert.equal(env.choices.length, 1);
            const token = String(env.choices[0].token);
            assert.ok(token.startsWith("h:"));
            response = {card: token, targets: [seats[2]]};
            desperationCaptures++;
          } else if (riceLane && packet.command === "AskForSkillInvoke" && ["yishe", "bushi"].some(skill => payload.includes(Buffer.from(skill)))) {
            response = "1";
            riceInvokes++;
          } else if (riceLane && packet.command === "AskForUseActiveSkill" && payload.includes(Buffer.from("#yishe-ask"))) {
            const env = decodeQa(payload);
            assert.equal(env.cardWireVersion, 1);
            assert.equal(env.choices.length, 2);
            const tokens = env.choices.map(choice => String(choice.token));
            assert.ok(tokens.every(token => token.startsWith("h:")));
            response = {card: {skill: "choose_cards_skill", subcards: tokens}, targets: []};
            riceStores++;
          } else if (riceLane && packet.command === "AskForCardChosen" && payload.includes(Buffer.from("bushi"))) {
            const env = decodeQa(payload);
            assert.equal(env.cardWireVersion, 1);
            const refs = pileSnapshots[0]["zhanglu_mi"];
            assert.equal(env.choices.length, 2);
            const selected = env.choices.find(choice => cardRef(choice.standing) === refs[0]);
            assert.ok(selected && String(selected.token).startsWith("h:"));
            response = String(selected.token);
            riceGifts++;
          } else if (riceLane && packet.command === "AskForUseActiveSkill" && payload.includes(Buffer.from("#midao-ask"))) {
            const env = decodeQa(payload);
            assert.equal(env.cardWireVersion, 1);
            const refs = pileSnapshots[0]["zhanglu_mi"];
            const choices = env.choices.filter(choice => refs.includes(cardRef(choice.standing)));
            assert.equal(choices.length, 1);
            assert.equal(cardRef(choices[0].standing), refs[1]);
            const token = String(choices[0].token);
            assert.ok(token.startsWith("h:"));
            response = {card: {skill: "choose_cards_skill", subcards: [token]}, targets: []};
            riceRetrials++;
          } else if (beaconLane && packet.command === "PlayCard") {
            const env = decodeQa(payload);
            assert.equal(env.cardWireVersion, 1);
            assert.equal(env.choices.length, 1);
            const token = String(env.choices[0].token);
            assert.ok(token.startsWith("h:"));
            if (beaconGifts < 2) {
              response = {card: {skill: "ld__jiahe_other&", subcards: [token]}, targets: []};
              beaconGifts++;
            } else {
              response = {card: token, targets: [seats[1]]};
              beaconDamageCards++;
            }
          } else if (beaconLane && packet.command === "AskForSkillInvoke" && payload.includes(Buffer.from("ofl_heg__tunchu"))) {
            response = "1";
            grainInvokes++;
          } else if (beaconLane && packet.command === "AskForUseActiveSkill" && payload.includes(Buffer.from("#ofl_heg__tunchu-put"))) {
            const env = decodeQa(payload);
            assert.equal(env.cardWireVersion, 1);
            assert.equal(env.choices.length, 4);
            const tokens = env.choices.slice(0, 2).map(choice => String(choice.token));
            assert.ok(tokens.every(token => token.startsWith("h:")));
            response = {card: {skill: "choose_cards_skill", subcards: tokens}, targets: []};
            grainStores++;
          } else if (beaconLane && packet.command === "AskForUseActiveSkill" && (payload.includes(Buffer.from("#ld__jiahe_damaged")) || payload.includes(Buffer.from("#ofl_heg__shuliang-invoke")))) {
            const env = decodeQa(payload);
            assert.equal(env.cardWireVersion, 1);
            const beacon = payload.includes(Buffer.from("#ld__jiahe_damaged"));
            const refs = pileSnapshots[0][beacon ? "lord_fenghuo" : "ofl_heg__lifeng_liang"];
            const choices = env.choices.filter(choice => refs.includes(cardRef(choice.standing)));
            assert.equal(choices.length, beacon ? 2 - beaconCosts : 2);
            const selected = choices.find(choice => cardRef(choice.standing) === refs[beacon ? beaconCosts : 0]);
            assert.ok(selected && String(selected.token).startsWith("h:"));
            response = {card: {skill: "choose_cards_skill", subcards: [String(selected.token)]}, targets: []};
            if (beacon) beaconCosts++;
            else grainCosts++;
          } else if (armyLane && packet.command === "AskForUseActiveSkill" && payload.includes(Buffer.from("#heavenly_army_skill-ask"))) {
            const env = decodeQa(payload);
            assert.equal(env.cardWireVersion, 1);
            const refs = pileSnapshots[0]["heavenly_army"];
            const choices = env.choices.filter(choice => refs.includes(cardRef(choice.standing)));
            assert.equal(choices.length, 2);
            const selected = choices.find(choice => cardRef(choice.standing) === refs[0]);
            assert.ok(selected && String(selected.token).startsWith("h:"));
            response = {card: {skill: "choose_cards_skill", subcards: [String(selected.token)]}, targets: []};
            armyCosts++;
          } else if (armyLane && packet.command === "PlayCard") {
            const env = decodeQa(payload);
            assert.equal(env.cardWireVersion, 1);
            response = {card: {skill: "heavenly_army_skill&", subcards: []}, targets: [seats[0]],
              interaction_data: '<font color="#0598BC"><b>杀[</b></font>♠<font color="black"><b>7</b></font><font color="#0598BC"><b>]</b></font>'};
            armyUses++;
          } else if (letterLane && packet.command === "PlayCard") {
            const env = decodeQa(payload);
            assert.equal(env.cardWireVersion, 1);
            if (playPrompts < 2) {
              assert.equal(env.choices.length, 1);
              response = {card: String(env.choices[0].token), targets: [seats[1]]};
            } else {
              assert.equal(playPrompts, 2);
              response = {card: {skill: "ld__huaiyi", subcards: []}, targets: []};
            }
            playPrompts++;
          } else if (letterLane && packet.command === "AskForSkillInvoke" && payload.includes(Buffer.from("ld__qiuan"))) {
            response = "1";
            qiuanInvokes++;
          } else if (letterLane && packet.command === "AskForChoices" && payload.includes(Buffer.from("ld__huaiyi"))) {
            response = ["red"];
            huaiyiChoices++;
          } else if (letterLane && packet.command === "AskForUseActiveSkill" && payload.includes(Buffer.from("#ld__huaiyi-choose"))) {
            response = {card: {skill: "choose_players_skill", subcards: []}, targets: [seats[0], seats[1]]};
            huaiyiTargets++;
          } else if (letterLane && packet.command === "AskForUseActiveSkill" && payload.includes(Buffer.from("#ld__liangfan-use"))) {
            const env = decodeQa(payload);
            assert.equal(env.cardWireVersion, 1);
            const refs = pileSnapshots[0]["ld__mengda_letter"];
            const choices = env.choices.filter(choice => refs.includes(cardRef(choice.standing)));
            assert.equal(choices.length, 1);
            const token = String(choices[0].token);
            assert.ok(token.startsWith("h:"));
            response = {card: {skill: "userealcard_skill", subcards: [token]}, targets: [seats[0]]};
            liangfanUses++;
          } else if (letterLane && packet.command === "AskForSkillInvoke" && payload.includes(Buffer.from("#ld__liangfan-prey"))) {
            response = "1";
          } else if (letterLane && packet.command === "AskForCardChosen") {
            const env = decodeQa(payload);
            assert.equal(env.cardWireVersion, 1);
            assert.equal(env.choices.length, 1);
            response = String(env.choices[0].token);
            assert.ok(response.startsWith("h:"));
            if (payload.includes(Buffer.from("ld__huaiyi"))) huaiyiPreys++;
            else if (payload.includes(Buffer.from("ld__liangfan"))) liangfanPreys++;
            else assert.fail("unexpected letter/infidelity prey request");
          } else if (powerLane && packet.command === "AskForSkillInvoke" && payload.includes(Buffer.from("quanji"))) {
            response = "1";
            if (payload.includes(Buffer.from("ol_heg__quanji"))) onlinePowerInvokes++;
          } else if (powerLane && packet.command === "AskForUseActiveSkill" && ["#ld__quanji-push", "#ol_heg__quanji-ask"].some(prompt => payload.includes(Buffer.from(prompt)))) {
            const env = decodeQa(payload);
            assert.equal(env.cardWireVersion, 1);
            const lord = payload.includes(Buffer.from("#ld__quanji-push"));
            const pile = lord ? "ld__zhonghui_power" : "ol_heg__zhonghui_quan";
            const existing = pileMoves.filter(move => move.entering && move.pile === pile).map(move => move.ref);
            const choice = env.choices.find(item => !existing.includes(cardRef(item.standing)));
            assert.ok(choice && String(choice.token).startsWith("h:"));
            response = {card: {skill: "choose_cards_skill", subcards: [String(choice.token)]}, targets: []};
            if (lord) lordPowerCosts++;
            else onlinePowerCosts++;
          } else if (powerLane && packet.command === "AskForUseCard" && payload.includes(Buffer.from("#AskForPeaches"))) {
            const env = decodeQa(payload);
            assert.equal(env.cardWireVersion, 1);
            assert.deepEqual(env.payload[4].fix_targets, [seats[1]]);
            if (env.choices.length === 1 && duplicateScarRescues === 0 && !pileSnapshots.length) {
              const token = String(env.choices[0].token);
              assert.ok(token.startsWith("h:"));
              response = {card: token, targets: []};
              duplicateScarRescues++;
            } else response = "__cancel";
          } else if (powerLane && packet.command === "PlayCard") {
            const env = decodeQa(payload);
            assert.equal(env.cardWireVersion, 1);
            const refs = pileSnapshots[0]["ld__zhonghui_power"];
            const choices = env.choices.filter(choice => refs.includes(cardRef(choice.standing)));
            assert.equal(choices.length, 2);
            const token = String(choices[0].token);
            assert.ok(token.startsWith("h:"));
            response = {card: {skill: "ld__paiyi", subcards: [token]}, targets: [seats[1]]};
            lordPaiyiChoices++;
          } else if (powerLane && packet.command === "AskForUseActiveSkill" && payload.includes(Buffer.from("#ol_heg__paiyi-give"))) {
            const env = decodeQa(payload);
            assert.equal(env.cardWireVersion, 1);
            const refs = pileSnapshots[0]["ol_heg__zhonghui_quan"];
            const choices = env.choices.filter(choice => refs.includes(cardRef(choice.standing)));
            assert.equal(choices.length, 2);
            const tokens = choices.map(choice => String(choice.token));
            assert.ok(tokens.every(token => token.startsWith("h:")));
            response = {card: {skill: "ex__choose_skill", subcards: tokens}, targets: [seats[0]]};
            onlinePaiyiChoices++;
          } else if (formationLane && packet.command === "AskForSkillInvoke" && payload.includes(Buffer.from("ld__tuntian"))) {
            response = "1";
            tuntianInvokes++;
          } else if (formationLane && packet.command === "AskForUseActiveSkill" && ["#qianhuan-dmg", "#qianhuan-def", "#ziliang-give"].some(prompt => payload.includes(Buffer.from(prompt)))) {
            const env = decodeQa(payload);
            assert.equal(env.cardWireVersion, 1);
            const producing = payload.includes(Buffer.from("#qianhuan-dmg"));
            const field = payload.includes(Buffer.from("#ziliang-give"));
            const pile = field ? "ld__dengai_field" : "yuji_sorcery";
            const live = pileSnapshots[0]?.[pile] ?? pileMoves.filter(move => move.entering && move.pile === pile).map(move => move.ref);
            const removed = pileMoves.filter(move => !move.entering && move.pile === pile).map(move => move.ref);
            const remaining = live.filter(ref => !removed.includes(ref));
            const choices = env.choices.filter(choice => remaining.includes(cardRef(choice.standing)) !== producing);
            assert.ok(choices.length > 0, "missing formation skill choice");
            const token = String(choices[0].token);
            assert.ok(token.startsWith("h:"));
            response = {card: {skill: "choose_cards_skill", subcards: [token]}, targets: []};
            if (producing) qianhuanCosts++;
            else if (field) ziliangChoices++;
            else qianhuanDefenses++;
          } else if (formationLane && packet.command === "PlayCard") {
            const env = decodeQa(payload);
            assert.equal(env.cardWireVersion, 1);
            if (playPrompts === 0) {
              assert.equal(env.choices.length, 1);
              const token = String(env.choices[0].token);
              assert.ok(token.startsWith("h:"));
              response = {card: token, targets: [seats[1]]};
              playPrompts++;
            } else {
              const refs = pileSnapshots[0]["ld__dengai_field"];
              const choices = env.choices.filter(choice => refs.includes(cardRef(choice.standing)));
              assert.equal(choices.length, 2);
              const token = String(choices[0].token);
              assert.ok(token.startsWith("h:"));
              response = {card: {skill: "ld__jixi", subcards: [token]}, targets: [seats[0]]};
              jixiChoices++;
            }
          } else if (formationLane && packet.command === "AskForCardChosen") {
            const env = decodeQa(payload);
            assert.equal(env.cardWireVersion, 1);
            assert.equal(env.choices.length, 1);
            response = String(env.choices[0].token);
            assert.ok(response.startsWith("h:"));
          } else if (pileLane && packet.command === "AskForSkillInvoke" && payload.includes(Buffer.from("yicheng"))) {
            response = "1";
          } else if (pileLane && packet.command === "AskForPoxi") {
            const env = decodeQa(payload);
            assert.equal(env.cardWireVersion, 1);
            assert.equal(String(env.payload.type), "AskForCardsChosen");
            assert.equal(String(env.payload.extra_data.skillName), "yicheng");
            assert.equal(env.payload.extra_data.to, seats[1]);
            assert.equal(env.payload.extra_data.min, 2);
            assert.equal(env.payload.extra_data.max, 2);
            assert.equal(env.choices.length, 3);
            for (const choice of env.choices) {
              assert.ok(String(choice.token).startsWith("h:"));
              assert.ok(typeof cardRef(choice.standing) === "string" && String(choice.standing).startsWith("h:"));
              assert.ok(choice.face == null, "Yicheng hidden hand face leaked");
            }
            const selected = env.choices.slice(0, 2);
            yichengSelectedRefs.push(...selected.map(choice => String(choice.standing)));
            response = selected.map(choice => String(choice.token));
            yichengChoices++;
          } else if (pileLane && packet.command === "PlayCard") {
            const env = decodeQa(payload);
            assert.equal(env.cardWireVersion, 1);
            if (playPrompts === 5) {
              const refs = pileSnapshots[0]["$m_heg__qianxun"];
              assert.equal(refs.length, 3);
              assert.equal(env.choices.length, 3);
              const choices = env.choices.map(choice => cardRef(choice.standing));
              assert.deepEqual(new Set(choices), new Set(refs));
              const tokens = env.choices.map(choice => String(choice.token));
              assert.ok(tokens.every(token => token.startsWith("h:")));
              response = {card: {skill: "m_heg__duoshi", subcards: tokens}, targets: [seats[0]], interaction_data: "fire__slash"};
              duoshiChoices++;
            } else {
              assert.equal(env.choices.length, 1);
              const token = String(env.choices[0].token);
              assert.ok(token.startsWith("h:"));
              response = {card: token, targets: [seats[playPrompts === 0 ? 1 : 2]]};
              playPrompts++;
            }
          } else if (producerLane && packet.command === "AskForSkillInvoke" && payload.includes(Buffer.from(yiguiLane ? "tqs_qa_yigui_mark_gate" : jiancaiLane ? "tqs_qa_jiancai_mark_gate" : xiongnveLane ? "tqs_qa_xiongnve_mark_gate" : xuanhuoLane ? "tqs_qa_xuanhuo_mark_gate" : jiananLane ? "tqs_qa_jianan_mark_gate" : zhenteLane ? "tqs_qa_zhente_mark_gate" : tieqiLane ? "tqs_qa_tieqi_mark_gate" : duanchangLane ? "tqs_qa_duanchang_mark_gate" : "tqs_qa_chenglue_mark_gate"))) {
            queued.set("ProducerMarkGate", [packet]);
          } else if (yiguiLane && packet.command === "AskForSkillInvoke" && payload.includes(Buffer.from("ld__jihun"))) {
            response = "1";
            jihunInvokes++;
          } else if (yiguiLane && packet.command === "PlayCard") {
            const env = decodeQa(payload);
            assert.equal(env.cardWireVersion, 1);
            assert.equal(yiguiSoulViews.length, 2);
            const slash = -(printedCards.findIndex(card => card[0] === "slash") + 2);
            assert.ok(yiguiTemplates.includes(slash));
            const token = String(env.choices.find(choice => choice.standing === slash)?.token);
            assert.ok(token.startsWith("h:"));
            response = {card: {skill: "ld__yigui", subcards: [token]}, targets: [seats[1]], interaction_data: yiguiSoulViews[0][0]};
            playPrompts++;
          } else if (yiguiLane && packet.command === "AskForUseCard" && payload.includes(Buffer.from("#AskForPeaches"))) {
            const env = decodeQa(payload);
            assert.equal(env.cardWireVersion, 1);
            const peach = -(yiguiPrintedCards.findIndex(card => card[0] === "peach") + 2);
            assert.ok(yiguiTemplates.includes(peach));
            const choice = Object.values(env.choices ?? {}).find(item => item.standing === peach);
            if (choice) {
              assert.equal(yiguiSoulViews.length, 3);
              assert.deepEqual(env.payload[4].fix_targets, [seats[2]]);
              assert.equal(String(env.payload[1]), "peach");
              const token = String(choice.token);
              assert.ok(token.startsWith("h:"));
              response = {card: {skill: "ld__yigui", subcards: [token]}, targets: [], interaction_data: yiguiSoulViews[2][0]};
              yiguiPeachRequests++;
            } else response = "__cancel";
          } else if (yiguiLane && packet.command === "AskForResponseCard" && payload.includes(Buffer.from("tqs_qa_yigui_response"))) {
            const env = decodeQa(payload);
            assert.equal(env.cardWireVersion, 1);
            assert.equal(String(env.payload[1]), "slash");
            assert.ok(Object.values(env.choices ?? {}).every(item => !yiguiTemplates.includes(item.standing)));
            response = "__cancel";
            yiguiResponseRequests++;
          } else if (jiancaiLane && packet.command === "CustomDialog" && payload.includes(Buffer.from("#m_heg__jiancai-view"))) {
            const env = decodeQa(payload);
            assert.equal(env.cardWireVersion, 1);
            assert.equal(String(env.payload.component.url), "packages/utility/qml/ChooseGeneralsAndChoiceBox.qml");
            const prop = env.payload.component.model.prop;
            const generals = prop.cards.map(String);
            assert.equal(prop.min, 0);
            assert.equal(prop.max, jiancaiViews.length === 0 ? 3 : 6);
            assert.equal(generals.length, prop.max);
            assert.equal(new Set(generals).size, generals.length);
            assert.ok(generals.every(name => name !== "anjiang"));
            if (jiancaiViews.length === 1) {
              assert.ok(!generals.includes(jiancaiViews[0][0]));
              assert.ok(jiancaiViews[0].slice(1).every(name => generals.includes(name)));
            }
            jiancaiViews.push(generals);
            jiancaiDialogCount++;
            response = {cards: [], choice: "OK"};
          } else if (jiancaiLane && packet.command === "AskForSkillInvoke" && payload.includes(Buffer.from("#m_heg__jiancai-invoke"))) {
            response = "1";
            jiancaiInvokes++;
          } else if (xiongnveLane && packet.command === "AskForSkillInvoke" && payload.includes(Buffer.from("#shilus-invoke"))) {
            response = "1";
            shilusInvokes++;
          } else if (xiongnveLane && packet.command === "CustomDialog" && payload.includes(Buffer.from("#xiongnve-invoke"))) {
            const env = decodeQa(payload);
            assert.equal(env.cardWireVersion, 1);
            assert.equal(String(env.payload.component.url), "packages/utility/qml/ChooseGeneralsAndChoiceBox.qml");
            const prop = env.payload.component.model.prop;
            assert.deepEqual(prop.cards.map(String), ["hs__guojia", "hs__xiahoudun"]);
            assert.equal(prop.min, 1);
            assert.equal(prop.max, 1);
            response = {cards: ["hs__guojia"], choice: "OK"};
            xiongnveChoices++;
          } else if (xuanhuoLane && packet.command === "PlayCard") {
            const env = decodeQa(payload);
            assert.equal(env.cardWireVersion, 1);
            assert.equal(env.choices.length, 3);
            const token = String(env.choices[0].token);
            assert.ok(token.startsWith("h:"));
            response = {card: {skill: "ld__xuanhuo_other&", subcards: [token]}, targets: []};
            playPrompts++;
          } else if (xuanhuoLane && packet.command === "AskForUseActiveSkill" && payload.includes(Buffer.from("#ld__xuanhuo-ask"))) {
            const env = decodeQa(payload);
            assert.equal(env.cardWireVersion, 1);
            assert.equal(env.choices.length, 2);
            const token = String(env.choices[0].token);
            assert.ok(token.startsWith("h:"));
            response = {card: {skill: "discard_skill", subcards: [token]}, targets: []};
          } else if (xuanhuoLane && packet.command === "AskForChoices" && payload.includes(Buffer.from("#ld__xuanhuo-choice"))) {
            const env = decodeQa(payload);
            assert.equal(env.cardWireVersion, 1);
            assert.ok(normalizeMark(env.payload)[0].includes("xuanhuo__hs__tieqi"));
            response = ["xuanhuo__hs__tieqi"];
            xuanhuoChoices++;
          } else if (jiananLane && packet.command === "AskForUseActiveSkill" && payload.includes(Buffer.from("#jianan-ask"))) {
            const env = decodeQa(payload);
            assert.equal(env.cardWireVersion, 1);
            assert.equal(env.choices.length, 1);
            const token = String(env.choices[0].token);
            assert.ok(token.startsWith("h:"));
            response = {card: {skill: "discard_skill", subcards: [token]}, targets: []};
            jiananCosts++;
          } else if (jiananLane && packet.command === "CustomDialog" && payload.includes(Buffer.from("#jianan-choice"))) {
            const env = decodeQa(payload);
            assert.equal(env.cardWireVersion, 1);
            const prop = env.payload.component.model.prop;
            assert.equal(String(env.payload.component.url), "packages/utility/qml/ChooseSkillBox.qml");
            assert.ok(prop.skills.map(String).includes("jianan__ld__jieyue"));
            assert.equal(prop.min, 1);
            assert.equal(prop.max, 1);
            response = ["jianan__ld__jieyue"];
            jiananChoices++;
          } else if (duanchangLane && packet.command === "AskForChoices" && payload.includes(Buffer.from("#hs__duanchang-ask"))) {
            const env = decodeQa(payload);
            assert.equal(env.cardWireVersion, 1);
            const choices = normalizeMark(env.payload);
            assert.deepEqual(choices[0], ["mainGeneral", "deputyGeneral"]);
            assert.deepEqual(choices[1], choices[0]);
            response = ["mainGeneral"];
            duanchangChoices++;
          } else if (tieqiLane && packet.command === "AskForSkillInvoke" && payload.includes(Buffer.from("hs__tieqi"))) {
            response = "1";
            tieqiInvokes++;
          } else if (tieqiLane && packet.command === "CustomDialog" && payload.includes(Buffer.from("#hs__tieqi-ask"))) {
            const env = decodeQa(payload);
            assert.equal(env.cardWireVersion, 1);
            const prop = env.payload.component.model.prop;
            assert.deepEqual(prop.cards.map(String), ["hs__guojia", "anjiang"]);
            assert.equal(prop.min, 1);
            assert.equal(prop.max, 1);
            response = {cards: ["hs__guojia"], choice: "OK"};
            tieqiChoices++;
          } else if (chenglueLane && packet.command === "AskForUseActiveSkill" && payload.includes(Buffer.from("#ol_heg__chenglue:"))) {
            const env = decodeQa(payload);
            assert.equal(env.cardWireVersion, 1);
            assert.equal(env.choices.length, 1);
            const token = String(env.choices[0].token);
            assert.ok(token.startsWith("h:"));
            response = {card: {skill: "choose_cards_skill", subcards: [token]}, targets: []};
            chenglueCosts++;
          } else if (chenglueLane && packet.command === "AskForChoices" && payload.includes(Buffer.from("ol_heg__chenglue-discard"))) {
            response = ["ol_heg__chenglue-discard"];
            chenglueChoices++;
          } else if (zhenteLane && packet.command === "AskForSkillInvoke" && payload.includes(Buffer.from("ty_heg__zhente"))) {
            response = "1";
            zhenteInvokes++;
          } else if (zhenteLane && packet.command === "AskForChoices" && payload.includes(Buffer.from("ty_heg__zhente_colorlimit"))) {
            assert.ok(payload.includes(Buffer.from("ty_heg__zhente_colorlimit:::black")));
            response = ["ty_heg__zhente_colorlimit:::black"];
            zhenteChoices++;
          } else if (playerMarksLane && packet.command === "AskForSkillInvoke" && payload.includes(Buffer.from("tqs_qa_player_marks_gate"))) {
            queued.set("PlayerMarksReconnectGate", [packet]);
          } else if (yingshisLane && packet.command === "AskForSkillInvoke" && payload.includes(Buffer.from("tqs_qa_yingshis_reconnect_gate"))) {
            queued.set("YingshisReconnectGate", [packet]);
          } else if (yingshisLane && packet.command === "AskForSkillInvoke" && payload.includes(Buffer.from("tqs_qa_yingshis_control_gate"))) {
            queued.set("YingshisControlGate", [packet]);
          } else if (yingshisLane && packet.command === "AskForSkillInvoke" && payload.includes(Buffer.from("tqs_qa_yingshis_return_gate"))) {
            queued.set("YingshisReturnGate", [packet]);
          } else if (liaoyeLane && packet.command === "PlayCard") {
            assert.equal(decodeQa(payload).cardWireVersion, 1);
            response = {card: {skill: "heg__liaoye", subcards: []}, targets: [seats[1]]};
            playPrompts++;
          } else if (liaoyeLane && packet.command === "AskForUseActiveSkill" && payload.includes(Buffer.from("#heg__liaoye-choose"))) {
            const env = decodeQa(payload);
            assert.equal(env.cardWireVersion, 1);
            assert.deepEqual(env.payload[3].targets, seats);
            liaoyeSelections++;
            response = liaoyeSelections === 3 ? "__cancel" :
              {card: {skill: "choose_players_skill", subcards: []}, targets: [seats[0], seats[2]]};
          } else if (liaoyeLane && packet.command === "AskForUseActiveSkill" && payload.includes(Buffer.from("#heg__liaoye-choice"))) {
            const env = decodeQa(payload);
            assert.equal(env.cardWireVersion, 1);
            liaoyeChoices++;
            assert.deepEqual(env.payload[3].targets, liaoyeChoices === 3 ? [] : [seats[0], seats[2]]);
            if (liaoyeChoices < 4) {
              response = {card: {skill: "#heg__liaoye_active", subcards: []}, targets: [],
                interaction_data: liaoyeChoices === 1 ? "heg__liaoye_chosen" : "heg__liaoye_unchosen"};
            }
          } else if (hiddenSuffix && packet.command === "AskForSkillInvoke" && payload.includes(Buffer.from("tqs_qa_hidden_jilix_gate"))) {
            hiddenGates++;
            console.log(JSON.stringify({status:"DIAGNOSTIC",stage:"readiness gate received"}));
            if (lane === "hidden-unlit") {
              socket.write(encodePacket({requestId:packet.requestId,type:CLIENT_REPLY,command:"",data:cbor("1")}));
            } else {
              hiddenGateRequest = packet.requestId;
              notify(socket, "PushRequest", "prelight,ld__jilix,true");
            }
          } else if (hiddenSuffix && packet.command === "AskForSkillInvoke" && payload.includes(Buffer.from("ld__jilix"))) {
            hiddenInvokes++;
            response=lane === "hidden-decline" ? "__cancel" : "1";
          } else if (packet.command === "PlayCard") {
            const env = decodeQa(payload);
            assert.equal(env.cardWireVersion, 1);
            assert.equal(env.choices.length, hiddenSuffix || zhenteLane || tieqiLane ? 1 : 2);
            assert.equal(seats.length, playerCount);
            const token = String(env.choices[0].token);
            assert.ok(token.startsWith("h:"));
            response = {
              card: hiddenSuffix || zhenteLane || tieqiLane || lane === "tl-physical" || (!tlSuffix && !chainLane && playPrompts === 0) ? token : {skill: "ld__chenglue", subcards: [token]},
              targets: tieqiLane ? [seats[0]] : lane === "hidden-multi" ? [seats[1], seats[2]] : [seats[1]],
            };
            playPrompts++;
          } else if (packet.command === "AskForChoices" && payload.includes(Buffer.from("ld__jilix"))) {
            assert.ok(payload.includes(Buffer.from("ld__jilix_effect")) && payload.includes(Buffer.from("ld__jilix_remove")));
            response=[hiddenSuffix ? (lane.endsWith("-remove") ? "ld__jilix_remove" : "ld__jilix_effect") : (jilixChoices % 2 === 0 ? "ld__jilix_effect" : "ld__jilix_remove")];
            jilixChoices++;
          } else if (lane === "hidden-trick" && packet.command === "AskForCardChosen") {
            const env = decodeQa(payload);
            assert.equal(env.cardWireVersion, 1);
            assert.equal(env.choices.length, 2 - hiddenCardChoices);
            response = String(env.choices[0].token);
            assert.ok(response.startsWith("h:"));
            hiddenCardChoices++;
          } else if (packet.command === "AskForUseActiveSkill" && (payload.includes(Buffer.from("#fire_attack-show")) || payload.includes(Buffer.from("#fire_attack-discard")))) {
            const show=payload.includes(Buffer.from("#fire_attack-show"));
            if (!show && (++discardPrompts === 3 && !chainLane && !tlSuffix || lane === "tl-cancel")) response="__cancel";
            else {
              let env=decodeQa(payload);
              assert.equal(env.cardWireVersion,1);
              const token=env.choices.find(x=>String(x.token).startsWith("h:"))?.token;
              assert.ok(token,"missing standing choice");
              response={card:{skill:show?"choose_cards_skill":"discard_skill",subcards:[String(token)]},targets:[]};
              if(show) showPrompts++;
            }
          } else if (["AskForUseCard","AskForResponseCard","AskForSkillInvoke","AskForUseActiveSkill"].includes(packet.command)) response="__cancel";
          if(response!==undefined) socket.write(encodePacket({requestId:packet.requestId,type:CLIENT_REPLY,command:"",data:cbor(response)}));
        }
        if (packet.command === "PropertyUpdate" && payload.includes(Buffer.from("hp"))) {
          const item = decodeQa(payload);
          const property = Buffer.isBuffer(item[1]) ? item[1].toString("utf8") : item[1];
          if(property === "hp") hpUpdates.push([item[0],item[2]]);
        }
        if (["EnterRoom", "EnterLobby", "UpdateRoomList", "StartGame", "CardWireNegotiated", "PrepareDrawPile", "Observe", "RemoveObserver", "AddObserver", "GameOver"].includes(packet.command)) {
          const list = queued.get(packet.command) ?? [];
          list.push(packet);
          queued.set(packet.command, list);
        }
      }
    } catch (error) {
      console.log(JSON.stringify({status:"DIAGNOSTIC", category:"decoder", errorClass:error.name, line:String(error.stack).match(/skill-parity-native\.mts:\d+:\d+/)?.[0]}));
      failure = "wire decoder error";
    }
  });
  return {
    sizes,
    seen, marks, hpUpdates, chainMoves, chainShows,
    liaoyeLogs, yingshisViews, yingshisSeatChanges, playerMarkUpdates, playerMarkSnapshots, duanchangReveals, duanchangSnapshotPrivacy,
    printedCards, pileMoves, pileSnapshots, pileReplacements, pileSeatChanges,
    shefuSnapshotMarks,
    get shefuLiveMarks() { return shefuLiveMarks; },
    get jiancaiDialogCount() { return jiancaiDialogCount; },
    get liaoyeSelections() { return liaoyeSelections; },
    get liaoyeChoices() { return liaoyeChoices; },
    get seats() { return seats; },
    get hiddenPrelightAcks() { return hiddenPrelightAcks; },
    get hiddenPhase() { return hiddenPhase; },
    hiddenPrivateMarks, hiddenFakeSkills, hiddenPublicGenerals,
    begin() {
      capture = true;
    },
    async wait(command, timeout = 18e3) {
      const deadline = performance.now() + timeout;
      while (performance.now() < deadline) {
        if (failure) throw Error(failure);
        const value = queued.get(command)?.shift();
        if (value) return value;
        if (socket.destroyed) throw Error("fixture socket disconnected");
        await delay(20);
      }
      throw Error(`timed out waiting for ${command}`);
    }
  };
}
try {
  const clients = [];
  for (let index = 0; index < playerCount; index++) {
    const device = randomUUID();
    const client = await login(30 + index, device);
    assert.equal(client.outcome, "admitted");
    clients.push({...client, index: 30 + index, device, recorder: connectRecorder(client.socket)});
  }
  const [host, guest] = clients;
  const a = host.recorder;
  const b = guest.recorder;
  const name = "TQSQA/skill-parity/" + (aidGloryLane ? "0x38" : ambushCarriageLane ? "0x37" : troopLane ? "0x36" : chivalryLane ? "0x35" : riceLane ? "0x34" : beaconLane ? "0x33" : armyLane ? "0x32" : letterLane ? "0x31" : powerLane ? "0x30" : formationLane ? "0x29" : pileLane ? "0x28" : yiguiLane ? "0x27" : jiancaiLane ? "0x26" : xiongnveLane ? "0x25" : xuanhuoRevealLane ? "0x39" : xuanhuoLane ? "0x24" : jiananLane ? "0x23" : duanchangLane ? "0x22" : tieqiLane ? "0x21" : chenglueLane ? "0x20" : zhenteLane ? "0x19" : playerMarksLane ? "0x18" : yingshisLane ? "0x17" : liaoyeLane ? "0x16" : hiddenSuffix ?? tlSuffix ?? "0x1");
  const timeout = 12;
  notify(host.socket, "CreateRoom", [name, playerCount, timeout, {
    roomName: name,
    gameMode: "new_heg_mode",
    password: "",
    _game: {
      generalNum: 5,
      generalTimeout: timeout,
      timeoutAsGeneralTimeout: true,
      luckTime: 0,
      enableFreeAssign: false,
      enableDeputy: true,
      disableSameConvert: false,
      enableObserverViewCard: false,
      enableObserverViewFakeSkills: false
    },
    _mode: {},
    disabledPack: [],
    disabledGenerals: []
  }]);
  await a.wait("EnterRoom");
  notify(guest.socket, "RefreshRoomList");
  const listing = await b.wait("UpdateRoomList");
  const id = roomId(listing, name);
  for (const client of clients.slice(1)) {
    notify(client.socket, "EnterRoom", [id, ""]);
    await client.recorder.wait("EnterRoom");
    notify(client.socket, "Ready");
  }
  const capability = "card_wire_capability,1,TQS_HEG_CARD_WIRE,new_heg_mode";
  await delay(250);
  for (const client of clients) client.recorder.begin();
  notify(host.socket, "StartGame");
  await Promise.all(clients.map(client => client.recorder.wait("StartGame")));
  for (const client of clients) notify(client.socket, "PushRequest", capability);
  await Promise.all(clients.map(client => client.recorder.wait("CardWireNegotiated")));
  await Promise.all(clients.map(client => client.recorder.wait("PrepareDrawPile", 4e4)));
  let reconnectEvidence;
  let playerMarkObserver;
  let yingshisObserver;
  const pileStandingRefs = new Map<number, Record<string, (string | number)[]>>();
  const pileCanonicalRefs: Record<string, (string | number)[]> = {};
  if (pileLane) {
    const seats = clients[0].recorder.seats;
    const [source, target, third] = seats.map(id => clients.find(client => client.playerId === id));
    assert.ok(source && target && third);
    const gateHolder = troopLane ? third : source;
    const gate = await gateHolder.recorder.wait("SpecialPilesGate");
    if (mixedPileLane) {
      assert.equal(yichengChoices, 1);
      assert.equal(new Set(yichengSelectedRefs).size, 2);
      for (const ref of yichengSelectedRefs) {
        assert.equal(source.recorder.pileMoves.filter(move => move.entering && move.pile === "heg__yicheng"
          && move.retired.includes(ref)).length, 1, "Yicheng selected hand reference must retire on entering pile");
      }
    }
    function checkPileRefs(refs, count, visible) {
      assert.equal(refs.length, count);
      assert.ok(refs.every(ref => visible ? typeof ref === "number" : typeof ref === "string" && ref.startsWith("h:")), "pile audience visibility mismatch");
    }
    for (const client of clients) {
      const standing = {};
      for (const [index, pile] of specialPileNames.entries()) {
        const deadline = performance.now() + 5000;
        const refs = () => client.recorder.pileMoves.filter(move => move.entering && move.pile === pile).map(move => move.ref);
        while (refs().length < specialPileCounts[index] && performance.now() < deadline) await delay(20);
        checkPileRefs(refs(), specialPileCounts[index], pileVisible(index, client.playerId, seats));
        standing[pile] = refs();
        if (troopLane) {
          const replacements = client.recorder.pileReplacements.filter(update => update.pile === pile);
          const expected = pile === "$yinbing" ? [...refs()].reverse() : refs();
          assert.deepEqual(replacements.map(update => update.refs),
            pile === "$yinbing" ? [expected, expected] : [expected], "native SetPlayerPile did not preserve per-audience references");
          standing[pile] = expected;
        }
      }
      pileStandingRefs.set(client.playerId, standing);
    }
    if (troopLane) {
      assert.deepEqual(third.recorder.pileSeatChanges.slice(-2),
        [{seat:target.playerId, replacements:0}, {seat:third.playerId, replacements:1}],
        "physical controller must remain concealed during SetPlayerPile");
    }
    for (const [index, pile] of specialPileNames.entries()) {
      const visiblePlayer = privatePileLane ? seats[pileOwnerSeat(index)] : third.playerId;
      pileCanonicalRefs[pile] = pileStandingRefs.get(visiblePlayer)[pile];
    }
    if (ambushCarriageLane) {
      for (const client of clients) {
        assert.equal(client.recorder.shefuLiveMarks, client === target ? 1 : 0, "ambush declaration exposed to another physical client");
      }
    }
    const concealedPile = specialPileNames[2];
    if (publicPileLane) {
      for (const client of clients) {
        assert.deepEqual(pileStandingRefs.get(client.playerId), pileCanonicalRefs);
      }
    } else if (mixedPileLane) {
      const hiddenRefs = [source, target].flatMap(client => pileStandingRefs.get(client.playerId)[concealedPile]);
      assert.equal(new Set(hiddenRefs).size, 6, "private pile reference shared across physical audiences");
      for (const client of clients) {
        const standing = pileStandingRefs.get(client.playerId);
        for (const pile of specialPileNames.slice(0, 2)) assert.deepEqual(standing[pile], pileCanonicalRefs[pile]);
        if (client !== third) {
          const moves = client.recorder.pileMoves.filter(move => move.entering && move.pile === concealedPile);
          for (const ref of pileCanonicalRefs[concealedPile]) {
            assert.equal(moves.filter(move => move.retired.includes(ref)).length, 1, "previously public trick reference not retired on concealment");
          }
        }
      }
    }
    function checkSnapshot(client) {
      assert.equal(client.recorder.pileSnapshots.length, 1);
      if (ambushCarriageLane) {
        assert.deepEqual(client.recorder.shefuSnapshotMarks, [client.playerId === target.playerId ? 1 : 0],
          "ambush declaration missing or exposed in snapshot");
      }
      for (const [index, pile] of specialPileNames.entries()) {
        const visible = pileVisible(index, client.playerId, seats, true);
        checkPileRefs(client.recorder.pileSnapshots[0][pile], specialPileCounts[index], visible);
        if (visible) {
          assert.deepEqual(client.recorder.pileSnapshots[0][pile], pileCanonicalRefs[pile], "visible pile identity changed in snapshot");
        }
      }
      pileStandingRefs.set(client.playerId, client.recorder.pileSnapshots[0]);
    }
    for (const client of [target, troopLane ? source : third]) {
      client.socket.destroy();
      await delay(700);
      let recorder;
      const resumed = await login(client.index, client.device, true, socket => {
        recorder = connectRecorder(socket, seats);
        recorder.begin();
      });
      assert.equal(resumed.outcome, "resumed");
      assert.ok(resumed.v1 && resumed.snapshotBytes > 0);
      const deadline = performance.now() + 5000;
      while (!recorder.pileSnapshots.length && performance.now() < deadline) await delay(20);
      client.socket = resumed.socket;
      client.recorder = recorder;
      checkSnapshot(client);
    }
    const observer = await login(33, randomUUID());
    assert.equal(observer.outcome, "admitted");
    const observed = {...observer, recorder: connectRecorder(observer.socket, seats)};
    observed.recorder.begin();
    notify(observer.socket, "ObserveRoom", [id, "", capability]);
    await observed.recorder.wait("CardWireNegotiated");
    await observed.recorder.wait("Observe");
    checkSnapshot(observed);
    clients.push(observed);
    if (mixedPileLane) {
      assert.equal(new Set(clients.filter(client => client !== third).flatMap(client =>
        pileStandingRefs.get(client.playerId)[concealedPile])).size, 9, "snapshot private references shared across physical audiences");
    }
    if (privatePileLane) {
      for (const [index, pile] of specialPileNames.entries()) {
        const opaqueRefs = clients.filter(client => !pileVisible(index, client.playerId, seats))
          .flatMap(client => pileStandingRefs.get(client.playerId)[pile]);
        const concealedAudiences = aidGloryLane ? 2 : 3;
        assert.equal(new Set(opaqueRefs).size, concealedAudiences * specialPileCounts[index], "private pile references shared across physical audiences");
      }
    }
    gateHolder.socket.write(encodePacket({requestId:gate.requestId,type:CLIENT_REPLY,command:"",data:cbor("1")}));
  }
  if (markLane) {
    const seats = clients[0].recorder.seats;
    const [owner, grantee, outsider] = seats.map(id => clients.find(client => client.playerId === id));
    assert.ok(owner && grantee && outsider);
    const gateHolder = duanchangLane ? outsider : grantee;
    const firstGate = await gateHolder.recorder.wait(producerLane ? "ProducerMarkGate" : "PlayerMarksReconnectGate");
    for (const client of clients) {
      const deadline = performance.now() + 5000;
      while (client.recorder.playerMarkUpdates.length < (yiguiLane ? 6 : xiongnveLane ? 3 : chenglueLane || jiancaiLane ? 2 : auditedPlayerMarks.length) && performance.now() < deadline) await delay(20);
      assert.deepEqual(Object.fromEntries(client.recorder.playerMarkUpdates), expectedPlayerMarks(seats, client.playerId));
      if (yiguiLane) {
        assert.deepEqual(yiguiSoulViews.map(souls => souls.length), [2, 3, 2]);
        assert.deepEqual(yiguiSoulViews[1].slice(0, 2), yiguiSoulViews[0]);
        assert.deepEqual(yiguiSoulViews[2], yiguiSoulViews[1].slice(1));
        assert.deepEqual(client.recorder.playerMarkUpdates.filter(([key]) => key === yiguiKey),
          yiguiSoulViews.map(souls => [yiguiKey, jiancaiValue(seats, client.playerId, souls)]));
        assert.deepEqual(client.recorder.printedCards, yiguiPrintedCards);
        assert.ok(yiguiTemplates.length > 0 && yiguiTemplates.every(id => Number.isInteger(id) && id <= -2 && -id-2 < yiguiPrintedCards.length));
      }
      if (jiancaiLane) {
        assert.equal(jiancaiViews.length, 2);
        assert.equal(client.recorder.jiancaiDialogCount, client.playerId === seats[0] ? 2 : 0);
        assert.deepEqual(client.recorder.playerMarkUpdates, jiancaiViews.map(generals =>
          [jiancaiKey, jiancaiValue(seats, client.playerId, generals)]));
      }
      if (duanchangLane) assert.ok(client.recorder.duanchangReveals.every(([, general]) => general === "anjiang"));
    }
    async function reconnectClient(client) {
      client.socket.destroy();
      await delay(700);
      let recorder;
      const resumed = await login(client.index, client.device, true, socket => {
        recorder = connectRecorder(socket, seats);
        recorder.begin();
      });
      assert.equal(resumed.outcome, "resumed");
      assert.ok(resumed.snapshotBytes > 0 && resumed.v1);
      const deadline = performance.now() + 5000;
      while (!recorder.playerMarkSnapshots.length && performance.now() < deadline) await delay(20);
      assert.equal(recorder.playerMarkSnapshots.length, 1, "missing or duplicate mark reconnect snapshot");
      assert.deepEqual(recorder.playerMarkSnapshots[0], expectedPlayerMarks(seats, client.playerId));
      if (duanchangLane && client.playerId !== seats[0]) assert.deepEqual(recorder.duanchangSnapshotPrivacy, [true]);
      client.socket = resumed.socket;
      client.recorder = recorder;
    }
    await reconnectClient(owner);
    await reconnectClient(duanchangLane ? grantee : outsider);
    const observer = await login(33, randomUUID());
    assert.equal(observer.outcome, "admitted");
    playerMarkObserver = {...observer, recorder: connectRecorder(observer.socket, seats)};
    playerMarkObserver.recorder.begin();
    notify(observer.socket, "ObserveRoom", [id, "", capability]);
    await playerMarkObserver.recorder.wait("CardWireNegotiated");
    await playerMarkObserver.recorder.wait("Observe");
    assert.deepEqual(playerMarkObserver.recorder.playerMarkSnapshots, [expectedPlayerMarks(seats, observer.playerId)]);
    clients.push(playerMarkObserver);
    gateHolder.socket.write(encodePacket({requestId:firstGate.requestId,type:CLIENT_REPLY,command:"",data:cbor("1")}));
    if (!producerLane) {
      const secondGate = await owner.recorder.wait("PlayerMarksReconnectGate");
      await reconnectClient(grantee);
      owner.socket.write(encodePacket({requestId:secondGate.requestId,type:CLIENT_REPLY,command:"",data:cbor("1")}));
    }
  }
  if (yingshisLane) {
    const owner = clients.find(client => client.playerId === client.recorder.seats[0]);
    const buddy = clients.find(client => client.playerId === client.recorder.seats[1]);
    const outsider = clients.find(client => client.playerId === client.recorder.seats[2]);
    assert.ok(owner && buddy && outsider);
    const gate = await buddy.recorder.wait("YingshisReconnectGate");
    const before = owner.recorder.yingshisViews;
    assert.equal(before.length, 2);
    assert.ok(outsider.recorder.yingshisViews.every(views => views.length === 0));
    const expected = before[1];
    async function reconnectYingshis(client) {
      const oldRecorder = client.recorder;
      client.socket.destroy();
      await delay(700);
      let recorder;
      const resumed = await login(client.index, client.device, true, socket => {
        recorder = connectRecorder(socket, oldRecorder.seats);
        recorder.begin();
      });
      assert.equal(resumed.outcome, "resumed");
      assert.ok(resumed.snapshotBytes > 0 && resumed.v1);
      const deadline = performance.now() + 5000;
      while (!recorder.yingshisViews.length && performance.now() < deadline) await delay(20);
      assert.ok(recorder.yingshisViews.length > 0, "missing Yingshis reconnect snapshot");
      for (const view of recorder.yingshisViews) assert.deepEqual(view, client === outsider ? [] : expected);
      client.socket = resumed.socket;
      client.recorder = recorder;
    }
    await reconnectYingshis(owner);
    await reconnectYingshis(outsider);
    const observer = await login(33, randomUUID());
    assert.equal(observer.outcome, "admitted");
    yingshisObserver = {...observer, recorder: connectRecorder(observer.socket, owner.recorder.seats)};
    yingshisObserver.recorder.begin();
    notify(observer.socket, "ObserveRoom", [id, "", capability]);
    await yingshisObserver.recorder.wait("CardWireNegotiated");
    await yingshisObserver.recorder.wait("Observe");
    const observerDeadline = performance.now() + 5000;
    while (!yingshisObserver.recorder.yingshisViews.length && performance.now() < observerDeadline) await delay(20);
    assert.ok(yingshisObserver.recorder.yingshisViews.length > 0, "missing Yingshis observer snapshot");
    assert.ok(yingshisObserver.recorder.yingshisViews.every(views => views.length === 0));
    clients.push(yingshisObserver);
    buddy.socket.write(encodePacket({requestId:gate.requestId,type:CLIENT_REPLY,command:"",data:cbor("1")}));
    const ownerGate = await owner.recorder.wait("YingshisReconnectGate");
    const buddyBefore = buddy.recorder.yingshisViews;
    await reconnectYingshis(buddy);
    owner.socket.write(encodePacket({requestId:ownerGate.requestId,type:CLIENT_REPLY,command:"",data:cbor("1")}));
    const controlGate = await owner.recorder.wait("YingshisControlGate");
    const controlChange = owner.recorder.yingshisSeatChanges.at(-1);
    assert.equal(controlChange?.seat, outsider.playerId);
    assert.deepEqual(owner.recorder.yingshisViews[controlChange.viewCount], []);
    owner.socket.write(encodePacket({requestId:controlGate.requestId,type:CLIENT_REPLY,command:"",data:cbor("1")}));
    const returnGate = await owner.recorder.wait("YingshisReturnGate");
    const returnChange = owner.recorder.yingshisSeatChanges.at(-1);
    assert.equal(returnChange?.seat, owner.playerId);
    assert.deepEqual(owner.recorder.yingshisViews[returnChange.viewCount], expected);
    owner.socket.write(encodePacket({requestId:returnGate.requestId,type:CLIENT_REPLY,command:"",data:cbor("1")}));
    reconnectEvidence = { before, buddyBefore, ownerRestored: true, outsiderEmpty: true, buddyRestored: true };
  }
  await Promise.all(clients.map(client => client.recorder.wait("GameOver", 45000)));
  if (pileLane) {
    if (aidGloryLane) {
      assert.equal(kuangbiUses, 1);
      assert.equal(kuangbiStores, 1);
      assert.equal(gloryTargets, 1);
      assert.equal(gloryChoices, 1);
      assert.equal(qingceUses, 1);
      assert.equal(qingceDiscards, 1);
    } else if (ambushCarriageLane) {
      assert.equal(shefuStores, 1);
      assert.equal(shefuInvokes, 1);
      assert.equal(carriageStores, 1);
      assert.equal(carriageUses, 1);
    } else if (troopLane) {
      assert.equal(yinbingStores, 1);
      assert.equal(yinbingCosts, 1);
      assert.equal(pojunInvokes, 1);
    } else if (chivalryLane) {
      assert.equal(chivalryInvokes, 1);
      assert.equal(chivalryChoices, 1);
      assert.equal(chivalryUses, 1);
    } else if (riceLane) {
      assert.equal(riceInvokes, 2);
      assert.equal(riceStores, 1);
      assert.equal(riceGifts, 1);
      assert.equal(riceRetrials, 1);
      assert.equal(desperationCaptures, 2);
    } else if (beaconLane) {
      assert.equal(beaconGifts, 2);
      assert.equal(beaconDamageCards, 2);
      assert.equal(beaconCosts, 2);
      assert.ok(grainInvokes >= 1);
      assert.equal(grainStores, 1);
      assert.equal(grainCosts, 1);
    } else if (armyLane) {
      assert.equal(armyCosts, 1);
      assert.equal(armyUses, 1);
    } else if (letterLane) {
      assert.equal(playPrompts, 3);
      assert.equal(qiuanInvokes, 1);
      assert.equal(huaiyiChoices, 1);
      assert.equal(huaiyiTargets, 1);
      assert.equal(huaiyiPreys, 2);
      assert.equal(liangfanUses, 1);
      assert.equal(liangfanPreys, 1);
    } else if (powerLane) {
      assert.equal(lordPowerCosts, 2);
      assert.equal(onlinePowerCosts, 2);
      assert.equal(onlinePowerInvokes, 2);
      assert.equal(lordPaiyiChoices, 1);
      assert.equal(onlinePaiyiChoices, 1);
      assert.equal(duplicateScarRescues, 1);
    } else if (formationLane) {
      assert.equal(playPrompts, 1);
      assert.equal(tuntianInvokes, 5);
      assert.equal(qianhuanCosts, 2);
      assert.equal(qianhuanDefenses, 2);
      assert.equal(jixiChoices, 1);
      assert.equal(ziliangChoices, 1);
    } else {
      assert.equal(playPrompts, 5);
      assert.equal(duoshiChoices, 1);
    }
    let duplicateScarRef;
    for (const client of clients) {
      for (const [index, pile] of specialPileNames.entries()) {
        let moves = client.recorder.pileMoves.filter(move => !move.entering && move.pile === pile);
        if (powerLane && pile === "hs__buqu_scar") {
          const added = client.recorder.pileMoves.filter(move => move.entering && move.pile === pile
            && !pileCanonicalRefs[pile].includes(move.ref));
          assert.equal(added.length, 1);
          assert.equal(typeof added[0].ref, "number");
          duplicateScarRef ??= added[0].ref;
          assert.equal(added[0].ref, duplicateScarRef);
          const duplicateRemoval = moves.filter(move => move.ref === duplicateScarRef);
          assert.equal(duplicateRemoval.length, 1);
          assert.equal(duplicateRemoval[0].toArea, 7);
          moves = moves.filter(move => move.ref !== duplicateScarRef);
        }
        assert.equal(moves.length, specialPileCounts[index]);
        if (aidGloryLane) {
          assert.deepEqual(moves.map(move => move.toArea), index === 0 ? [1] : [7]);
        } else if (ambushCarriageLane) {
          assert.deepEqual(moves.map(move => move.toArea), index === 0 ? [7] : [5]);
        } else if (troopLane) {
          assert.deepEqual(moves.map(move => move.toArea), index === 0 ? [7, 7] : [1]);
        } else if (chivalryLane) {
          assert.deepEqual(moves.map(move => move.toArea), [5]);
        } else if (riceLane) {
          assert.deepEqual(moves.map(move => move.toArea), index === 0 ? [1, 5] : [5, 5]);
          assert.deepEqual(moves.map(move => move.ref), pileCanonicalRefs[pile]);
        } else if (beaconLane) {
          assert.deepEqual(moves.map(move => move.toArea), [7, 7]);
        } else if (armyLane) {
          assert.deepEqual(moves.map(move => move.toArea), [7, 5]);
        } else if (letterLane) {
          assert.deepEqual(moves.map(move => move.toArea), [index === 0 ? 5 : 7]);
        } else if (powerLane) {
          assert.deepEqual(moves.map(move => move.toArea).sort(), index === 1 ? [1, 1] : [7, 7]);
        } else if (formationLane) {
          assert.deepEqual(moves.map(move => move.toArea).sort(), index === 0 ? [1, 5] : [7, 7]);
        } else {
          assert.ok(moves.every(move => move.toArea === (index === 2 ? 7 : 1)), "incorrect pile removal area");
        }
        const standing = pileStandingRefs.get(client.playerId)[pile];
        for (const ref of standing) {
          const matches = moves.filter(move => move.ref === ref || move.retired.includes(ref));
          assert.equal(matches.length, 1, "pile removal must resolve each standing reference exactly once");
        }
        for (const move of moves) {
          if (typeof move.ref === "number") assert.ok(pileCanonicalRefs[pile].includes(move.ref), "pile removal changed physical card identity");
        }
      }
    }
    const detailsByLane = {
      "aid-glory-piles": {physicalAliasIsolation:true, kuangbiUses, kuangbiStores, gloryTargets, gloryChoices, qingceUses, qingceDiscards},
      "ambush-carriage-piles": {physicalAliasIsolation:true, shefuStores, shefuInvokes, carriageStores, carriageUses},
      "troop-piles": {physicalAliasIsolation:true, setPlayerPile:true, changeSelf:true, yinbingStores, yinbingCosts, pojunInvokes},
      "chivalry-pile": {visibleIdentity:true, chivalryInvokes, chivalryChoices, chivalryUses},
      "rice-desperation-piles": {visibleIdentity:true, riceInvokes, riceStores, riceGifts, riceRetrials, desperationCaptures},
      "beacon-grain-piles": {visibleIdentity:true, beaconGifts, beaconDamageCards, beaconCosts, grainInvokes, grainStores, grainCosts},
      "heavenly-army-pile": {visibleIdentity:true, armyCosts, armyUses},
      "letter-infidelity-piles": {visibleIdentity:true, qiuanInvokes, huaiyiChoices, huaiyiTargets, huaiyiPreys, liangfanUses, liangfanPreys},
      "power-piles": {visibleIdentity:true, lordPowerCosts, onlinePowerCosts, onlinePowerInvokes, lordPaiyiChoices, onlinePaiyiChoices, duplicateScarRescues},
      "formation-piles": {visibleIdentity:true, tuntianInvokes, qianhuanCosts, qianhuanDefenses, jixiChoices, ziliangChoices},
      "special-piles": {physicalPlayCards:5, visibleIdentity:true, physicalAliasIsolation:true, retirement:true,
        yichengChoiceFromThree:true, qianxunRetainsAtTurnEnd:true, qianxunCapacity:3, duoshiChoices},
    };
    console.log(JSON.stringify({status:"PASS", lane, producers:specialPileNames.length, liveAudiences:3,
      reconnectAudiences:2, observerSnapshot:true, removalAudiences:4, ...detailsByLane[lane as keyof typeof detailsByLane]}));
  } else if (zhenteLane) {
    assert.equal(playPrompts, 1);
    assert.equal(zhenteInvokes, 1);
    assert.equal(zhenteChoices, 1);
    for (const client of clients) {
      const expected = client.playerId === client.recorder.seats[1] ?
        [["@ty_heg__zhente-turn", ["black"]], ["@ty_heg__zhente-turn", 0]] :
        [["@ty_heg__zhente-turn", 0]];
      assert.deepEqual(client.recorder.playerMarkUpdates, expected);
    }
    console.log(JSON.stringify({status:"PASS", lane, producer:"ty_heg__zhente", publicMarkAudiences:3,
      reconnectAudiences:2, observerSnapshot:true, physicalPlayCard:true, skillInvoke:true, skillChoice:true,
      resetAudiences:4, colorProhibition:true, turnHistoryExpiry:true}));
  } else if (yiguiLane) {
    assert.equal(playPrompts, 1);
    assert.equal(jihunInvokes, 2);
    assert.equal(yiguiPeachRequests, 1);
    assert.equal(yiguiResponseRequests, 1);
    assert.deepEqual(yiguiSoulViews.map(souls => souls.length), [2, 3, 2, 1, 2]);
    assert.deepEqual(yiguiSoulViews[3], yiguiSoulViews[2].slice(1));
    assert.deepEqual(yiguiSoulViews[4].slice(0, 1), yiguiSoulViews[3]);
    for (const client of clients) {
      const updates = client.recorder.playerMarkUpdates;
      assert.equal(Object.fromEntries(updates)[yiguiKey], 0);
      assert.equal(Object.fromEntries(updates)["@$ld__yigui-turn"], 0);
      assert.equal(Object.fromEntries(updates)["ld__yigui_useds-turn"], 0);
      assert.ok(updates.filter(([key, value]) => key === yiguiKey && value === 0).length >= 1);
      assert.deepEqual(updates.filter(([key]) => key === yiguiKey).slice(-3), [
        ...yiguiSoulViews.slice(3).map(souls => [yiguiKey, jiancaiValue(client.recorder.seats, client.playerId, souls)]),
        [yiguiKey, 0],
      ]);
      assert.ok(updates.some(([key, value]) => key === "@$ld__yigui-turn" && Array.isArray(value) && value.includes("peach")));
    }
    console.log(JSON.stringify({status:"PASS", lane, producer:"ld__yigui/ld__jihun", actualReveal:true,
      actualDamage:true, privateMarkAudiences:3, reconnectAudiences:2, observerSnapshot:true,
      printedTemplateRequest:true, actualSoulConsumption:true, actualFixedPeachRescue:true,
      actualAfterDying:true, responseTemplateExcluded:true, turnHistoryExpiry:true, resetAudiences:4}));
  } else if (jiancaiLane) {
    assert.equal(jiancaiInvokes, 1);
    assert.equal(jiancaiViews.length, 2);
    for (const client of clients) {
      const expected = client.playerId === client.recorder.seats[1] ?
        [...jiancaiViews.map(generals => [jiancaiKey, jiancaiValue(client.recorder.seats, client.playerId, generals)]), [jiancaiKey, 0]] :
        [[jiancaiKey, 0]];
      assert.deepEqual(client.recorder.playerMarkUpdates, expected);
    }
    console.log(JSON.stringify({status:"PASS", lane, producer:"m_heg__jiancai", actualReveal:true,
      actualRoundStart:true, privateDialogOwnerOnly:true, privateMarkAudiences:3,
      reconnectAudiences:2, observerSnapshot:true, lethalDamagePrevention:true,
      actualDeputyChange:true, resetAudiences:4}));
  } else if (xiongnveLane) {
    assert.equal(shilusInvokes, 1);
    assert.equal(xiongnveChoices, 1);
    for (const client of clients) {
      const resets = [["@xiongnve-turn", 0], ["@&massacre", 0]];
      const expected = client.playerId === client.recorder.seats[1] ?
        [["@&massacre", ["hs__guojia", "hs__xiahoudun"]], ["@&massacre", ["hs__xiahoudun"]], ["@xiongnve-turn", ["wei"]], ...resets] : resets;
      assert.deepEqual(client.recorder.playerMarkUpdates, expected);
    }
    console.log(JSON.stringify({status:"PASS", lane, producer:"shilus/xiongnve", publicMarkAudiences:3,
      reconnectAudiences:2, observerSnapshot:true, actualDeath:true, actualGeneralChoice:true,
      actualDeputyChange:true, actualDraw:true, kingdomDamageBonus:true, resetAudiences:4}));
  } else if (xuanhuoLane) {
    assert.equal(playPrompts, 1);
    assert.equal(xuanhuoChoices, 1);
    for (const client of clients) {
      const key = "@ld__xuanhuo_skills-turn";
      const expected = client.playerId === client.recorder.seats[1] ?
        [[key, ["xuanhuo__hs__tieqi"]], [key, 0]] : [[key, 0]];
      assert.deepEqual(client.recorder.playerMarkUpdates, expected);
    }
    console.log(JSON.stringify({status:"PASS", lane, producer:"ld__xuanhuo", publicMarkAudiences:3,
      reconnectAudiences:2, observerSnapshot:true, activePlayCard:true, actualGiveDiscard:true,
      skillChoice:true, resetAudiences:4, finishPhaseExpiry:!xuanhuoRevealLane, revealConflict:xuanhuoRevealLane}));
  } else if (jiananLane) {
    assert.equal(jiananCosts, 1);
    assert.equal(jiananChoices, 1);
    for (const client of clients) {
      const key = "@jianan_skills";
      const expected = client.playerId === client.recorder.seats[1] ?
        [[key, ["jianan__ld__jieyue"]], [key, 0]] : [[key, 0]];
      assert.deepEqual(client.recorder.playerMarkUpdates, expected);
    }
    console.log(JSON.stringify({status:"PASS", lane, producer:"jianan", publicMarkAudiences:3,
      reconnectAudiences:2, observerSnapshot:true, skillCost:true, skillChoice:true, resetAudiences:4, lordTurnExpiry:true}));
  } else if (duanchangLane) {
    assert.equal(duanchangChoices, 1);
    for (const client of clients) {
      const reveals = client.recorder.duanchangReveals;
      assert.ok(reveals.some(([slot, general]) => slot === "general" && general === "hs__guojia"));
      assert.ok(reveals.every(([slot, general]) => general === "anjiang" || (slot === "general" && general === "hs__guojia")));
      const expected = client.playerId === client.recorder.seats[2] ? Object.entries(expectedPlayerMarks(client.recorder.seats, client.playerId)) : [];
      assert.deepEqual(client.recorder.playerMarkUpdates, expected);
    }
    console.log(JSON.stringify({status:"PASS", lane, producer:"hs__duanchang", actualDeath:true, hiddenSlotChoice:true,
      publicMarkAudiences:3, privateMarkOwnerOnly:true, reconnectAudiences:2, observerSnapshot:true,
      revealAudiences:4, permanentSkillLoss:true}));
  } else if (tieqiLane) {
    assert.equal(playPrompts, 1);
    assert.equal(tieqiInvokes, 1);
    assert.equal(tieqiChoices, 1);
    for (const client of clients) {
      const key = "@hs__tieqi-turn";
      const expected = client.playerId === client.recorder.seats[1] ?
        [[key, ["hs__guojia"]], [key, 0]] : [[key, 0]];
      assert.deepEqual(client.recorder.playerMarkUpdates, expected);
    }
    console.log(JSON.stringify({status:"PASS", lane, producer:"hs__tieqi", publicMarkAudiences:3,
      reconnectAudiences:2, observerSnapshot:true, physicalPlayCard:true, skillInvoke:true, skillChoice:true,
      resetAudiences:4, invalidity:true, turnHistoryExpiry:true}));
  } else if (chenglueLane) {
    assert.equal(chenglueCosts, 1);
    assert.equal(chenglueChoices, 1);
    for (const client of clients) {
      const key = "@ol_heg__chenglue-turn";
      const expected = client.playerId === client.recorder.seats[1] ?
        [[key, ["log_spade"]], [key, ["log_spade", "log_heart"]], [key, 0]] : [[key, 0]];
      assert.deepEqual(client.recorder.playerMarkUpdates, expected);
    }
    console.log(JSON.stringify({status:"PASS", lane, producer:"ol_heg__chenglue", publicMarkAudiences:3,
      reconnectAudiences:2, observerSnapshot:true, skillCost:true, skillChoice:true, resetAudiences:4, turnHistoryExpiry:true}));
  } else if (playerMarksLane) {
    for (const client of clients) {
      const seats = client.recorder.seats;
      const reset = Object.fromEntries(auditedPlayerMarks.map(key => [key, 0]));
      const populated = expectedPlayerMarks(seats, client.playerId);
      const expected = client.playerId === seats[1] ? [reset] : [reset, populated, reset];
      const updates = client.recorder.playerMarkUpdates;
      assert.equal(updates.length, auditedPlayerMarks.length * expected.length);
      for (const [index, value] of expected.entries()) {
        const offset = index * auditedPlayerMarks.length;
        assert.deepEqual(Object.fromEntries(updates.slice(offset, offset + auditedPlayerMarks.length)), value);
      }
    }
    console.log(JSON.stringify({status:"PASS", lane, publicMarks:8, restrictedMarks:3, audiences:4,
      reconnectAudiences:3, observerSnapshot:true, observerLiveUpdates:true, resetAudiences:4,
      fixture:"deterministic-room-setPlayerMark"}));
  } else if (yingshisLane) {
    const owner = clients.find(client => client.playerId === client.recorder.seats[0]);
    const buddy = clients.find(client => client.playerId === client.recorder.seats[1]);
    const outsider = clients.find(client => client.playerId === client.recorder.seats[2]);
    assert.ok(owner && buddy && outsider);
    assert.ok(reconnectEvidence);
    const ownerViews = [...reconnectEvidence.before, ...owner.recorder.yingshisViews];
    const buddyViews = [...reconnectEvidence.buddyBefore, ...buddy.recorder.yingshisViews];
    assert.deepEqual(ownerViews.map(views => views.length), [1, 1, 1, 0, 1, 0, 1, 0]);
    assert.deepEqual(buddyViews.map(views => views.length), [1, 1, 1, 0]);
    assert.ok(outsider.recorder.yingshisViews.every(views => views.length === 0));
    assert.deepEqual(ownerViews[0], buddyViews[0]);
    assert.deepEqual(ownerViews[1], buddyViews[1]);
    assert.deepEqual(ownerViews[0][0].cards.slice(1), ownerViews[1][0].cards.slice(0, 2));
    assert.deepEqual(ownerViews[1], ownerViews.at(-2));
    assert.ok(yingshisObserver.recorder.yingshisViews.every(views => views.length === 0));
    console.log(JSON.stringify({status: "PASS", lane, audiences: 4, ownerSnapshots: ownerViews.length,
      buddySnapshots: buddyViews.length, outsiderVisibleSnapshots: 0, orderedDraw: true,
      revocations: ["buddy", "phase", "skill"], faceOnly: true,
      reconnectOwnerRestored: reconnectEvidence.ownerRestored, reconnectOutsiderEmpty: reconnectEvidence.outsiderEmpty,
      reconnectBuddyRestored: reconnectEvidence.buddyRestored, observerEmpty: true, changeSelfRevocationAndRestore: true}));
  } else if (liaoyeLane) {
    assert.equal(playPrompts, 4);
    const automatic = clients[0].recorder.liaoyeLogs.at(-1)?.arg;
    assert.ok(automatic === "heg__liaoye_chosen" || automatic === "heg__liaoye_unchosen");
    for (const {recorder, playerId} of clients) {
      const [owner, chooser, other] = recorder.seats;
      const selected = {type: "#heg__liaoye-selected", from: chooser, to: [owner, other], arg: undefined};
      const none = {type: "#heg__liaoye-selected-none", from: chooser, to: [], arg: undefined};
      const choice = (arg: string) => ({type: "#heg__liaoye-damage-choice", from: owner, to: [], arg});
      assert.deepEqual(recorder.liaoyeLogs, [
        selected, choice("heg__liaoye_chosen"),
        selected, choice("heg__liaoye_unchosen"),
        none, choice("heg__liaoye_unchosen"),
        selected, {type: "#heg__liaoye-damage-auto", from: owner, to: [], arg: automatic},
      ]);
      assert.deepEqual(recorder.hpUpdates.at(-1), [automatic === "heg__liaoye_chosen" ? other : chooser, 9]);
      assert.equal(recorder.liaoyeSelections, playerId === chooser ? 4 : 0);
      assert.equal(recorder.liaoyeChoices, playerId === owner ? 4 : 0);
    }
    console.log(JSON.stringify({status: "PASS", lane, cases: 4, publicLogAudiences: 3, ownerOnlyDamageChoice: true}));
  } else if (hiddenSuffix) {
    assert.equal(hiddenGates, 1);
    assert.equal(playPrompts, 1);
    assert.equal(hiddenCardChoices, lane === "hidden-trick" ? 2 : 0);
    assert.equal(hiddenInvokes, hiddenPositive || lane === "hidden-decline" ? 1 : 0);
    assert.equal(jilixChoices, hiddenPositive ? 1 : 0);
    for (const client of clients) {
      const {recorder, playerId} = client;
      const actorId = recorder.seats[1];
      const deputy = lane.includes("deputy") || lane === "hidden-unlit";
      const slot = deputy ? "deputyGeneral" : "general";
      const otherSlot = deputy ? "general" : "deputyGeneral";
      const mark = deputy ? "__heg_deputy" : "__heg_general";
      const otherMark = deputy ? "__heg_general" : "__heg_deputy";
      assert.equal(recorder.hiddenPhase, 2);
      assert.ok(recorder.hiddenPrivateMarks.every(item => item.id === playerId), "private general mark audience");
      assert.ok(recorder.hiddenFakeSkills.every(item => item.id === playerId), "fake skill audience");
      const privateMarks = recorder.hiddenPrivateMarks.filter(item => item.id === actorId);
      assert.equal(privateMarks.some(item => item.mark === mark && item.value === "ld__yanbaihu"), playerId === actorId);
      assert.equal(privateMarks.some(item => item.mark === otherMark && item.value === "ld__huangzu"), playerId === actorId);
      assert.equal(recorder.hiddenFakeSkills.some(item => item.id === actorId && item.name === "ld__jilix"), playerId === actorId);
      const publicGenerals = recorder.hiddenPublicGenerals.filter(item => item.id === actorId);
      assert.ok(publicGenerals.every(item => item.slot !== otherSlot || item.value === "anjiang"), "other slot remains concealed");
      const revealed = publicGenerals.filter(item => item.slot === slot && item.value !== "anjiang").map(item => item.value);
      assert.equal(revealed.includes("ld__yanbaihu"), hiddenPositive);
      assert.equal(revealed.includes("blank_shibing"), lane.endsWith("-remove"));
      assert.ok(revealed.every(value => value === "ld__yanbaihu" || value === "blank_shibing"));
      assert.equal(client.recorder.hiddenPrelightAcks, lane !== "hidden-unlit" && client.playerId === client.recorder.seats[1] ? 1 : 0);
    }
    console.log(JSON.stringify({status:"PASS",lane,hiddenGates,hiddenInvokes,jilixChoices,prelightOwnerOnly:true,privateMarksOwnerOnly:true,fakeSkillsOwnerOnly:true,publicRevealSlotOnly:true,cardChoiceReplies:hiddenCardChoices}));
  } else {
  assert.equal(jilixChoices, chainLane || tlSuffix ? 0 : 4);
  assert.equal(discardPrompts, chainLane || tlSuffix ? 1 : 4);
  assert.equal(showPrompts, chainLane || tlSuffix ? 1 : 4);
  assert.equal(playPrompts, chainLane || tlSuffix ? 1 : 4);
  for (const {recorder} of clients) {
    assert.ok(recorder.hpUpdates.some(([,hp])=>hp===(chainLane || lane === "tl-physical" || lane === "tl-success" ? 9 : tlSuffix ? 10 : 8)));
  }
  if (chainLane) {
    const grants = clients.map(({recorder, playerId}) => ({
      playerId,
      seats: recorder.seats,
      third: recorder.chainMoves.filter(move => move.label === "tqs_qa_parity_third"),
      shown: recorder.chainMoves.filter(move => move.label === "tqs_qa_parity_shown"),
    }));
    console.log(JSON.stringify({status:'DIAGNOSTIC',stage:'chain grants',audiences:grants.map(grant=>({third:grant.third.map(move=>typeof move.ref),shown:grant.shown.map(move=>typeof move.ref)}))}));
    const thirdOwners = grants.filter(grant => grant.playerId === grant.seats[2]);
    const shownOwners = grants.filter(grant => grant.playerId === grant.seats[1]);
    assert.equal(thirdOwners.length, 1);
    assert.equal(shownOwners.length, 1);
    const thirdRef = thirdOwners[0].third[0].ref;
    const shownRef = shownOwners[0].shown[0].ref;
    assert.ok(typeof thirdRef === "number" && typeof shownRef === "number" && thirdRef !== shownRef,
      "owners must receive distinct physical card references");
    const thirdAliases = new Set<string>();
    for (const [index, {recorder}] of clients.entries()) {
      const {chainMoves, chainShows, seats} = recorder;
      const third = chainMoves.filter(move => move.label === "tqs_qa_parity_third");
      const shown = chainMoves.filter(move => move.label === "tqs_qa_parity_shown");
      assert.equal(third.length, 1);
      assert.equal(shown.length, 1);
      assert.ok(third[0].to === seats[2] && third[0].toArea === 1);
      assert.ok(shown[0].to === seats[1] && shown[0].toArea === 1);
      if (grants[index] !== thirdOwners[0]) {
        assert.ok(typeof third[0].ref === "string" && third[0].ref.startsWith("h:"));
        thirdAliases.add(third[0].ref);
        assert.ok(!chainMoves.slice(chainMoves.indexOf(third[0])).some(move => move.ref === thirdRef || move.retired.includes(thirdRef)),
          "third-seat card ID exposed in movement");
      } else assert.equal(third[0].ref, thirdRef);
      if (grants[index] !== shownOwners[0]) assert.ok(typeof shown[0].ref === "string" && shown[0].ref.startsWith("h:"));
      else assert.equal(shown[0].ref, shownRef);
      assert.equal(chainShows.length, 1);
      assert.ok(chainShows[0].source === seats[1] && chainShows[0].refs.length === 1 && chainShows[0].refs[0] === shownRef,
        "public show must identify the direct target's card only");
      const discard = chainMoves.filter(move => move.from === seats[1] && move.fromArea === 1 && move.toArea === 7 && move.ref === shownRef);
      assert.equal(discard.length, 1);
      if (grants[index] !== shownOwners[0]) assert.ok(discard[0].retired.includes(shown[0].ref), "shown-card alias not retired on discard");
      assert.ok(!chainMoves.slice(chainMoves.indexOf(third[0]) + 1).some(move => move.ref === third[0].ref || move.retired.includes(third[0].ref)),
        "third-seat card moved after private grant");
    }
    assert.equal(thirdAliases.size, 2);
    console.log(JSON.stringify({status:'PASS',lane:'chain',privateGrantAudiences:3,distinctOutsiderAliases:2,publicShowAudiences:3,exactDiscardAudiences:3,thirdCardMovementAndShowPrivacy:true}));
  }
  }
  // GameOver precedes the native room's final account updates. Return to the
  // lobby through the normal command before closing the transport.
  await delay(500);
  for (const client of clients) notify(client.socket, "QuitRoom");
  await Promise.all(clients.map(client => client.recorder.wait("EnterLobby")));
  await delay(250);
  function finishWrites(socket) {
    return new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(Error("socket finish timeout")), 5000);
      socket.end(() => { clearTimeout(timer); resolve(); });
    });
  }
  if (gatewayUrl) {
    // Let the native lobby process each gateway disconnect before closing the
    // next peer, so its departure broadcast can reach the remaining sockets.
    for (const {socket} of clients) {
      await finishWrites(socket);
      await delay(250);
    }
  } else {
    await Promise.all(clients.map(({socket}) => finishWrites(socket)));
  }
  await delay(250);
  console.log(JSON.stringify({status:'PASS',lane,jilixChoices,discardPrompts,showPrompts,playPrompts,gameOverNotifications:clients.length,lobbyReturns:clients.length,writeEnds:clients.length,bounded:true}));
} catch(error) {
  console.log(JSON.stringify({status:'DIAGNOSTIC',errorClass:error.name,category:['native error packet','wire decoder error','timed out waiting for CardWireNegotiated','timed out waiting for Observe','unsupported snapshot CBOR type','fixture socket disconnected','nonempty hands must be observed'].find(x=>String(error.message).includes(x))??'other',locations:String(error.stack).match(/skill-parity-native\.mts:\d+:\d+/g)}));
  process.exitCode=1;
} finally {
  for (const socket of open) socket.destroy();
}
