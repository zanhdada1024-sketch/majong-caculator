import { useState, useRef } from "react";

// ========== CONSTANTS ==========
const MAN_CHARS = ["一","二","三","四","五","六","七","八","九"];
const WIND_TILES = ["東","南","西","北"];
const DRAGON_TILES = ["白","發","中"];

function getTileDisplay(type, value) {
  if (type === "man") return { char: MAN_CHARS[value - 1], sub: "萬" };
  if (type === "pin") return { char: value, sub: "餅" };
  if (type === "sou") return { char: value, sub: "索" };
  if (type === "honor") return { char: value, sub: "" };
  return { char: "?", sub: "" };
}

// ========== MAHJONG ENGINE ==========

// Build count map from tile array
function buildCounts(tiles) {
  const c = {};
  tiles.forEach(t => {
    const k = `${t.type}_${t.value}`;
    c[k] = (c[k] || 0) + 1;
  });
  return c;
}

// ---------- Hand structure parsers ----------

function isKokushi(tiles) {
  if (tiles.length !== 14) return false;
  const TERMINALS = ["man_1","man_9","pin_1","pin_9","sou_1","sou_9",
    "honor_東","honor_南","honor_西","honor_北","honor_白","honor_發","honor_中"];
  const keys = new Set(tiles.map(t => `${t.type}_${t.value}`));
  return TERMINALS.every(k => keys.has(k));
}

function isChiitoi(counts) {
  const vals = Object.values(counts);
  return vals.length === 7 && vals.every(v => v === 2);
}

function isChuuren(tiles) {
  // 九連寶燈: same suit (man/pin/sou), contains 1112345678999 + any 1 tile of same suit
  if (tiles.length !== 14) return false;
  const types = new Set(tiles.map(t => t.type));
  if (types.size !== 1 || types.has("honor")) return false;
  const suit = [...types][0];
  const counts = buildCounts(tiles);
  const PATTERN = { 1:3, 2:1, 3:1, 4:1, 5:1, 6:1, 7:1, 8:1, 9:3 };
  // Base pattern: subtract base, should have exactly one extra tile
  const extra = {};
  for (let v = 1; v <= 9; v++) {
    const k = `${suit}_${v}`;
    const diff = (counts[k] || 0) - PATTERN[v];
    if (diff < 0) return false; // missing required tile
    if (diff > 0) extra[k] = diff;
  }
  const extraTotal = Object.values(extra).reduce((a,b)=>a+b,0);
  return extraTotal === 1;
}

// Try all decompositions of counts into 4 mentsu + 1 jantai
// Returns array of { mentsuList, jantai } or empty array if invalid
function tryDecompose(counts) {
  const results = [];
  const keys = Object.keys(counts);
  for (const jKey of keys) {
    if (counts[jKey] < 2) continue;
    const rem = { ...counts };
    rem[jKey] -= 2;
    const [jt, jv] = jKey.split("_");
    const mentsuSets = [];
    findAllMentsu(rem, mentsuSets, []);
    for (const ml of mentsuSets) {
      results.push({ mentsuList: ml, jantai: { type: jt, value: jv } });
    }
  }
  return results;
}

function findAllMentsu(counts, results, current) {
  // Find first non-zero key
  let firstKey = null;
  for (const k of Object.keys(counts)) {
    if (counts[k] > 0) { firstKey = k; break; }
  }
  if (!firstKey) {
    results.push([...current]);
    return;
  }
  const [type, value] = firstKey.split("_");

  // Option A: koutsu
  if (counts[firstKey] >= 3) {
    counts[firstKey] -= 3;
    findAllMentsu(counts, results, [...current, { type:"koutsu", tiles:[firstKey,firstKey,firstKey], closed:true }]);
    counts[firstKey] += 3;
  }

  // Option B: shuntsu (number tiles only)
  if (type !== "honor") {
    const v = parseInt(value);
    const k2 = `${type}_${v+1}`, k3 = `${type}_${v+2}`;
    if ((counts[k2]||0) > 0 && (counts[k3]||0) > 0) {
      counts[firstKey] -= 1; counts[k2] -= 1; counts[k3] -= 1;
      findAllMentsu(counts, results, [...current, { type:"shuntsu", tiles:[firstKey,k2,k3], closed:true }]);
      counts[firstKey] += 1; counts[k2] += 1; counts[k3] += 1;
    }
  }
}

// Best decomposition: returns null or { mentsuList, jantai, agariType }
function findBestHand(tiles, counts) {
  if (isKokushi(tiles)) return [{ mentsuList:[], jantai:null, agariType:"kokushi" }];
  if (isChuuren(tiles)) return [{ mentsuList:[], jantai:null, agariType:"chuuren" }];
  if (isChiitoi(counts)) return [{ mentsuList:[], jantai:null, agariType:"chiitoi" }];
  const decomps = tryDecompose(counts);
  return decomps.map(d => ({ ...d, agariType:"normal" }));
}

// ---------- Yaku checkers ----------

function checkPinfu(ml, jantai, ctx) {
  if (!ml.every(m => m.type === "shuntsu" && m.closed)) return false;
  const { jikaze, bakaze } = ctx;
  if (jantai.type === "honor") {
    if (DRAGON_TILES.includes(jantai.value)) return false;
    if (jantai.value === jikaze || jantai.value === bakaze) return false;
  }
  // agari wait must be ryanmen - simplified: allow if any shuntsu can form ryanmen
  return true;
}

function checkIipeiko(ml) {
  if (!ml.every(m => m.closed)) return false;
  const shuntsu = ml.filter(m => m.type === "shuntsu");
  for (let i = 0; i < shuntsu.length; i++)
    for (let j = i+1; j < shuntsu.length; j++)
      if (shuntsu[i].tiles.join() === shuntsu[j].tiles.join()) return true;
  return false;
}

function checkRyanpeiko(ml) {
  if (!ml.every(m => m.closed)) return false;
  const shuntsu = ml.filter(m => m.type === "shuntsu");
  if (shuntsu.length < 4) return false;
  const used = new Array(shuntsu.length).fill(false);
  let pairCount = 0;
  for (let i = 0; i < shuntsu.length; i++) {
    if (used[i]) continue;
    for (let j = i+1; j < shuntsu.length; j++) {
      if (!used[j] && shuntsu[i].tiles.join() === shuntsu[j].tiles.join()) {
        pairCount++; used[i] = used[j] = true; break;
      }
    }
  }
  return pairCount === 2;
}

function checkTanyao(tiles) {
  return tiles.every(t => {
    if (t.type === "honor") return false;
    const v = parseInt(t.value);
    return v >= 2 && v <= 8;
  });
}

function checkYakuhai(ml, jikaze, bakaze) {
  const yaku = [];
  ml.forEach(m => {
    if (m.type !== "koutsu" && m.type !== "kantsu") return;
    const [type, val] = m.tiles[0].split("_");
    if (type !== "honor") return;
    if (val === "中") yaku.push({ name:"中", han:1 });
    if (val === "白") yaku.push({ name:"白", han:1 });
    if (val === "發") yaku.push({ name:"發", han:1 });
    if (val === jikaze) yaku.push({ name:`自風 ${val}`, han:1 });
    // avoid double-counting if jikaze === bakaze
    if (val === bakaze && val !== jikaze) yaku.push({ name:`場風 ${val}`, han:1 });
    if (val === bakaze && val === jikaze) {
      // replace last push with double wind
      const last = yaku[yaku.length-1];
      if (last && last.name === `自風 ${val}`) {
        yaku.push({ name:`場風 ${val}`, han:1 });
      }
    }
  });
  return yaku;
}

