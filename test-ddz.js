/* 斗地主核心逻辑测试：单元用例 + 完整对局模拟 */
const DDZ = require('./ddz-core.js');

let passed = 0, failed = 0;
function eq(actual, expected, msg) {
  if (JSON.stringify(actual) === JSON.stringify(expected)) { passed++; }
  else { failed++; console.log(`✗ ${msg}: 期望 ${JSON.stringify(expected)}，实际 ${JSON.stringify(actual)}`); }
}
function ok(cond, msg) {
  if (cond) passed++;
  else { failed++; console.log(`✗ ${msg}`); }
}

// 辅助：从点数数组构造牌（同一副牌，同点数按顺序取用，牌不够则返回 undefined）
function C(rs) {
  const deck = DDZ.makeDeck();
  const byRank = new Map();
  for (const c of deck) {
    if (!byRank.has(c.r)) byRank.set(c.r, []);
    byRank.get(c.r).push(c);
  }
  return rs.map(r => {
    const list = byRank.get(r) || [];
    return list.length ? list.shift() : undefined;
  });
}
function T(rs) { return DDZ.parseHand(C(rs)); }
function typeOf(rs) { const t = T(rs); return t ? t.type : null; }

/* ---------- 牌型识别 ---------- */
eq(typeOf([16, 17]), 'rocket', '王炸');
eq(typeOf([15, 16]), null, '2和小王不是对子');
eq(typeOf([7, 7, 7, 7]), 'bomb', '炸弹');
eq(typeOf([9]), 'single', '单张');
eq(typeOf([13, 13]), 'pair', '对子');
eq(typeOf([10, 10, 10]), 'trio', '三张');
eq(typeOf([10, 10, 10, 3]), 'trio1', '三带一');
eq(typeOf([10, 10, 10, 3, 3]), 'trio2', '三带二');
eq(typeOf([3, 4, 5, 6, 7]), 'straight', '顺子');
eq(typeOf([10, 11, 12, 13, 14]), 'straight', 'JQKA顺');
eq(typeOf([12, 13, 14, 15]), null, 'QKA2不是顺子(2不能进顺)');
eq(typeOf([3, 4, 5, 6]), null, '四张不是顺子');
eq(typeOf([3, 3, 4, 4, 5, 5]), 'pairSeq', '连对');
eq(typeOf([8, 8, 9, 9, 10, 10, 11, 11, 12, 12]), 'pairSeq', '五连对');
eq(typeOf([7, 7, 8, 8, 9]), null, '乱牌不是连对');
eq(typeOf([5, 5, 5, 6, 6, 6]), 'plane', '纯飞机');
eq(typeOf([5, 5, 5, 6, 6, 6, 7, 8]), 'plane1', '飞机带两单');
eq(typeOf([5, 5, 5, 6, 6, 6, 7, 7, 8, 8]), 'plane2', '飞机带两对');
eq(typeOf([9, 9, 9, 9, 3, 5]), 'four1', '四带二单');
eq(typeOf([9, 9, 9, 9, 3, 3]), 'four1', '四带一对算二单');
eq(typeOf([9, 9, 9, 9, 3, 3, 5, 5]), 'four2', '四带两对');
eq(typeOf([9, 9, 9, 9, 3, 3, 4]), null, '四带一单一张不合法');
eq(typeOf([3, 3, 3, 4, 4, 4, 5, 6]), 'plane1', '飞机带两单(5,6)');
eq(typeOf([3, 3, 3, 4, 4, 4, 5, 6, 7, 8]), null, '飞机只能带同组数张翅膀');
eq(typeOf([15, 15, 15, 16, 17]), null, '三带二不能带双王');
eq(typeOf([14, 15]), null, 'A2不是对子');

/* ---------- 比牌 ---------- */
const b = DDZ.beats;
ok(b(T([5]), T([4])), '单5压单4');
ok(!b(T([3]), T([4])), '单3不压单4');
ok(b(T([14]), T([5])), 'A压5');
ok(b(T([15]), T([14])), '2压A');
ok(b(T([16]), T([15])), '小王压2');
ok(b(T([17]), T([16])), '大王压小王');
ok(b(T([5, 5]), T([4, 4])), '对5压对4');
ok(!b(T([5, 5]), T([4])), '对不压单');
ok(!b(T([3, 4, 5, 6, 7]), T([4, 5, 6, 7, 8])), '顺子点数小不压');
ok(b(T([4, 5, 6, 7, 8]), T([3, 4, 5, 6, 7])), '顺子点数大压');
ok(!b(T([10, 11, 12, 13, 14]), T([4, 5, 6, 7, 8, 9])), '长度不同的顺子不比');
ok(b(T([7, 7, 7, 7]), T([14])), '炸弹压单张');
ok(b(T([7, 7, 7, 7]), T([14, 14, 14, 3])), '炸弹压三带一');
ok(b(T([9, 9, 9, 9]), T([7, 7, 7, 7])), '大炸压小炸');
ok(b(T([16, 17]), T([9, 9, 9, 9])), '王炸压炸弹');
ok(!b(T([9, 9, 9, 9]), T([16, 17])), '炸弹不压王炸');
ok(b(T([5, 5, 5, 6, 6, 6]), T([4, 4, 4, 5, 5, 5])), '飞机比点数');

