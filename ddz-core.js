/* ============================================================
 * 斗地主核心逻辑（纯函数，无 UI 依赖）
 * 牌的表示：{r: 点数, s: 花色, id}
 * 点数：3~10, J=11, Q=12, K=13, A=14, 2=15, 小王=16, 大王=17
 * ============================================================ */

const SUITS = ['♠', '♥', '♣', '♦'];

function rankName(r) {
  if (r <= 10) return String(r);
  if (r === 11) return 'J';
  if (r === 12) return 'Q';
  if (r === 13) return 'K';
  if (r === 14) return 'A';
  if (r === 15) return '2';
  return r === 16 ? '小王' : '大王';
}

function makeDeck() {
  const d = [];
  let id = 0;
  for (let r = 3; r <= 15; r++) {
    for (const s of SUITS) d.push({ r, s, id: id++ });
  }
  d.push({ r: 16, s: 'JOKER', id: id++ });
  d.push({ r: 17, s: 'JOKER', id: id++ });
  return d;
}

function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** 从大到小排序（大牌在左） */
function sortByR(cards) {
  return cards.slice().sort((a, b) => b.r - a.r || a.id - b.id);
}

function counts(cards) {
  const m = new Map();
  for (const c of cards) m.set(c.r, (m.get(c.r) || 0) + 1);
  return m;
}

function isConsecutive(arr) {
  for (let i = 1; i < arr.length; i++) {
    if (arr[i] !== arr[i - 1] + 1) return false;
  }
  return true;
}

/**
 * 识别一手牌的类型
 * 返回 {type, rank, len} 或 null
 * type: rocket 王炸 / bomb 炸弹 / single / pair / trio / trio1 三带一 / trio2 三带二 /
 *       straight 顺子(len=张数) / pairSeq 连对(len=对数) /
 *       plane 纯飞机 / plane1 飞机带单 / plane2 飞机带对(len=三张组数) /
 *       four1 四带二单 / four2 四带两对
 */
function parseHand(cards) {
  const n = cards.length;
  if (!n) return null;
  const m = counts(cards);
  const ranks = [...m.keys()].sort((a, b) => a - b);
  const byCount = k => ranks.filter(r => m.get(r) === k);

  if (n === 2 && m.get(16) === 1 && m.get(17) === 1) return { type: 'rocket', rank: 99, len: 1 };
  if (n === 4 && byCount(4).length === 1) return { type: 'bomb', rank: byCount(4)[0], len: 1 };
  if (n === 1) return { type: 'single', rank: ranks[0], len: 1 };
  if (n === 2 && byCount(2).length === 1) return { type: 'pair', rank: ranks[0], len: 1 };
  if (n === 3 && byCount(3).length === 1) return { type: 'trio', rank: ranks[0], len: 1 };
  if (n === 4 && byCount(3).length === 1) return { type: 'trio1', rank: byCount(3)[0], len: 1 };
  if (n === 5 && byCount(3).length === 1 && byCount(2).length === 1) return { type: 'trio2', rank: byCount(3)[0], len: 1 };

  if (n >= 5 && byCount(1).length === n && isConsecutive(ranks) && ranks[n - 1] <= 14)
    return { type: 'straight', rank: ranks[0], len: n };

  if (n >= 6 && n % 2 === 0 && byCount(2).length === n / 2 && isConsecutive(ranks) && ranks[ranks.length - 1] <= 14)
    return { type: 'pairSeq', rank: ranks[0], len: n / 2 };

  // 飞机：找连续三张组（优先最长窗口）
  const trioCands = ranks.filter(r => m.get(r) >= 3 && r <= 14);
  for (let start = 0; start < trioCands.length; start++) {
    for (let end = trioCands.length - 1; end > start; end--) {
      const win = trioCands.slice(start, end + 1);
      if (win.length < 2 || !isConsecutive(win)) continue;
      const t = win.length;
      const cs = n - 3 * t;
      if (cs === 0) return { type: 'plane', rank: win[0], len: t };
      // 带单：剩余恰好 t 张；带对：剩余 2t 张且全是成对的
      if (cs === t) return { type: 'plane1', rank: win[0], len: t };
      if (cs === 2 * t) {
        const rest = new Map();
        for (const c of cards) {
          if (win.includes(c.r)) continue;
          rest.set(c.r, (rest.get(c.r) || 0) + 1);
        }
        if ([...rest.values()].every(v => v === 2))
          return { type: 'plane2', rank: win[0], len: t };
      }
    }
  }

  if (n === 6 && byCount(4).length === 1) return { type: 'four1', rank: byCount(4)[0], len: 1 };
  if (n === 8 && byCount(4).length === 1) {
    const rest = ranks.filter(r => m.get(r) !== 4);
    if (rest.every(r => m.get(r) === 2)) return { type: 'four2', rank: byCount(4)[0], len: 1 };
  }
  return null;
}