function isMenzen(ml) { return ml.every(m => m.closed); }

function checkHonitsu(tiles, ml) {
  const numSuits = new Set(tiles.filter(t=>t.type!=="honor").map(t=>t.type));
  const hasHonor = tiles.some(t=>t.type==="honor");
  if (numSuits.size === 1 && hasHonor) return { valid:true, menzen:isMenzen(ml) };
  return { valid:false };
}

function checkChinitsu(tiles, ml) {
  const types = new Set(tiles.map(t=>t.type));
  if (types.size === 1 && !types.has("honor")) return { valid:true, menzen:isMenzen(ml) };
  return { valid:false };
}

function checkSanshokuDoujun(ml) {
  const sh = ml.filter(m=>m.type==="shuntsu");
  for (const m of sh) {
    const v = m.tiles[0].split("_")[1];
    const suits = ["man","pin","sou"];
    if (suits.every(s => sh.some(x => x.tiles[0] === `${s}_${v}`)))
      return { valid:true, menzen:isMenzen(ml) };
  }
  return { valid:false };
}

function checkSanshokuDoukou(ml) {
  const ko = ml.filter(m=>m.type==="koutsu"||m.type==="kantsu");
  for (const m of ko) {
    const [type,v] = m.tiles[0].split("_");
    if (type==="honor") continue;
    if (["man","pin","sou"].every(s=>ko.some(x=>x.tiles[0]===`${s}_${v}`))) return true;
  }
  return false;
}

function checkIttsu(ml) {
  const sh = ml.filter(m=>m.type==="shuntsu");
  for (const suit of ["man","pin","sou"]) {
    const suitSh = sh.filter(m=>m.tiles[0].startsWith(suit));
    const vals = suitSh.map(m=>parseInt(m.tiles[0].split("_")[1]));
    if (vals.includes(1)&&vals.includes(4)&&vals.includes(7))
      return { valid:true, menzen:isMenzen(ml) };
  }
  return { valid:false };
}

function checkToitoi(ml) { return ml.every(m=>m.type==="koutsu"||m.type==="kantsu"); }

function checkSanankou(ml, tsumo) {
  // closed koutsu: tsumo makes all closed, ron makes the winning set open
  const closed = ml.filter(m=>(m.type==="koutsu"||m.type==="kantsu")&&m.closed);
  return closed.length >= 3;
}

function checkSankantsu(ml) { return ml.filter(m=>m.type==="kantsu").length >= 3; }

function checkChanta(ml, jantai) {
  const hasTerminalOrHonor = m => m.tiles.some(t => {
    if (t.startsWith("honor")) return true;
    const v = parseInt(t.split("_")[1]);
    return v===1||v===9;
  });
  if (!ml.every(hasTerminalOrHonor)) return false;
  const jIsTerminalOrHonor = jantai.type==="honor" || parseInt(jantai.value)===1 || parseInt(jantai.value)===9;
  if (!jIsTerminalOrHonor) return false;
  // must have at least one shuntsu and at least one honor
  const hasShuntsu = ml.some(m=>m.type==="shuntsu");
  const hasHonorMentsu = ml.some(m=>m.tiles[0].startsWith("honor")) || jantai.type==="honor";
  if (!hasShuntsu || !hasHonorMentsu) return false;
  return { valid:true, menzen:isMenzen(ml) };
}

function checkJunchan(ml, jantai) {
  const hasTerminal = m => m.tiles.some(t => {
    if (t.startsWith("honor")) return false;
    const v = parseInt(t.split("_")[1]); return v===1||v===9;
  });
  if (!ml.every(hasTerminal)) return false;
  if (jantai.type==="honor") return false;
  if (parseInt(jantai.value)!==1&&parseInt(jantai.value)!==9) return false;
  if (!ml.some(m=>m.type==="shuntsu")) return false;
  return { valid:true, menzen:isMenzen(ml) };
}

function checkShousangen(ml, jantai) {
  const dragonKo = ml.filter(m=>(m.type==="koutsu"||m.type==="kantsu")&&DRAGON_TILES.includes(m.tiles[0].split("_")[1]));
  if (dragonKo.length !== 2) return false;
  return jantai.type==="honor" && DRAGON_TILES.includes(jantai.value);
}

function checkSuuankou(ml, tsumo) {
  return tsumo && ml.every(m=>(m.type==="koutsu"||m.type==="kantsu")&&m.closed);
}
function checkDaisangen(ml) {
  return DRAGON_TILES.every(d=>ml.some(m=>(m.type==="koutsu"||m.type==="kantsu")&&m.tiles[0]===`honor_${d}`));
}
function checkShousuushi(ml, jantai) {
  const windKo = ml.filter(m=>(m.type==="koutsu"||m.type==="kantsu")&&WIND_TILES.includes(m.tiles[0].split("_")[1]));
  if (windKo.length!==3) return false;
  return jantai.type==="honor" && WIND_TILES.includes(jantai.value);
}
function checkDaisuushi(ml) {
  return WIND_TILES.every(w=>ml.some(m=>(m.type==="koutsu"||m.type==="kantsu")&&m.tiles[0]===`honor_${w}`));
}
function checkTsuuiisou(tiles) { return tiles.every(t=>t.type==="honor"); }
function checkChinroutou(tiles) {
  return tiles.every(t=>{
    if(t.type==="honor") return false;
    return parseInt(t.value)===1||parseInt(t.value)===9;
  });
}
function checkRyuuiisou(tiles) {
  const green = new Set(["sou_2","sou_3","sou_4","sou_6","sou_8","honor_發"]);
  return tiles.every(t=>green.has(`${t.type}_${t.value}`));
}

// ---------- Fu calculation ----------

function calcMentsuFu(m) {
  const [type, val] = m.tiles[0].split("_");
  const isYaochuu = type==="honor" || parseInt(val)===1 || parseInt(val)===9;
  if (m.type==="shuntsu") return 0;
  // base fu: minkou simples=2, yaochuu=4; ankou doubles that; kantsu doubles again
  let base;
  if (m.type==="koutsu") {
    base = isYaochuu ? 4 : 2;
    if (m.closed) base *= 2; // ankou
  } else if (m.type==="kantsu") {
    base = isYaochuu ? 16 : 8;
    if (m.closed) base *= 2; // ankan
  } else return 0;
  return base;
}

function calcJantaiFu(jantai, jikaze, bakaze) {
  if (!jantai) return 0;
  const v = jantai.value;
  if (DRAGON_TILES.includes(v)) return 2;
  let fu = 0;
  if (v === jikaze) fu += 2;
  if (v === bakaze) fu += 2;
  return fu;
}

// Compute fu for a given decomposition
function calcFu(ml, jantai, agariType, ctx, isPinfu) {
  const { tsumo } = ctx;
  if (agariType === "chiitoi") return 25;
  if (agariType !== "normal") return 30; // fallback

  let fu = 30; // base: menzen ron=30, other base situations

  // Determine base fu
  const allClosed = isMenzen(ml);
  if (tsumo) {
    fu = 20; // base for tsumo
    if (!isPinfu) fu += 2; // tsumo fu (pinfu tsumo = 20fu special case)
  } else {
    // ron
    if (allClosed) {
      fu = 30; // menzen ron gets base 30
    } else {
      fu = 30; // open hand base 30
    }
  }

  if (isPinfu) {
    // pinfu tsumo = 20fu, pinfu ron = 30fu (menzen ron)
    return tsumo ? 20 : 30;
  }

  // Add mentsu fu
  ml.forEach(m => { fu += calcMentsuFu(m); });
  // Add jantai fu
  fu += calcJantaiFu(jantai, ctx.jikaze, ctx.bakaze);

  return fu;
}