/* ---------- 完整对局模拟 ---------- */
function simulateGame(difficulty) {
  const deck = DDZ.shuffle(DDZ.makeDeck());
  const hands = [deck.slice(0, 17), deck.slice(17, 34), deck.slice(34, 51)];
  const bottom = deck.slice(51);

  // 叫分
  let maxBid = 0, landlord = -1;
  for (let i = 0; i < 3; i++) {
    let s = DDZ.bidScore(hands[i]);
    if (difficulty === 'easy') s += Math.random() * 6 - 3;
    else if (difficulty === 'hard') s += 0.5;
    const bid = DDZ.bidFromScore(s);
    if (bid > maxBid) { maxBid = bid; landlord = i; }
  }
  if (maxBid === 0) return { redeal: true }; // 重新发牌
  hands[landlord].push(...bottom);

  // 出牌循环
  const last = { idx: -1, combo: null, cards: [] };
  const playedCards = [];
  let passes = 0, turn = landlord, steps = 0;
  const lens = () => hands.map(h => h.length);

  while (hands.every(h => h.length > 0)) {
    if (++steps > 400) throw new Error('疑似死循环');
    let play = null;
    if (last.combo && passes >= 2) { last.combo = null; last.idx = -1; last.cards = []; passes = 0; }

    play = DDZ.aiDecide({
      me: turn, landlord, lastIdx: last.idx,
      handLens: lens(), last: last.combo ? last : null, hand: hands[turn],
      difficulty, playedCards,
    });

    if (play) {
      // 校验合法性
      const combo = DDZ.parseHand(play.cards);
      if (!combo) throw new Error(`无效牌型: ${JSON.stringify(play.cards.map(c => c.r))}`);
      if (last.combo && !DDZ.beats(combo, last.combo))
        throw new Error(`管不上却出: ${combo.type} vs ${last.combo.type}`);
      if (!last.combo && combo === null) throw new Error('自由出牌无效');
      // 从手牌移除
      for (const pc of play.cards) {
        const k = hands[turn].findIndex(c => c.id === pc.id);
        if (k < 0) throw new Error('打出了手里没有的牌');
        hands[turn].splice(k, 1);
      }
      playedCards.push(...play.cards);
      last.idx = turn; last.combo = combo; last.cards = play.cards; passes = 0;
    } else {
      if (!last.combo) throw new Error('自由出牌不能不出');
      passes++;
    }
    if (hands[turn].length === 0) return { redeal: false, winner: turn, steps };
    turn = (turn + 1) % 3;
  }
  throw new Error('不可达');
}

/* ---------- 各难度跑 300 局 ---------- */
let failedSim = 0;
const t0 = Date.now();
for (const diff of ['easy', 'normal', 'hard']) {
  let redeals = 0, wins = [0, 0, 0], maxSteps = 0, errors = 0;
  for (let g = 0; g < 300; g++) {
    try {
      const r = simulateGame(diff);
      if (r.redeal) { redeals++; g--; continue; }
      wins[r.winner]++;
      if (r.steps > maxSteps) maxSteps = r.steps;
    } catch (e) {
      errors++; failedSim++;
      console.log(`✗ [${diff}] 第${g}局出错: ${e.message}`);
      if (errors > 3) break;
    }
  }
  console.log(`[${diff}] 完成 ${300 - errors} 局 / 胜场 P0:${wins[0]} P1:${wins[1]} P2:${wins[2]} / 最长 ${maxSteps} 步`);
}
const secs = ((Date.now() - t0) / 1000).toFixed(1);

console.log('---------------- 模拟结果 ----------------');
console.log(`用时 ${secs}s / 模拟错误 ${failedSim} 次`);
console.log(`单元用例: ${passed} 通过, ${failed} 失败`);
if (failed === 0 && failedSim === 0) console.log('✅ 全部测试通过');
else { console.log('❌ 存在失败项'); process.exit(1); }