/** a 能否压过 b（b 为 null 表示自由出牌） */
function beats(a, b) {
  if (!b) return true;
  if (a.type === 'rocket') return true;
  if (b.type === 'rocket') return false;
  if (a.type === 'bomb' && b.type !== 'bomb') return true;
  if (b.type === 'bomb' && a.type !== 'bomb') return false;
  return a.type === b.type && a.len === b.len && a.rank > b.rank;
}

function isBombType(t) { return t === 'bomb' || t === 'rocket'; }

/** 从手牌中挑出最小的 k 张散牌（或 k 个对子），排除 excludeRanks */
function pickKickers(cards, m, excludeRanks, k, needPairs) {
  const rs = [...m.keys()]
    .filter(r => !excludeRanks.includes(r))
    .sort((a, b) => (m.get(a) - m.get(b)) || (a - b)); // 先散后对，先小后大
  const out = [];
  const need = needPairs ? k * 2 : k;
  for (const r of rs) {
    const cnt = m.get(r);
    if (needPairs) {
      if (cnt >= 2) out.push(...cards.filter(c => c.r === r).slice(0, 2));
    } else {
      out.push(cards.filter(c => c.r === r)[0]);
    }
    if (out.length >= need) break;
  }
  return out.length === need ? out : null;
}

/**
 * 生成跟牌方案（压过 last 的所有候选，从小到大）
 * last = {idx, combo, cards} 或 null
 * 返回 [{cards, combo}]，非炸弹在前、点数升序
 */
function genFollow(cards, last) {
  const L = last.combo;
  const m = counts(cards);
  const ranks = [...m.keys()].sort((a, b) => a - b);
  const take = (r, k) => cards.filter(c => c.r === r).slice(0, k);
  const cands = [];

  switch (L.type) {
    case 'single':
      for (const r of ranks) if (r > L.rank && m.get(r) >= 1) cands.push(take(r, 1));
      break;
    case 'pair':
      for (const r of ranks) if (r > L.rank && m.get(r) >= 2) cands.push(take(r, 2));
      break;
    case 'trio':
      for (const r of ranks) if (r > L.rank && m.get(r) >= 3) cands.push(take(r, 3));
      break;
    case 'trio1':
      for (const r of ranks) if (r > L.rank && m.get(r) >= 3) {
        const k = pickKickers(cards, m, [r], 1, false);
        if (k) cands.push([...take(r, 3), ...k]);
      }
      break;
    case 'trio2':
      for (const r of ranks) if (r > L.rank && m.get(r) >= 3) {
        const k = pickKickers(cards, m, [r], 1, true);
        if (k) cands.push([...take(r, 3), ...k]);
      }
      break;
    case 'straight': {
      const l = L.len;
      for (let s = L.rank + 1; s + l - 1 <= 14; s++) {
        let ok = true;
        for (let r = s; r < s + l; r++) if (!m.get(r)) { ok = false; break; }
        if (ok) {
          const cs = [];
          for (let r = s; r < s + l; r++) cs.push(cards.find(c => c.r === r));
          cands.push(cs);
        }
      }
      break;
    }
    case 'pairSeq': {
      const l = L.len;
      for (let s = L.rank + 1; s + l - 1 <= 14; s++) {
        let ok = true;
        for (let r = s; r < s + l; r++) if ((m.get(r) || 0) < 2) { ok = false; break; }
        if (ok) {
          const cs = [];
          for (let r = s; r < s + l; r++) cs.push(...take(r, 2));
          cands.push(cs);
        }
      }
      break;
    }
    case 'plane': case 'plane1': case 'plane2': {
      const t = L.len;
      for (let s = L.rank + 1; s + t - 1 <= 14; s++) {
        let ok = true;
        for (let r = s; r < s + t; r++) if ((m.get(r) || 0) < 3) { ok = false; break; }
        if (!ok) continue;
        const cs = [];
        for (let r = s; r < s + t; r++) cs.push(...take(r, 3));
        const prs = [];
        for (let r = s; r < s + t; r++) prs.push(r);
        if (L.type === 'plane') cands.push(cs);
        else {
          const k = L.type === 'plane1' ? pickKickers(cards, m, prs, t, false)
                                        : pickKickers(cards, m, prs, t, true);
          if (k) cands.push([...cs, ...k]);
        }
      }
      break;
    }
    case 'four1': case 'four2':
      for (const r of ranks) if (r > L.rank && m.get(r) === 4) {
        const k = L.type === 'four1' ? pickKickers(cards, m, [r], 2, false)
                                      : pickKickers(cards, m, [r], 2, true);
        if (k) cands.push([...take(r, 4), ...k]);
      }
      break;
  }

  const res = [];
  for (const cs of cands) {
    const combo = parseHand(cs);
    if (combo && beats(combo, L)) res.push({ cards: cs, combo });
  }

  // 追加炸弹 / 王炸
  if (L.type !== 'rocket') {
    if (L.type === 'bomb') {
      for (const r of ranks) if (m.get(r) === 4 && r > L.rank)
        res.push({ cards: take(r, 4), combo: { type: 'bomb', rank: r, len: 1 } });
    } else {
      for (const r of ranks) if (m.get(r) === 4)
        res.push({ cards: take(r, 4), combo: { type: 'bomb', rank: r, len: 1 } });
    }
    if (m.get(16) && m.get(17))
      res.push({ cards: [...take(16, 1), ...take(17, 1)], combo: { type: 'rocket', rank: 99, len: 1 } });
  }

  res.sort((a, b) => (isBombType(a.combo.type) - isBombType(b.combo.type)) || (a.combo.rank - b.combo.rank));
  return res;
}