// ---------- Score table ----------
// Standard point lookup table (base points = fu * 2^(han+2))
function roundUp100(n) { return Math.ceil(n / 100) * 100; }

function calcScore(han, fu, ctx) {
  const { tsumo, jikaze, bakaze, honba } = ctx;
  const isDealer = jikaze === bakaze; // east seat = dealer only when jikaze===bakaze in same-wind or just track dealer seat
  // Actually "dealer" means the player is 東 (seat wind = 東)
  const dealer = jikaze === "東";
  const honbaBonus = honba * 100;

  // Mangan+ fixed scores
  const manganBase = dealer ? 12000 : 8000;
  const haneman = dealer ? 18000 : 12000;
  const baiman = dealer ? 24000 : 16000;
  const sanbaiman = dealer ? 36000 : 24000;
  const yakuman = dealer ? 48000 : 32000;

  const label_map = [null,null,null,null,null,
    "満貫","満貫","跳満","跳満","倍満","倍満","倍満",
    "三倍満","三倍満","役満"
  ];

  if (han >= 13) {
    return buildScoreResult(yakuman, tsumo, dealer, honba, "役満");
  }
  if (han >= 11) return buildScoreResult(sanbaiman, tsumo, dealer, honba, "三倍満");
  if (han >= 8) return buildScoreResult(baiman, tsumo, dealer, honba, "倍満");
  if (han >= 6) return buildScoreResult(haneman, tsumo, dealer, honba, "跳満");

  const basePoints = fu * Math.pow(2, han + 2);
  if (han >= 5 || basePoints >= 2000) {
    return buildScoreResult(manganBase, tsumo, dealer, honba, "満貫");
  }

  // Normal calculation
  if (tsumo) {
    if (dealer) {
      const each = roundUp100(basePoints * 2);
      const total = each * 3 + honbaBonus * 3;
      return { total, label:null, perPlayer: each, honbaBonus };
    } else {
      const dealerPay = roundUp100(basePoints * 2);
      const nonDealerPay = roundUp100(basePoints);
      const total = dealerPay + nonDealerPay * 2 + honbaBonus * 3;
      return { total, label:null, dealer: dealerPay, nonDealer: nonDealerPay, honbaBonus };
    }
  } else {
    // ron
    const multiplier = dealer ? 6 : 4;
    const payment = roundUp100(basePoints * multiplier);
    return { total: payment + honbaBonus, label:null, honbaBonus };
  }
}

function buildScoreResult(baseRon, tsumo, dealer, honba, label) {
  const hb = honba * 100;
  if (!tsumo) {
    return { total: baseRon + hb, label, honbaBonus: hb };
  }
  // tsumo: dealer each = base/3 (rounded), non-dealer = dealer pays double
  if (dealer) {
    const each = roundUp100(baseRon / 3);
    return { total: each * 3 + hb * 3, label, perPlayer: each, honbaBonus: hb };
  } else {
    const dealerPay = roundUp100(baseRon / 2);
    const nonDealerPay = roundUp100(baseRon / 4);
    return { total: dealerPay + nonDealerPay * 2 + hb * 3, label, dealer: dealerPay, nonDealer: nonDealerPay, honbaBonus: hb };
  }
}

// ---------- Dora ----------
function calcDora(tiles, doraIndicators, uraIndicators, akaCount) {
  const next = (type, val) => {
    if (type === "honor") {
      if (WIND_TILES.includes(val)) return WIND_TILES[(WIND_TILES.indexOf(val)+1)%4];
      return DRAGON_TILES[(DRAGON_TILES.indexOf(val)+1)%3];
    }
    const v = parseInt(val); return String(v===9?1:v+1);
  };
  const count = (indicators) => {
    let c = 0;
    (indicators||[]).forEach(ind => {
      if (!ind) return;
      const [type,val] = ind.split("_");
      const doraTile = `${type}_${next(type,val)}`;
      tiles.forEach(t => { if(`${t.type}_${t.value}`===doraTile) c++; });
    });
    return c;
  };
  return {
    dora: count(doraIndicators) + akaCount,
    doraNonAka: count(doraIndicators),
    aka: akaCount,
    ura: count(uraIndicators)
  };
}

// ---------- Main analysis ----------
function analyzeHand(tiles, ctx) {
  if (tiles.length < 13 || tiles.length > 14) {
    return { valid:false, message:"手牌張數不正確（請輸入13或14張）" };
  }

  const akaCount = tiles.filter(t=>t.aka).length;
  const counts = buildCounts(tiles);

  // Special: 天和/地和 (manual flags only – handled in UI)
  // Special: Kokushi
  if (isKokushi(tiles)) {
    const score = calcYakumanScoreCtx(ctx);
    return { valid:true, yaku:[{name:"国士無双", han:13, yakuman:true}], han:13, fu:0, yakuman:true,
      dora: calcDora(tiles, ctx.dora, ctx.uradora, akaCount), akaCount, score };
  }

  // Chuuren
  if (isChuuren(tiles)) {
    const score = calcYakumanScoreCtx(ctx);
    return { valid:true, yaku:[{name:"九連寶燈", han:13, yakuman:true}], han:13, fu:0, yakuman:true,
      dora: calcDora(tiles, ctx.dora, ctx.uradora, akaCount), akaCount, score };
  }

  // Chiitoi
  if (isChiitoi(counts)) {
    return analyzeChiitoi(tiles, counts, ctx, akaCount);
  }

  // Normal decomposition – try all and pick best score
  const decomps = tryDecompose(counts);
  if (decomps.length === 0) {
    return { valid:false, message:"無法和牌（手牌無法構成有效牌型）" };
  }

  let best = null;
  for (const d of decomps) {
    const res = analyzeNormal(tiles, d.mentsuList, d.jantai, ctx, akaCount);
    if (!res.valid) continue;
    if (!best || res.han > best.han || (res.han===best.han && res.fu>best.fu)) best=res;
  }

  if (!best) return { valid:false, message:"無役（沒有符合的役種）" };
  return best;
}

function analyzeChiitoi(tiles, counts, ctx, akaCount) {
  const { riichi, tsumo } = ctx;
  const yakuList = [];
  let han = 0;

  yakuList.push({ name:"七対子", han:2 });
  han += 2;
  if (riichi==="riichi")  { yakuList.push({name:"立直",han:1}); han+=1; }
  if (riichi==="double") { yakuList.push({name:"ダブル立直",han:2}); han+=2; }
  if (tsumo)             { yakuList.push({name:"門前清自摸和",han:1}); han+=1; }

  const tanyao = checkTanyao(tiles);
  if (tanyao) { yakuList.push({name:"断么九",han:1}); han+=1; }
  const honitsu = checkHonitsu(tiles, []);
  if (honitsu.valid) { yakuList.push({name:"混一色",han:3}); han+=3; }
  const chinitsu = checkChinitsu(tiles, []);
  if (chinitsu.valid) { yakuList.push({name:"清一色",han:6}); han+=6; }

  const doraObj = calcDora(tiles, ctx.dora, ctx.uradora, akaCount);
  if (doraObj.dora > 0) han += doraObj.dora;
  if (riichi!=="none" && doraObj.ura > 0) han += doraObj.ura;

  if (han === (doraObj.dora + (riichi!=="none"?doraObj.ura:0) + (tsumo&&!riichi?1:0) + (!tsumo&&!riichi?0:0))
      && yakuList.every(y=>y.name.includes("ドラ")||y.name==="門前清自摸和")) {
    // no real yaku besides tsumo/riichi handled above
  }

  const score = calcScore(han, 25, ctx);
  return { valid:true, yaku:yakuList, han, fu:25, dora:doraObj, akaCount, score };
}