/**
 * 生成自由出牌方案（拆解手牌，能出完直接赢）
 * 返回 [{cards, combo}]，已按策略排序：长序列优先 → 三带 → 对 → 单
 */
function genLead(cards) {
  const whole = parseHand(cards);
  if (whole) return [{ cards, combo: whole }]; // 整手出完直接赢

  const m = counts(cards);
  const ranks = [...m.keys()].sort((a, b) => a - b);
  const take = (r, k) => cards.filter(c => c.r === r).slice(0, k);
  const cands = [];
  const bombCands = [];

  // 单 / 对 / 三（三带一）
  for (const r of ranks) {
    const c = m.get(r);
    if (c === 4) { bombCands.push(take(r, 4)); continue; }
    if (c === 1) cands.push(take(r, 1));
    if (c === 2) cands.push(take(r, 2));
    if (c === 3) {
      cands.push(take(r, 3));
      const k = pickKickers(cards, m, [r], 1, false);
      if (k) cands.push([...take(r, 3), ...k]);
    }
  }

  // 连续段工具：对满足 f(r) 的点数找出最长连续段（≤A）
  const runs = f => {
    const out = [];
    let cur = [];
    for (let r = 3; r <= 15; r++) {
      if ((m.get(r) || 0) >= f && r <= 14) cur.push(r);
      else { if (cur.length) out.push(cur); cur = []; }
    }
    if (cur.length) out.push(cur);
    return out;
  };

  // 顺子
  for (const run of runs(1)) if (run.length >= 5)
    cands.push(run.map(r => cards.find(c => c.r === r)));
  // 连对
  for (const run of runs(2)) if (run.length >= 3) {
    const cs = []; for (const r of run) cs.push(...take(r, 2)); cands.push(cs);
  }
  // 飞机（纯）
  for (const run of runs(3)) if (run.length >= 2) {
    const cs = []; for (const r of run) cs.push(...take(r, 3)); cands.push(cs);
  }

  const res = [];
  for (const cs of cands) {
    const combo = parseHand(cs);
    if (combo) res.push({ cards: cs, combo });
  }

  // 策略排序：先出序列类（顺/连对/飞机），再三带一，再对，再单；同级点数小者先
  const typeOrder = { straight: 0, pairSeq: 0, plane: 0, plane1: 0, plane2: 0, trio1: 1, trio: 1, pair: 2, single: 3 };
  res.sort((a, b) =>
    (typeOrder[a.combo.type] - typeOrder[b.combo.type]) ||
    (b.combo.len - a.combo.len) ||
    (a.combo.rank - b.combo.rank));

  // 全是炸弹/王炸时才出炸弹
  for (const b of bombCands) res.push({ cards: b, combo: { type: 'bomb', rank: b[0].r, len: 1 } });
  if (m.get(16) && m.get(17) && res.length === 0)
    res.push({ cards: [...take(16, 1), ...take(17, 1)], combo: { type: 'rocket', rank: 99, len: 1 } });

  return res;
}

/** 叫分评估：手牌强度分 */
function bidScore(cards) {
  const m = counts(cards);
  let s = 0;
  for (const [r, c] of m) {
    if (r === 15) s += 2.5 * c;          // 2
    else if (r === 16) s += 2.5;         // 小王
    else if (r === 17) s += 3.5;         // 大王
    else if (r === 14) s += 1 * c;       // A
    else if (r === 13) s += 0.5 * c;     // K
    if (c === 4) s += 5;                 // 炸弹
  }
  return s;
}

function bidFromScore(score) {
  if (score >= 12) return 3;
  if (score >= 8) return 2;
  if (score >= 4.5) return 1;
  return 0;
}

/**
 * AI 决策入口
 * ctx = { me, landlord, lastIdx, handLens:[..3], last }
 * 返回 {cards, combo} 或 null（不出）
 */
function aiDecide(ctx) {
  const { me, landlord, lastIdx, handLens, last, hand } = ctx;
  if (!last || !last.combo) {
    const opts = genLead(hand);
    return opts.length ? opts[0] : null;
  }
  const all = genFollow(hand, last);
  if (!all.length) return null;

  // 能一手出完直接赢
  const finish = all.find(o => o.cards.length === hand.length);
  if (finish) return finish;

  const iAmFarmer = me !== landlord;
  const lastIsTeammate = iAmFarmer && lastIdx !== landlord && lastIdx !== me;

  if (lastIsTeammate) return null; // 农民不压队友

  const normal = all.filter(o => !isBombType(o.combo.type));
  const bombs = all.filter(o => isBombType(o.combo.type));
  if (normal.length) return normal[0];

  // 只剩炸弹能压：敌方快出完、或自己牌很少时才舍得炸
  const enemyLens = iAmFarmer ? [handLens[landlord]]
                              : [0, 1, 2].filter(i => i !== landlord).map(i => handLens[i]);
  const enemyMin = Math.min(...enemyLens);
  if (bombs.length && (enemyMin <= 2 || hand.length <= 6)) return bombs[0];
  return null;
}

/** 统计"还没见过"的牌：全副牌 - 我的手牌 - 已打出的牌 */
function countUnseen(hand, playedCards) {
  const unseen = new Map();
  for (let r = 3; r <= 15; r++) unseen.set(r, 4);
  unseen.set(16, 1);
  unseen.set(17, 1);
  const takeOut = c => unseen.set(c.r, (unseen.get(c.r) || 0) - 1);
  for (const c of hand) takeOut(c);
  for (const c of playedCards || []) takeOut(c);
  return unseen;
}

/** 判断领出的一手牌对手是否压不住（基于 unseen 剩牌推算） */
function leadLocked(combo, unseen) {
  const cnt = r => unseen.get(r) || 0;
  const hasSeq = (f, len, above) => {
    for (let s = above + 1; s + len - 1 <= 14; s++) {
      let ok = true;
      for (let r = s; r < s + len; r++) if (cnt(r) < f) { ok = false; break; }
      if (ok) return true;
    }
    return false;
  };
  switch (combo.type) {
    case 'single':
      for (let r = combo.rank + 1; r <= 17; r++) if (cnt(r) > 0) return false;
      return true;
    case 'pair':
      for (let r = combo.rank + 1; r <= 15; r++) if (cnt(r) >= 2) return false;
      return true;
    case 'trio': case 'trio1': case 'trio2':
      for (let r = combo.rank + 1; r <= 15; r++) if (cnt(r) >= 3) return false;
      return true;
    case 'straight': return !hasSeq(1, combo.len, combo.rank);
    case 'pairSeq': return !hasSeq(2, combo.len, combo.rank);
    case 'plane': case 'plane1': case 'plane2': return !hasSeq(3, combo.len, combo.rank);
    case 'bomb': {
      for (let r = combo.rank + 1; r <= 15; r++) if (cnt(r) === 4) return false;
      if (cnt(16) && cnt(17)) return false;
      return true;
    }
    default: return false;
  }
}