function analyzeNormal(tiles, ml, jantai, ctx, akaCount) {
  const { riichi, tsumo, jikaze, bakaze } = ctx;
  const yakuList = [];
  let han = 0;

  // ---- Yakuman checks first ----
  if (checkSuuankou(ml, tsumo)) {
    const s = calcYakumanScoreCtx(ctx);
    return { valid:true, yaku:[{name:"四暗刻",han:13,yakuman:true}], han:13, fu:0, yakuman:true,
      dora:calcDora(tiles,ctx.dora,ctx.uradora,akaCount), akaCount, score:s };
  }
  if (checkDaisangen(ml)) {
    const s = calcYakumanScoreCtx(ctx);
    return { valid:true, yaku:[{name:"大三元",han:13,yakuman:true}], han:13, fu:0, yakuman:true,
      dora:calcDora(tiles,ctx.dora,ctx.uradora,akaCount), akaCount, score:s };
  }
  if (checkDaisuushi(ml)) {
    const s = calcYakumanScoreCtx(ctx);
    return { valid:true, yaku:[{name:"大四喜",han:13,yakuman:true}], han:13, fu:0, yakuman:true,
      dora:calcDora(tiles,ctx.dora,ctx.uradora,akaCount), akaCount, score:s };
  }
  if (checkShousuushi(ml, jantai)) {
    const s = calcYakumanScoreCtx(ctx);
    return { valid:true, yaku:[{name:"小四喜",han:13,yakuman:true}], han:13, fu:0, yakuman:true,
      dora:calcDora(tiles,ctx.dora,ctx.uradora,akaCount), akaCount, score:s };
  }
  if (checkTsuuiisou(tiles)) {
    const s = calcYakumanScoreCtx(ctx);
    return { valid:true, yaku:[{name:"字一色",han:13,yakuman:true}], han:13, fu:0, yakuman:true,
      dora:calcDora(tiles,ctx.dora,ctx.uradora,akaCount), akaCount, score:s };
  }
  if (checkChinroutou(tiles)) {
    const s = calcYakumanScoreCtx(ctx);
    return { valid:true, yaku:[{name:"清老頭",han:13,yakuman:true}], han:13, fu:0, yakuman:true,
      dora:calcDora(tiles,ctx.dora,ctx.uradora,akaCount), akaCount, score:s };
  }
  if (checkRyuuiisou(tiles)) {
    const s = calcYakumanScoreCtx(ctx);
    return { valid:true, yaku:[{name:"緑一色",han:13,yakuman:true}], han:13, fu:0, yakuman:true,
      dora:calcDora(tiles,ctx.dora,ctx.uradora,akaCount), akaCount, score:s };
  }

  // ---- Normal yaku ----
  const isPinfu = checkPinfu(ml, jantai, ctx);
  if (isPinfu) { yakuList.push({name:"平和",han:1}); han+=1; }

  // Riichi
  if (riichi==="riichi")  { yakuList.push({name:"立直",han:1}); han+=1; }
  if (riichi==="double") { yakuList.push({name:"ダブル立直",han:2}); han+=2; }

  // Menzen tsumo
  if (tsumo && isMenzen(ml)) { yakuList.push({name:"門前清自摸和",han:1}); han+=1; }

  // Ryanpeiko (supersedes iipeiko)
  if (checkRyanpeiko(ml)) {
    yakuList.push({name:"二盃口",han:3}); han+=3;
  } else if (checkIipeiko(ml)) {
    yakuList.push({name:"一盃口",han:1}); han+=1;
  }

  // Tanyao
  if (checkTanyao(tiles)) { yakuList.push({name:"断么九",han:1}); han+=1; }

  // Yakuhai
  checkYakuhai(ml,jikaze,bakaze).forEach(y=>{ yakuList.push(y); han+=y.han; });

  // Honitsu / Chinitsu (mutually exclusive)
  const chinitsu = checkChinitsu(tiles, ml);
  const honitsu  = checkHonitsu(tiles, ml);
  if (chinitsu.valid) {
    const h = chinitsu.menzen?6:5;
    yakuList.push({name:"清一色",han:h}); han+=h;
  } else if (honitsu.valid) {
    const h = honitsu.menzen?3:2;
    yakuList.push({name:"混一色",han:h}); han+=h;
  }

  // Sanshoku doukou
  if (checkSanshokuDoukou(ml)) { yakuList.push({name:"三色同刻",han:2}); han+=2; }

  // Sanshoku doujun
  const ssd = checkSanshokuDoujun(ml);
  if (ssd.valid) { const h=ssd.menzen?2:1; yakuList.push({name:"三色同順",han:h}); han+=h; }

  // Ittsu
  const ittsu = checkIttsu(ml);
  if (ittsu.valid) { const h=ittsu.menzen?2:1; yakuList.push({name:"一気通貫",han:h}); han+=h; }

  // Toitoi
  if (checkToitoi(ml)) { yakuList.push({name:"対々和",han:2}); han+=2; }

  // Sanankou
  if (checkSanankou(ml,tsumo)) { yakuList.push({name:"三暗刻",han:2}); han+=2; }

  // Sankantsu
  if (checkSankantsu(ml)) { yakuList.push({name:"三槓子",han:2}); han+=2; }

  // Junchan (supersedes chanta)
  const junchan = checkJunchan(ml,jantai);
  const chanta  = checkChanta(ml,jantai);
  if (junchan && junchan.valid) {
    const h=junchan.menzen?3:2; yakuList.push({name:"純全帯么九",han:h}); han+=h;
  } else if (chanta && chanta.valid) {
    const h=chanta.menzen?2:1; yakuList.push({name:"混全帯么九",han:h}); han+=h;
  }

  // Shousangen
  if (checkShousangen(ml,jantai)) { yakuList.push({name:"小三元",han:2}); han+=2; }

  // Must have at least one yaku (dora doesn't count)
  if (yakuList.length === 0 && riichi==="none") {
    return { valid:false };
  }

  // Fu
  let rawFu = calcFu(ml, jantai, "normal", ctx, isPinfu);
  const fu = isPinfu ? (tsumo?20:30) : Math.ceil(rawFu/10)*10;

  // Dora
  const doraObj = calcDora(tiles, ctx.dora, ctx.uradora, akaCount);
  if (doraObj.dora > 0) han += doraObj.dora;
  if (riichi!=="none" && doraObj.ura > 0) han += doraObj.ura;

  const score = calcScore(han, fu, ctx);
  return { valid:true, yaku:yakuList, han, fu, dora:doraObj, akaCount, score, mentsuList:ml, jantai };
}

function calcYakumanScoreCtx(ctx) {
  const { tsumo, jikaze, honba } = ctx;
  const dealer = jikaze === "東";
  const hb = honba * 100;
  if (!tsumo) return { total:(dealer?48000:32000)+hb, label:"役満", honbaBonus:hb };
  if (dealer) return { total:16000*3+hb*3, label:"役満", perPlayer:16000, honbaBonus:hb };
  return { total:16000+8000*2+hb*3, label:"役満", dealer:16000, nonDealer:8000, honbaBonus:hb };
}

// ========== TILE COMPONENT ==========
function Tile({ type, value, aka, size="md", onClick, count, dimmed }) {
  const { char, sub } = getTileDisplay(type, value);
  const isRed = type!=="honor" && parseInt(value)===5 && aka;
  return (
    <button
      className={`tile tile-${size}${isRed?" tile-red":""}${dimmed?" tile-dimmed":""}`}
      onClick={onClick}
      title={`${char}${sub}${aka?"（赤）":""}`}
    >
      <span className="tile-char">{char}</span>
      {sub && <span className="tile-sub">{sub}</span>}
      {aka && <span className="tile-aka-badge">赤</span>}
      {count > 0 && <span className="tile-cnt">{count}</span>}
    </button>
  );
}

// ========== MAIN APP ==========
export default function MahjongCalculator() {
  const [darkMode, setDarkMode] = useState(true);
  const [hand, setHand] = useState([]);
  const [ctx, setCtx] = useState({
    jikaze:"東", bakaze:"東",
    dora:[], uradora:[],
    honba:0, tsumo:false, riichi:"none",
    tenhou:false, chiihou:false,
  });
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [tab, setTab] = useState("hand");
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState(null);
  const [doraSelecting, setDoraSelecting] = useState(null);
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const streamRef = useRef(null);

  const tileCount = {};
  hand.forEach(t => { const k=`${t.type}_${t.value}`; tileCount[k]=(tileCount[k]||0)+1; });

  const addTile = (type, value, aka=false) => {
    if (hand.length >= 14) return;
    if ((tileCount[`${type}_${value}`]||0) >= 4) return;
    setHand(h => [...h, { type, value, aka }]);
  };

  const removeTile = idx => setHand(h => h.filter((_,i)=>i!==idx));
  const clearHand = () => { setHand([]); setResult(null); };

  const handleAnalyze = async () => {
    if (hand.length < 13) { setResult({valid:false,message:"請先輸入至少13張手牌"}); setTab("result"); return; }
    setLoading(true); setTab("result");

    // Tenhou / Chiihou override
    if (ctx.tenhou) {
      const s = calcYakumanScoreCtx(ctx);
      const doraObj = calcDora(hand, ctx.dora, ctx.uradora, hand.filter(t=>t.aka).length);
      setResult({ valid:true, yaku:[{name:"天和",han:13,yakuman:true}], han:13, fu:0, yakuman:true, dora:doraObj, akaCount:hand.filter(t=>t.aka).length, score:s });
      setLoading(false); return;
    }
    if (ctx.chiihou) {
      const s = calcYakumanScoreCtx(ctx);
      const doraObj = calcDora(hand, ctx.dora, ctx.uradora, hand.filter(t=>t.aka).length);
      setResult({ valid:true, yaku:[{name:"地和",han:13,yakuman:true}], han:13, fu:0, yakuman:true, dora:doraObj, akaCount:hand.filter(t=>t.aka).length, score:s });
      setLoading(false); return;
    }

    const localResult = analyzeHand(hand, ctx);

    // AI comment
    try {
      const handDesc = hand.map(t => {
        const {char,sub} = getTileDisplay(t.type,t.value);
        return `${char}${sub}${t.aka?"(赤)":""}`;
      }).join("、");

      const response = await fetch("/api/chat", {
        method:"POST",
        headers:{"Content-Type":"application/json"},
        body:JSON.stringify({
          model:"claude-sonnet-4-20250514",
          max_tokens:1000,
          messages:[{role:"user",content:
            `你是日本麻將（日麻）役種與符數計算專家。請分析以下手牌：\n\n` +
            `手牌：${handDesc}\n自風：${ctx.jikaze}　場風：${ctx.bakaze}\n` +
            `和牌：${ctx.tsumo?"自摸":"榮和"}　立直：${ctx.riichi==="none"?"無":ctx.riichi==="riichi"?"立直":"ダブル立直"}\n\n` +
            `用繁體中文，簡潔說明：1)役種與各自翻數 2)符數計算過程 3)注意事項。不要重複計算機已知資訊，補充說明即可。`
          }]
        })
      });
      const data = await response.json();
      setResult({ ...localResult, aiComment: data.content?.[0]?.text||"" });
    } catch(e) {
      setResult(localResult);
    }
    setLoading(false);
  };

  const startCamera = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({video:{facingMode:"environment"}});
      streamRef.current = stream;
      if (videoRef.current) videoRef.current.srcObject = stream;
      setCameraActive(true); setCameraError(null);
    } catch(e) { setCameraError("無法開啟相機："+e.message); }
  };
  const stopCamera = () => { streamRef.current?.getTracks().forEach(t=>t.stop()); setCameraActive(false); };

  const captureAndAnalyze = async () => {
    if (!videoRef.current || !canvasRef.current) return;
    const cv = canvasRef.current;
    cv.width = videoRef.current.videoWidth; cv.height = videoRef.current.videoHeight;
    cv.getContext("2d").drawImage(videoRef.current,0,0);
    const b64 = cv.toDataURL("image/jpeg",0.8).split(",")[1];
    stopCamera(); setLoading(true); setTab("result");
    try {
      const r = await fetch("/api/chat",{
        method:"POST",
        headers:{"Content-Type":"application/json"},
        body:JSON.stringify({
          model:"claude-sonnet-4-20250514", max_tokens:1000,
          messages:[{role:"user",content:[
            {type:"image",source:{type:"base64",media_type:"image/jpeg",data:b64}},
            {type:"text",text:`識別圖中日麻手牌，回傳JSON陣列，每元素{"type":"man/pin/sou/honor","value":"1-9或東南西北白發中","aka":true/false}，只回傳JSON。`}
          ]}]
        })
      });
      const d = await r.json();
      const txt = d.content?.[0]?.text||"[]";
      const parsed = JSON.parse(txt.replace(/```json|```/g,"").trim());
      setHand(parsed.slice(0,14)); setResult(null); setTab("hand");
    } catch(e) { setResult({valid:false,message:"圖片識別失敗："+e.message}); }
    setLoading(false);
  };

  const addDora = (type, value) => {
    const k = `${type}_${value}`;
    if (doraSelecting==="dora") setCtx(c=>({...c,dora:[...c.dora,k]}));
    else setCtx(c=>({...c,uradora:[...c.uradora,k]}));
    setDoraSelecting(null);
  };

  const winds = ["東","南","西","北"];

  return (
    <div className={`app ${darkMode?"dark":"light"}`}>
      <style>{CSS}</style>

      {/* Header */}
      <header className="header">
        <div className="header-left">
          <span className="header-logo">🀄</span>
          <div>
            <div className="header-title">日麻計算機</div>
            <div className="header-sub">役種・符數判定</div>
          </div>
        </div>
        <div className="header-right">
          <button className="icon-btn" onClick={()=>setDarkMode(d=>!d)}>{darkMode?"☀️":"🌙"}</button>
          <button className="icon-btn" onClick={startCamera}>📷</button>
        </div>
      </header>

      {/* Camera */}
      {cameraActive && (
        <div className="modal-bg">
          <div className="modal-box">
            <h3 className="modal-title">📷 拍攝手牌</h3>
            <video ref={videoRef} autoPlay playsInline className="cam-video"/>
            <canvas ref={canvasRef} style={{display:"none"}}/>
            <div className="modal-actions">
              <button className="btn-primary" onClick={captureAndAnalyze}>📸 識別</button>
              <button className="btn-secondary" onClick={stopCamera}>取消</button>
            </div>
          </div>
        </div>
      )}
      {cameraError && <div className="error-bar">{cameraError}</div>}

      {/* Dora selector */}
      {doraSelecting && (
        <div className="modal-bg" onClick={()=>setDoraSelecting(null)}>
          <div className="modal-box" onClick={e=>e.stopPropagation()}>
            <h3 className="modal-title">{doraSelecting==="dora"?"選擇寶牌指示牌":"選擇裏寶牌"}</h3>
            {["man","pin","sou"].map(suit=>(
              <div key={suit} className="dora-row">
                <span className="dora-label">{{man:"萬",pin:"餅",sou:"索"}[suit]}</span>
                <div className="dora-tiles">
                  {Array.from({length:9},(_,i)=>(
                    <button key={i} className="tile tile-sm" onClick={()=>addDora(suit,String(i+1))}>
                      <span className="tile-char">{suit==="man"?MAN_CHARS[i]:i+1}</span>
                      <span className="tile-sub">{{man:"萬",pin:"餅",sou:"索"}[suit]}</span>
                    </button>
                  ))}
                </div>
              </div>
            ))}
            <div className="dora-row">
              <span className="dora-label">字</span>
              <div className="dora-tiles">
                {[...WIND_TILES,...DRAGON_TILES].map(v=>(
                  <button key={v} className="tile tile-sm" onClick={()=>addDora("honor",v)}>
                    <span className="tile-char">{v}</span>
                  </button>
                ))}
              </div>
            </div>
            <button className="btn-secondary" style={{marginTop:12}} onClick={()=>setDoraSelecting(null)}>取消</button>
          </div>
        </div>
      )}

      {/* Hand display */}
      <div className="hand-area">
        <div className="hand-header">
          <span className="hand-label">手牌 {hand.length}/14</span>
          <button className="ghost-btn" onClick={clearHand}>清空</button>
        </div>
        <div className="hand-tiles">
          {hand.length===0
            ? <span className="hand-empty">點擊下方牌面輸入手牌</span>
            : hand.map((t,i)=>(
                <Tile key={i} type={t.type} value={t.value} aka={t.aka} size="lg" onClick={()=>removeTile(i)}/>
              ))}
        </div>
      </div>

      {/* Tabs */}
      <div className="tabs">
        {[{k:"hand",l:"手牌輸入"},{k:"context",l:"場況設定"},{k:"result",l:"計算結果"}].map(t=>(
          <button key={t.k} className={`tab${tab===t.k?" tab-on":""}`} onClick={()=>setTab(t.k)}>{t.l}</button>
        ))}
      </div>

      <div className="tab-body">
        {/* ── Hand input tab ── */}
        {tab==="hand" && (
          <div className="selector">
            {["man","pin","sou"].map(suit=>(
              <div key={suit} className="suit-block">
                <div className="suit-label">{{man:"萬子",pin:"餅子",sou:"索子"}[suit]}</div>
                <div className="suit-tiles">
                  {Array.from({length:9},(_,i)=>{
                    const v=String(i+1), k=`${suit}_${v}`, cnt=tileCount[k]||0;
                    return <Tile key={v} type={suit} value={v} size="md" count={cnt} dimmed={cnt>=4} onClick={()=>addTile(suit,v)}/>;
                  })}
                  <Tile type={suit} value="5" aka size="md" onClick={()=>addTile(suit,"5",true)}/>
                </div>
              </div>
            ))}
            <div className="suit-block">
              <div className="suit-label">字牌</div>
              <div className="suit-tiles">
                {[...WIND_TILES,...DRAGON_TILES].map(v=>{
                  const k=`honor_${v}`, cnt=tileCount[k]||0;
                  return <Tile key={v} type="honor" value={v} size="md" count={cnt} dimmed={cnt>=4} onClick={()=>addTile("honor",v)}/>;
                })}
              </div>
            </div>
          </div>
        )}

        {/* ── Context tab ── */}
        {tab==="context" && (
          <div className="context-form">
            <Row label="自風">
              <div className="btn-group">
                {winds.map(w=>(
                  <button key={w} className={`wind-btn${ctx.jikaze===w?" active":""}`}
                    onClick={()=>setCtx(c=>({...c,jikaze:w}))}>{w}</button>
                ))}
              </div>
            </Row>
            <Row label="場風">
              <div className="btn-group">
                {winds.map(w=>(
                  <button key={w} className={`wind-btn${ctx.bakaze===w?" active":""}`}
                    onClick={()=>setCtx(c=>({...c,bakaze:w}))}>{w}</button>
                ))}
              </div>
            </Row>
            <Row label="和牌方式">
              <div className="btn-group">
                <button className={`wind-btn${!ctx.tsumo?" active":""}`} onClick={()=>setCtx(c=>({...c,tsumo:false}))}>榮和</button>
                <button className={`wind-btn${ctx.tsumo?" active":""}`} onClick={()=>setCtx(c=>({...c,tsumo:true}))}>自摸</button>
              </div>
            </Row>
            <Row label="立直">
              <div className="btn-group">
                {[{k:"none",l:"無立直"},{k:"riichi",l:"立直"},{k:"double",l:"ダブル立直"}].map(r=>(
                  <button key={r.k} className={`wind-btn${ctx.riichi===r.k?" active":""}`}
                    onClick={()=>setCtx(c=>({...c,riichi:r.k}))}>{r.l}</button>
                ))}
              </div>
            </Row>
            <Row label="本場數">
              <div className="num-input">
                <button className="num-btn" onClick={()=>setCtx(c=>({...c,honba:Math.max(0,c.honba-1)}))}>－</button>
                <span className="num-val">{ctx.honba}</span>
                <button className="num-btn" onClick={()=>setCtx(c=>({...c,honba:c.honba+1}))}>＋</button>
              </div>
            </Row>
            <Row label="特殊役滿">
              <div className="btn-group">
                <button
                  className={`wind-btn${ctx.tenhou?" active":""}`}
                  onClick={()=>setCtx(c=>({...c,tenhou:!c.tenhou,chiihou:false}))}
                >天和</button>
                <button
                  className={`wind-btn${ctx.chiihou?" active":""}`}
                  onClick={()=>setCtx(c=>({...c,chiihou:!c.chiihou,tenhou:false}))}
                >地和</button>
              </div>
            </Row>
            <Row label="寶牌指示牌">
              <div className="dora-list">
                {ctx.dora.map((d,i)=>{
                  const [type,val]=d.split("_"); const {char,sub}=getTileDisplay(type,val);
                  return <button key={i} className="tile tile-sm" onClick={()=>setCtx(c=>({...c,dora:c.dora.filter((_,j)=>j!==i)}))}>
                    <span className="tile-char">{char}</span>{sub&&<span className="tile-sub">{sub}</span>}
                  </button>;
                })}
                <button className="add-dora-btn" onClick={()=>setDoraSelecting("dora")}>＋</button>
              </div>
            </Row>
            <Row label="裏寶牌指示牌">
              <div className="dora-list">
                {ctx.uradora.map((d,i)=>{
                  const [type,val]=d.split("_"); const {char,sub}=getTileDisplay(type,val);
                  return <button key={i} className="tile tile-sm" onClick={()=>setCtx(c=>({...c,uradora:c.uradora.filter((_,j)=>j!==i)}))}>
                    <span className="tile-char">{char}</span>{sub&&<span className="tile-sub">{sub}</span>}
                  </button>;
                })}
                <button className="add-dora-btn" onClick={()=>setDoraSelecting("uradora")}>＋</button>
              </div>
            </Row>
          </div>
        )}

        {/* ── Result tab ── */}
        {tab==="result" && (
          <div className="result-panel">
            {loading && (
              <div className="loading-box">
                <div className="spinner"/>
                <p>AI 分析中…</p>
              </div>
            )}
            {!loading && !result && (
              <div className="result-empty">輸入手牌後按「計算」按鈕</div>
            )}
            {!loading && result && !result.valid && (
              <div className="result-invalid">
                <div style={{fontSize:32}}>❌</div>
                <p style={{marginTop:10}}>{result.message}</p>
              </div>
            )}
            {!loading && result && result.valid && (
              <div>
                {result.yakuman && (
                  <div className="yakuman-banner">✨ 役滿！✨</div>
                )}
                <div className="score-card">
                  <div className="score-row">
                    <span className="score-num">{result.score?.total?.toLocaleString()}</span>
                    <span className="score-unit">點</span>
                  </div>
                  {result.score?.label && <div className="score-label">{result.score.label}</div>}
                  {result.score?.perPlayer && (
                    <div className="score-sub">全員 {result.score.perPlayer.toLocaleString()} 點</div>
                  )}
                  {result.score?.dealer && !result.score?.perPlayer && (
                    <div className="score-sub">
                      親 {result.score.dealer.toLocaleString()} ／ 子 {result.score.nonDealer.toLocaleString()} 點
                    </div>
                  )}
                  {result.score?.honbaBonus > 0 && (
                    <div className="score-sub honba-note">
                      ＋本場加算 {result.score.honbaBonus.toLocaleString()} 點
                    </div>
                  )}
                </div>

                {!result.yakuman && (
                  <div className="han-fu-row">
                    <div className="hf-cell">
                      <span className="hf-lbl">翻數</span>
                      <span className="hf-val">{result.han} 翻</span>
                    </div>
                    <div className="hf-div"/>
                    <div className="hf-cell">
                      <span className="hf-lbl">符數</span>
                      <span className="hf-val">{result.fu} 符</span>
                    </div>
                  </div>
                )}

                <div className="yaku-section">
                  <div className="section-head">役種</div>
                  {result.yaku?.map((y,i)=>(
                    <div key={i} className={`yaku-row${y.yakuman?" yaku-row-yakuman":""}`}>
                      <span className="yaku-name">{y.name}</span>
                      <span className="yaku-han">{y.yakuman?"役満":`${y.han}翻`}</span>
                    </div>
                  ))}
                  {result.dora?.dora > 0 && (
                    <div className="yaku-row yaku-row-dora">
                      <span className="yaku-name">
                        ドラ {result.dora.aka>0?`（赤${result.dora.aka}）`:""}
                      </span>
                      <span className="yaku-han">{result.dora.dora}翻</span>
                    </div>
                  )}
                  {result.dora?.ura > 0 && ctx.riichi!=="none" && (
                    <div className="yaku-row yaku-row-dora">
                      <span className="yaku-name">裏ドラ</span>
                      <span className="yaku-han">{result.dora.ura}翻</span>
                    </div>
                  )}
                </div>

                {result.aiComment && (
                  <div className="ai-box">
                    <div className="section-head">🤖 AI 解說</div>
                    <div className="ai-text">{result.aiComment}</div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Bottom bar */}
      <div className="bottom-bar">
        <button className="calc-btn" onClick={handleAnalyze} disabled={loading||hand.length<13}>
          {loading?"計算中…":"🀄 計算役種・得點"}
        </button>
      </div>
    </div>
  );
}

function Row({ label, children }) {
  return (
    <div className="form-row">
      <label className="form-label">{label}</label>
      {children}
    </div>
  );
}

// ========== CSS ==========
const CSS = `
@import url('https://fonts.googleapis.com/css2?family=Noto+Serif+JP:wght@400;600;700;900&family=Zen+Antique+Soft&display=swap');
*{box-sizing:border-box;margin:0;padding:0;}
.app{min-height:100vh;font-family:'Noto Serif JP',serif;display:flex;flex-direction:column;transition:background .3s,color .3s;}
.dark{--bg:#0f0e0b;--bg2:#1a1815;--bg3:#252320;--border:#3a3830;--text:#e8e0cc;--text2:#8a7f6a;--accent:#c84b2a;--accent2:#e8a030;--tile-bg:#221f1a;--tile-bd:#4a4538;--red:#c84b2a;background:var(--bg);color:var(--text);}
.light{--bg:#f5f0e6;--bg2:#ece5d5;--bg3:#ddd5c0;--border:#c8bc9e;--text:#2a2010;--text2:#7a6845;--accent:#c84b2a;--accent2:#c88020;--tile-bg:#fffaf2;--tile-bd:#c8bc9e;--red:#c84b2a;background:var(--bg);color:var(--text);}

/* Header */
.header{display:flex;align-items:center;justify-content:space-between;padding:10px 14px;background:var(--bg2);border-bottom:2px solid var(--accent);position:sticky;top:0;z-index:50;}
.header-left{display:flex;align-items:center;gap:10px;}
.header-logo{font-size:26px;}
.header-title{font-family:'Zen Antique Soft',serif;font-size:19px;font-weight:900;color:var(--accent);letter-spacing:2px;}
.header-sub{font-size:10px;color:var(--text2);letter-spacing:1px;}
.header-right{display:flex;gap:8px;}
.icon-btn{background:var(--bg3);border:1px solid var(--border);border-radius:8px;padding:6px 10px;font-size:17px;cursor:pointer;transition:all .15s;}
.icon-btn:hover{background:var(--accent);}

/* Hand area */
.hand-area{background:var(--bg2);border-bottom:1px solid var(--border);padding:8px 12px;min-height:86px;}
.hand-header{display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;}
.hand-label{font-size:10px;color:var(--text2);letter-spacing:1px;text-transform:uppercase;}
.ghost-btn{background:transparent;border:1px solid var(--border);border-radius:6px;color:var(--text2);font-size:11px;padding:3px 8px;cursor:pointer;font-family:'Noto Serif JP',serif;}
.ghost-btn:hover{color:var(--accent);border-color:var(--accent);}
.hand-tiles{display:flex;flex-wrap:wrap;gap:3px;min-height:52px;align-items:center;}
.hand-empty{color:var(--text2);font-size:12px;font-style:italic;}

/* Tabs */
.tabs{display:flex;background:var(--bg2);border-bottom:1px solid var(--border);}
.tab{flex:1;padding:9px 4px;font-family:'Noto Serif JP',serif;font-size:11px;background:transparent;border:none;cursor:pointer;color:var(--text2);border-bottom:2px solid transparent;transition:all .15s;letter-spacing:.5px;}
.tab-on{color:var(--accent);border-bottom-color:var(--accent);font-weight:700;}
.tab-body{flex:1;overflow-y:auto;padding-bottom:76px;}

/* Tiles */
.tile{position:relative;display:flex;flex-direction:column;align-items:center;justify-content:center;background:var(--tile-bg);border:1.5px solid var(--tile-bd);border-radius:6px;cursor:pointer;transition:transform .12s,border-color .12s,box-shadow .12s;user-select:none;font-family:'Noto Serif JP',serif;color:var(--text);box-shadow:0 2px 3px rgba(0,0,0,.25),inset 0 1px 0 rgba(255,255,255,.04);}
.tile:hover{transform:translateY(-2px);border-color:var(--accent2);box-shadow:0 4px 8px rgba(0,0,0,.3);}
.tile:active{transform:translateY(0);}
.tile-sm{width:32px;height:42px;font-size:13px;}
.tile-md{width:38px;height:50px;font-size:14px;}
.tile-lg{width:44px;height:58px;font-size:16px;}
.tile-char{font-weight:700;line-height:1;}
.tile-sub{font-size:8px;color:var(--text2);line-height:1;}
.tile-red .tile-char{color:var(--red);}
.tile-red{border-color:var(--red)!important;}
.tile-red .tile-sub{color:var(--red);}
.tile-aka-badge{position:absolute;top:1px;right:2px;font-size:7px;color:var(--red);font-weight:900;line-height:1;}
.tile-cnt{position:absolute;bottom:1px;right:2px;font-size:8px;background:var(--accent);color:#fff;border-radius:3px;padding:0 2px;font-weight:700;min-width:11px;text-align:center;line-height:1.4;}
.tile-dimmed{opacity:.4;}

/* Selector */
.selector{padding:10px 12px;}
.suit-block{margin-bottom:14px;}
.suit-label{font-size:10px;color:var(--text2);letter-spacing:2px;margin-bottom:5px;padding-left:2px;}
.suit-tiles{display:flex;flex-wrap:wrap;gap:4px;}

/* Context form */
.context-form{padding:14px;display:flex;flex-direction:column;gap:18px;}
.form-row{display:flex;flex-direction:column;gap:7px;}
.form-label{font-size:11px;color:var(--text2);letter-spacing:1px;}
.btn-group{display:flex;gap:5px;flex-wrap:wrap;}
.wind-btn{padding:7px 12px;background:var(--bg3);border:1.5px solid var(--border);border-radius:8px;color:var(--text);font-family:'Noto Serif JP',serif;font-size:13px;cursor:pointer;transition:all .12s;}
.wind-btn.active{background:var(--accent);border-color:var(--accent);color:#fff;}
.wind-btn:hover:not(.active){border-color:var(--accent2);color:var(--accent2);}
.num-input{display:flex;align-items:center;gap:12px;}
.num-btn{width:34px;height:34px;background:var(--bg3);border:1.5px solid var(--border);border-radius:7px;color:var(--text);font-size:18px;cursor:pointer;display:flex;align-items:center;justify-content:center;transition:all .12s;}
.num-btn:hover{background:var(--accent);border-color:var(--accent);color:#fff;}
.num-val{font-size:20px;font-weight:700;min-width:28px;text-align:center;}
.dora-list{display:flex;flex-wrap:wrap;gap:4px;align-items:center;}
.add-dora-btn{width:32px;height:42px;background:var(--bg3);border:1.5px dashed var(--border);border-radius:6px;color:var(--text2);font-size:18px;cursor:pointer;transition:all .12s;display:flex;align-items:center;justify-content:center;}
.add-dora-btn:hover{border-color:var(--accent);color:var(--accent);}

/* Result */
.result-panel{padding:14px;}
.loading-box{display:flex;flex-direction:column;align-items:center;padding:40px;gap:14px;}
.spinner{width:38px;height:38px;border:3px solid var(--border);border-top-color:var(--accent);border-radius:50%;animation:spin .7s linear infinite;}
@keyframes spin{to{transform:rotate(360deg);}}
.result-empty{text-align:center;padding:40px;color:var(--text2);font-size:13px;}
.result-invalid{text-align:center;padding:28px;background:var(--bg2);border-radius:12px;border:1px solid var(--border);}
.yakuman-banner{text-align:center;padding:11px;background:linear-gradient(135deg,#c84b2a,#e8a030);border-radius:12px;color:#fff;font-size:19px;font-weight:900;letter-spacing:4px;margin-bottom:14px;animation:pulse 1.4s ease-in-out infinite;}
@keyframes pulse{0%,100%{opacity:1;}50%{opacity:.75;}}
.score-card{text-align:center;padding:20px 14px;background:var(--bg2);border-radius:14px;border:1px solid var(--border);margin-bottom:12px;}
.score-row{display:flex;align-items:baseline;justify-content:center;gap:5px;}
.score-num{font-size:46px;font-weight:900;color:var(--accent2);line-height:1;font-family:'Zen Antique Soft',serif;}
.score-unit{font-size:17px;color:var(--text2);}
.score-label{font-size:15px;color:var(--accent);font-weight:700;margin-top:3px;letter-spacing:2px;}
.score-sub{font-size:12px;color:var(--text2);margin-top:4px;}
.honba-note{color:var(--accent2);font-size:11px;}
.han-fu-row{display:flex;align-items:center;background:var(--bg2);border-radius:11px;border:1px solid var(--border);padding:12px;margin-bottom:12px;}
.hf-cell{flex:1;text-align:center;}
.hf-div{width:1px;height:36px;background:var(--border);}
.hf-lbl{display:block;font-size:10px;color:var(--text2);letter-spacing:1px;margin-bottom:3px;}
.hf-val{font-size:22px;font-weight:700;}
.section-head{font-size:10px;color:var(--text2);letter-spacing:2px;padding-bottom:6px;border-bottom:1px solid var(--border);margin-bottom:8px;}
.yaku-section{margin-bottom:12px;}
.yaku-row{display:flex;justify-content:space-between;align-items:center;padding:9px 11px;background:var(--bg2);border-radius:8px;margin-bottom:5px;border:1px solid var(--border);}
.yaku-row-yakuman{background:linear-gradient(135deg,rgba(200,75,42,.12),rgba(232,160,48,.08));border-color:var(--accent);}
.yaku-row-dora{border-color:var(--accent2);}
.yaku-name{font-size:13px;font-weight:600;}
.yaku-han{font-size:12px;font-weight:700;color:var(--accent2);background:var(--bg3);padding:2px 7px;border-radius:5px;}
.ai-box{background:var(--bg2);border-radius:11px;border:1px solid var(--border);padding:12px;}
.ai-text{font-size:12px;line-height:1.85;color:var(--text);white-space:pre-wrap;margin-top:8px;}

/* Bottom */
.bottom-bar{position:fixed;bottom:0;left:0;right:0;padding:10px 14px;background:var(--bg2);border-top:1px solid var(--border);z-index:40;}
.calc-btn{width:100%;padding:13px;background:var(--accent);color:#fff;border:none;border-radius:10px;font-family:'Noto Serif JP',serif;font-size:15px;font-weight:700;cursor:pointer;letter-spacing:1px;transition:all .15s;}
.calc-btn:hover:not(:disabled){background:#d85535;transform:translateY(-1px);}
.calc-btn:disabled{opacity:.45;cursor:not-allowed;}

/* Buttons */
.btn-primary{background:var(--accent);color:#fff;border:none;border-radius:9px;padding:10px 18px;font-family:'Noto Serif JP',serif;font-size:14px;font-weight:700;cursor:pointer;}
.btn-secondary{background:var(--bg3);color:var(--text);border:1.5px solid var(--border);border-radius:9px;padding:10px 18px;font-family:'Noto Serif JP',serif;font-size:13px;cursor:pointer;}

/* Modal */
.modal-bg{position:fixed;inset:0;background:rgba(0,0,0,.78);z-index:100;display:flex;align-items:center;justify-content:center;padding:14px;}
.modal-box{background:var(--bg2);border-radius:14px;border:1px solid var(--border);padding:18px;width:100%;max-width:460px;max-height:90vh;overflow-y:auto;}
.modal-title{font-size:15px;margin-bottom:14px;letter-spacing:1px;}
.cam-video{width:100%;border-radius:8px;margin-bottom:12px;}
.modal-actions{display:flex;gap:8px;}
.dora-row{display:flex;flex-direction:column;gap:5px;margin-bottom:10px;}
.dora-label{font-size:10px;color:var(--text2);}
.dora-tiles{display:flex;flex-wrap:wrap;gap:3px;}
.error-bar{background:rgba(200,75,42,.18);border:1px solid var(--accent);padding:8px 14px;font-size:12px;color:var(--accent2);}
`;