/**
 * AI 决策入口
 * ctx = { me, landlord, lastIdx, handLens:[..3], last, hand,
 *         difficulty: 'easy'|'normal'|'hard', playedCards:[...] }
 * 返回 {cards, combo} 或 null（不出）
 */
function aiDecide(ctx) {
  const { me, landlord, lastIdx, handLens, last, hand } = ctx;
  const diff = ctx.difficulty || 'normal';

  if (!last || !last.combo) {
    const opts = genLead(hand);
    if (!opts.length) return null;
    if (diff === 'easy') {
      const nonBomb = opts.filter(o => !isBombType(o.combo.type));
      const pool = nonBomb.length ? nonBomb : opts;
      return pool[Math.floor(Math.random() * pool.length)]; // 随机乱出
    }
    if (diff === 'hard') {
      const unseen = countUnseen(hand, ctx.playedCards);
      const locked = opts.find(o => leadLocked(o.combo, unseen));
      if (locked) return locked; // 对手压不住的牌直接甩
      return opts[0];
    }
    return opts[0];
  }

  const all = genFollow(hand, last);
  if (!all.length) return null;

  // 能一手出完直接赢（任何难度都不会放跑赢牌）
  const finish = all.find(o => o.cards.length === hand.length);
  if (finish) return finish;

  if (diff === 'easy') {
    if (Math.random() < 0.12) return null; // 明明能管却失误放过
    const nonBomb = all.filter(o => !isBombType(o.combo.type));
    if (!nonBomb.length) {
      const bombs = all.filter(o => o.combo.type === 'bomb');
      return bombs.length && Math.random() < 0.4 ? bombs[0] : null; // 乱炸
    }
    if (nonBomb.length > 1 && Math.random() < 0.4)
      return nonBomb[1 + Math.floor(Math.random() * (nonBomb.length - 1))]; // 用大牌管小牌
    return nonBomb[0];
  }

  const iAmFarmer = me !== landlord;
  const lastIsTeammate = iAmFarmer && lastIdx !== landlord && lastIdx !== me;

  if (lastIsTeammate) return null; // 农民不压队友

  const normal = all.filter(o => !isBombType(o.combo.type));
  const bombs = all.filter(o => isBombType(o.combo.type));
  const enemyLens = iAmFarmer ? [handLens[landlord]]
                              : [0, 1, 2].filter(i => i !== landlord).map(i => handLens[i]);
  const enemyMin = Math.min(...enemyLens);

  if (normal.length) {
    if (diff === 'hard') {
      // 卡残局：敌方下家只剩 1~2 张且当前是单/对，出最大的卡死他
      const nextIdx = (me + 1) % 3;
      const nextIsEnemy = iAmFarmer ? nextIdx === landlord : true;
      const t = last.combo.type;
      if (nextIsEnemy && handLens[nextIdx] <= 2 && (t === 'single' || t === 'pair'))
        return normal[normal.length - 1];
    }
    return normal[0];
  }

  // 只剩炸弹能压：敌方快出完、或自己牌很少时才舍得炸
  if (bombs.length && (enemyMin <= 2 || hand.length <= 6)) return bombs[0];
  if (diff === 'hard' && bombs.length && enemyMin <= 4) return bombs[0];
  return null;
}

const DDZ = {
  SUITS, rankName, makeDeck, shuffle, sortByR, counts,
  parseHand, beats, isBombType, genFollow, genLead, bidScore, bidFromScore, aiDecide,
  countUnseen, leadLocked,
};

if (typeof module !== 'undefined' && module.exports) module.exports = DDZ;
if (typeof window !== 'undefined') window.DDZ = DDZ;
