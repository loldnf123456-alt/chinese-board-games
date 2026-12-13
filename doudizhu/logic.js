'use strict';
/*
 * 斗地主纯规则 + AI 逻辑（零依赖，浏览器与 Node 通用）
 * 牌: { id, rank, suit }
 *   rank: 3..10, 11=J, 12=Q, 13=K, 14=A, 15=2, 16=小王, 17=大王
 *   suit: 0=♠ 1=♥ 2=♣ 3=♦，王 suit=-1
 * 牌型 type:
 *   single 对子 pair 三张 trio 三带一 trio_single 三带二 trio_pair
 *   straight 顺子 pair_straight 连对 plane 飞机 plane_single 飞机带单
 *   plane_pair 飞机带对 four_two_single 四带两单 four_two_pair 四带两对
 *   bomb 炸弹 rocket 王炸
 * analysis: { type, mainRank(主牌点数; 顺子/连对/飞机为最高一组点数), length(顺子张数/连对对数/飞机三张组数), size(总张数) }
 */
(function (global) {

var SUITS = ['♠', '♥', '♣', '♦'];
var RANK_LABEL = { 11: 'J', 12: 'Q', 13: 'K', 14: 'A', 15: '2', 16: '小王', 17: '大王' };

function rankLabel(rank) { return RANK_LABEL[rank] || String(rank); }
function isRed(card) { return card.suit === 1 || card.suit === 3 || card.rank === 17; }
function cardName(card) {
  if (card.rank >= 16) return rankLabel(card.rank);
  return SUITS[card.suit] + rankLabel(card.rank);
}

function createDeck() {
  var deck = [], id = 0, r, s;
  for (r = 3; r <= 15; r++) for (s = 0; s < 4; s++) deck.push({ id: id++, rank: r, suit: s });
  deck.push({ id: id++, rank: 16, suit: -1 });
  deck.push({ id: id++, rank: 17, suit: -1 });
  return deck;
}

/* 可复现随机数（测试用种子） */
function mulberry32(seed) {
  var a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    var t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle(deck, rng) {
  rng = rng || Math.random;
  var a = deck.slice(), i, j, tmp;
  for (i = a.length - 1; i > 0; i--) {
    j = Math.floor(rng() * (i + 1));
    tmp = a[i]; a[i] = a[j]; a[j] = tmp;
  }
  return a;
}

/* 显示排序：大到小，同点数按花色 */
function sortCards(cards) {
  return cards.slice().sort(function (a, b) {
    return b.rank - a.rank || a.suit - b.suit;
  });
}
function sortAsc(cards) {
  return cards.slice().sort(function (a, b) {
    return a.rank - b.rank || a.suit - b.suit;
  });
}

function countByRank(cards) {
  var m = {};
  cards.forEach(function (c) { m[c.rank] = (m[c.rank] || 0) + 1; });
  return m;
}
function ranksOf(counts) {
  return Object.keys(counts).map(Number).sort(function (a, b) { return a - b; });
}
function isConsecutive(ranks) {
  for (var i = 1; i < ranks.length; i++) if (ranks[i] !== ranks[i - 1] + 1) return false;
  return true;
}

/* 返回全部合法解读（同一组牌可能有多种，如 33334444 可作飞机带单也可作四带两对） */
function analyzeAll(cards) {
  var out = [];
  if (!cards || cards.length === 0) return out;
  var n = cards.length;
  var counts = countByRank(cards);
  var ranks = ranksOf(counts);
  var byCount = function (k) { return ranks.filter(function (r) { return counts[r] === k; }); };
  var push = function (type, mainRank, length) {
    out.push({ type: type, mainRank: mainRank, length: length || 1, size: n });
  };

  if (n === 2 && counts[16] && counts[17]) push('rocket', 17, 1);
  if (n === 4 && ranks.length === 1) push('bomb', ranks[0], 1);
  if (n === 1) push('single', ranks[0], 1);
  if (n === 2 && ranks.length === 1) push('pair', ranks[0], 1);
  if (n === 3 && ranks.length === 1) push('trio', ranks[0], 1);
  if (n === 4 && byCount(3).length === 1) push('trio_single', byCount(3)[0], 1);
  if (n === 5 && byCount(3).length === 1 && byCount(2).length === 1) push('trio_pair', byCount(3)[0], 1);

  // 顺子：5+ 连续单张，不含 2 和王（rank<=14）
  if (n >= 5 && ranks.length === n && ranks[n - 1] <= 14 && isConsecutive(ranks)) {
    push('straight', ranks[n - 1], n);
  }
  // 连对：3+ 连续对子，不含 2 和王
  if (n >= 6 && n % 2 === 0 && ranks.length === n / 2 && ranks.length >= 3 &&
      ranks[ranks.length - 1] <= 14 && isConsecutive(ranks) &&
      ranks.every(function (r) { return counts[r] === 2; })) {
    push('pair_straight', ranks[ranks.length - 1], ranks.length);
  }

  // 飞机家族：k>=2 组连续三张（rank<=14），翅膀 0 / k 张单 / k 对
  var trioRanks = ranks.filter(function (r) { return r <= 14 && counts[r] >= 3; });
  var seenPlane = {};
  for (var start = 0; start < trioRanks.length; start++) {
    for (var k = 2; start + k <= trioRanks.length; k++) {
      var window = trioRanks.slice(start, start + k);
      if (!isConsecutive(window)) break;
      var top = window[k - 1];
      var rest = {};
      ranks.forEach(function (r) { rest[r] = counts[r]; });
      window.forEach(function (r) { rest[r] -= 3; });
      var restRanks = ranksOf(rest).filter(function (r) { return rest[r] > 0; });
      var restTotal = restRanks.reduce(function (s, r) { return s + rest[r]; }, 0);
      var add = function (type) {
        var key = type + ':' + top + ':' + k;
        if (!seenPlane[key]) { seenPlane[key] = 1; push(type, top, k); }
      };
      if (restTotal === 0) add('plane');
      if (restTotal === k) add('plane_single');
      if (restTotal === 2 * k && restRanks.every(function (r) { return rest[r] % 2 === 0; })) add('plane_pair');
    }
  }

  // 四带二：四带两单（6张）/ 四带两对（8张）
  var fourRanks = byCount(4);
  fourRanks.forEach(function (fr) {
    if (n === 6) push('four_two_single', fr, 1);
    if (n === 8) {
      var rest = {};
      ranks.forEach(function (r) { rest[r] = counts[r]; });
      rest[fr] -= 4;
      var rr = ranksOf(rest).filter(function (r) { return rest[r] > 0; });
      if (rr.every(function (r) { return rest[r] % 2 === 0; })) push('four_two_pair', fr, 1);
    }
  });

  // 优先级：王炸 > 炸弹 > 飞机(组数多优先) > 飞机带对 > 飞机带单 > 其余
  var prio = { rocket: 0, bomb: 1, plane: 2, plane_pair: 3, plane_single: 4 };
  out.sort(function (a, b) {
    var pa = prio[a.type] !== undefined ? prio[a.type] : 5;
    var pb = prio[b.type] !== undefined ? prio[b.type] : 5;
    if (pa !== pb) return pa - pb;
    return b.length - a.length;
  });
  return out;
}

function analyze(cards) {
  var all = analyzeAll(cards);
  return all.length ? all[0] : null;
}

var TYPE_NAME = {
  single: '单张', pair: '对子', trio: '三张', trio_single: '三带一', trio_pair: '三带二',
  straight: '顺子', pair_straight: '连对', plane: '飞机', plane_single: '飞机带单',
  plane_pair: '飞机带对', four_two_single: '四带两单', four_two_pair: '四带两对',
  bomb: '炸弹', rocket: '王炸'
};

/* a 能否压过 b（analysis 对象）。炸弹压一切非炸弹，王炸最大，同型需同长度且主牌更大 */
function beatsAnalysis(a, b) {
  if (!a || !b) return false;
  if (b.type === 'rocket') return false;
  if (a.type === 'rocket') return true;
  if (a.type === 'bomb' && b.type !== 'bomb') return true;
  if (a.type !== b.type) return false;
  if (a.length !== b.length) return false;
  return a.mainRank > b.mainRank;
}

/* cards 能否压过 targetAnalysis（考虑多重解读，返回胜出的解读或 null） */
function beatingAnalysis(cards, targetAnalysis) {
  var all = analyzeAll(cards);
  for (var i = 0; i < all.length; i++) {
    if (beatsAnalysis(all[i], targetAnalysis)) return all[i];
  }
  return null;
}
function canBeat(cards, targetAnalysis) {
  if (!targetAnalysis) return analyze(cards) !== null;
  return beatingAnalysis(cards, targetAnalysis) !== null;
}

/* ---------- 出牌生成（供 AI 与提示） ---------- */

function groupByRank(hand) {
  var m = {};
  sortAsc(hand).forEach(function (c) {
    if (!m[c.rank]) m[c.rank] = [];
    m[c.rank].push(c);
  });
  return m;
}
function pick(group, rank, k) { return (group[rank] || []).slice(0, k); }
function dedupeMoves(moves) {
  var seen = {}, out = [];
  moves.forEach(function (mv) {
    var key = mv.map(function (c) { return c.id; }).sort(function (a, b) { return a - b; }).join(',');
    if (!seen[key]) { seen[key] = 1; out.push(mv); }
  });
  return out;
}
/* 从 pool（升序）里取 k 张翅膀的几个变体：最小的 / 优先用对子拆的 / 最大的 */
function wingVariants(pool, k) {
  if (pool.length < k) return [];
  var asc = sortAsc(pool);
  var variants = [asc.slice(0, k), asc.slice(asc.length - k)];
  // 优先消耗成对的牌当翅膀，保留单张结构
  var counts = countByRank(pool);
  var pairFirst = asc.slice().sort(function (a, b) {
    return (counts[b.rank] - counts[a.rank]) || (a.rank - b.rank);
  });
  variants.push(pairFirst.slice(0, k));
  return dedupeMoves(variants);
}
/* 从 ranks 里选 k 个对子（最小一组 + 次小变体） */
function pairWingVariants(group, availRanks, k) {
  var cand = availRanks.filter(function (r) { return (group[r] || []).length >= 2; });
  if (cand.length < k) return [];
  var variants = [];
  var combos = [cand.slice(0, k)];
  if (cand.length > k) combos.push(cand.slice(1, k + 1));
  combos.forEach(function (rs) {
    var cards = [];
    rs.forEach(function (r) { cards = cards.concat(pick(group, r, 2)); });
    variants.push(cards);
  });
  return dedupeMoves(variants);
}

/* 生成所有能压过 target 的候选出牌（同型更大 + 炸弹 + 王炸） */
function generateBeatingMoves(hand, target) {
  var group = groupByRank(hand);
  var ranks = ranksOf(countByRank(hand));
  var moves = [];
  var main = target.mainRank, len = target.length;
  var i, r, s;

  function windows(minCount, k, topLimit) {
    // 返回所有 [startRank] 使 start..start+k-1 每组张数>=minCount 且最高组>main
    var res = [];
    for (s = 3; s + k - 1 <= 14; s++) {
      if (s + k - 1 <= main) continue;
      var ok = true;
      for (i = 0; i < k; i++) if ((group[s + i] || []).length < minCount) { ok = false; break; }
      if (ok) res.push(s);
    }
    return res;
  }
  function coreCards(start, k, per) {
    var cards = [];
    for (i = 0; i < k; i++) cards = cards.concat(pick(group, start + i, per));
    return cards;
  }
  function poolExcept(usedIds) {
    return hand.filter(function (c) { return !usedIds[c.id]; });
  }
  function idsOf(cards) {
    var m = {}; cards.forEach(function (c) { m[c.id] = 1; }); return m;
  }

  switch (target.type) {
    case 'single':
      ranks.forEach(function (r) { if (r > main) moves.push(pick(group, r, 1)); });
      break;
    case 'pair':
      ranks.forEach(function (r) { if (r > main && group[r].length >= 2) moves.push(pick(group, r, 2)); });
      break;
    case 'trio':
      ranks.forEach(function (r) { if (r > main && group[r].length >= 3) moves.push(pick(group, r, 3)); });
      break;
    case 'trio_single':
      ranks.forEach(function (r) {
        if (r <= main || group[r].length < 3) return;
        var core = pick(group, r, 3);
        wingVariants(poolExcept(idsOf(core)), 1).forEach(function (w) { moves.push(core.concat(w)); });
      });
      break;
    case 'trio_pair':
      ranks.forEach(function (r) {
        if (r <= main || group[r].length < 3) return;
        var core = pick(group, r, 3);
        var others = ranks.filter(function (x) { return x !== r; });
        pairWingVariants(group, others, 1).forEach(function (w) { moves.push(core.concat(w)); });
      });
      break;
    case 'straight':
      windows(1, len).forEach(function (st) { moves.push(coreCards(st, len, 1)); });
      break;
    case 'pair_straight':
      windows(2, len).forEach(function (st) { moves.push(coreCards(st, len, 2)); });
      break;
    case 'plane':
      windows(3, len).forEach(function (st) { moves.push(coreCards(st, len, 3)); });
      break;
    case 'plane_single':
      windows(3, len).forEach(function (st) {
        var core = coreCards(st, len, 3);
        wingVariants(poolExcept(idsOf(core)), len).forEach(function (w) { moves.push(core.concat(w)); });
      });
      break;
    case 'plane_pair':
      windows(3, len).forEach(function (st) {
        var core = coreCards(st, len, 3);
        var used = idsOf(core);
        // 剩余牌里凑对子（飞机组本身剩 1 张凑不成对，自动排除）
        var restGroup = groupByRank(poolExcept(used));
        var restRanks = ranksOf(countByRank(poolExcept(used)));
        pairWingVariants(restGroup, restRanks, len).forEach(function (w) { moves.push(core.concat(w)); });
      });
      break;
    case 'four_two_single':
      ranks.forEach(function (r) {
        if (r <= main || group[r].length < 4) return;
        var core = pick(group, r, 4);
        wingVariants(poolExcept(idsOf(core)), 2).forEach(function (w) { moves.push(core.concat(w)); });
      });
      break;
    case 'four_two_pair':
      ranks.forEach(function (r) {
        if (r <= main || group[r].length < 4) return;
        var core = pick(group, r, 4);
        var others = ranks.filter(function (x) { return x !== r; });
        pairWingVariants(group, others, 2).forEach(function (w) { moves.push(core.concat(w)); });
      });
      break;
    case 'bomb':
      ranks.forEach(function (r) { if (r > main && group[r].length >= 4) moves.push(pick(group, r, 4)); });
      break;
    case 'rocket':
      break;
  }

  if (target.type !== 'bomb' && target.type !== 'rocket') {
    ranks.forEach(function (r) { if (group[r].length >= 4) moves.push(pick(group, r, 4)); });
  }
  if (target.type !== 'rocket' && group[16] && group[17]) {
    moves.push([group[16][0], group[17][0]]);
  }
  return dedupeMoves(moves).filter(function (mv) { return canBeat(mv, target); });
}

/* 生成领出候选（各牌型代表性组合，不含无谓变体爆炸） */
function generateLeadingMoves(hand) {
  var group = groupByRank(hand);
  var ranks = ranksOf(countByRank(hand));
  var moves = [];
  var i, s, k, L;

  function idsOf(cards) { var m = {}; cards.forEach(function (c) { m[c.id] = 1; }); return m; }
  function poolExcept(used) { return hand.filter(function (c) { return !used[c.id]; }); }
  function coreCards(start, kk, per) {
    var cards = [];
    for (i = 0; i < kk; i++) cards = cards.concat(pick(group, start + i, per));
    return cards;
  }
  function windowOk(start, kk, per) {
    if (start + kk - 1 > 14) return false;
    for (i = 0; i < kk; i++) if ((group[start + i] || []).length < per) return false;
    return true;
  }

  ranks.forEach(function (r) {
    moves.push(pick(group, r, 1));
    if (group[r].length >= 2) moves.push(pick(group, r, 2));
    if (group[r].length >= 3) {
      var trio = pick(group, r, 3);
      moves.push(trio);
      wingVariants(poolExcept(idsOf(trio)), 1).forEach(function (w) { moves.push(trio.concat(w)); });
      pairWingVariants(group, ranks.filter(function (x) { return x !== r; }), 1)
        .forEach(function (w) { moves.push(trio.concat(w)); });
    }
    if (group[r].length >= 4) {
      var four = pick(group, r, 4);
      moves.push(four);
      wingVariants(poolExcept(idsOf(four)), 2).forEach(function (w) { moves.push(four.concat(w)); });
      pairWingVariants(group, ranks.filter(function (x) { return x !== r; }), 2)
        .forEach(function (w) { moves.push(four.concat(w)); });
    }
  });
  if (group[16] && group[17]) moves.push([group[16][0], group[17][0]]);

  for (s = 3; s <= 10; s++) {
    for (L = 5; s + L - 1 <= 14; L++) {
      if (!windowOk(s, L, 1)) break;
      moves.push(coreCards(s, L, 1));
    }
    for (L = 3; s + L - 1 <= 14; L++) {
      if (!windowOk(s, L, 2)) break;
      moves.push(coreCards(s, L, 2));
    }
    for (k = 2; s + k - 1 <= 14; k++) {
      if (!windowOk(s, k, 3)) break;
      var core = coreCards(s, k, 3);
      moves.push(core);
      wingVariants(poolExcept(idsOf(core)), k).forEach(function (w) { moves.push(core.concat(w)); });
      var rest = poolExcept(idsOf(core));
      pairWingVariants(groupByRank(rest), ranksOf(countByRank(rest)), k)
        .forEach(function (w) { moves.push(core.concat(w)); });
    }
  }
  return dedupeMoves(moves).filter(function (mv) { return analyze(mv) !== null; });
}

/* ---------- 手牌评估 ---------- */

/* 贪心估计还需几手出完（越小越好），用于 AI 候选打分 */
function estimateMoves(hand) {
  if (!hand.length) return 0;
  var counts = countByRank(hand);
  var moves = 0;
  function total() { return ranksOf(counts).reduce(function (s, r) { return s + counts[r]; }, 0); }
  function take(rank, k) { counts[rank] -= k; if (counts[rank] <= 0) delete counts[rank]; }

  if (counts[16] && counts[17]) { take(16, 1); take(17, 1); moves++; }

  var guard = 0;
  while (total() > 0 && guard++ < 60) {
    var ranks = ranksOf(counts);
    var acted = false;
    var s, k, i;
    // 飞机带翅膀（优先带单）
    for (s = 3; s <= 13 && !acted; s++) {
      for (k = 2; s + k - 1 <= 14; k++) {
        var ok = true;
        for (i = 0; i < k; i++) if ((counts[s + i] || 0) < 3) { ok = false; break; }
        if (!ok) break;
        if (total() >= 4 * k) { // 带单翅膀
          for (i = 0; i < k; i++) take(s + i, 3);
          var need = k;
          var wingRanks = ranksOf(counts);
          for (i = 0; i < wingRanks.length && need > 0; i++) {
            var t = Math.min(counts[wingRanks[i]], need);
            take(wingRanks[i], t); need -= t;
          }
          moves++; acted = true; break;
        }
      }
    }
    if (acted) continue;
    // 顺子（最长、最低）
    var bestStraight = null;
    for (s = 3; s <= 10; s++) {
      for (k = 5; s + k - 1 <= 14; k++) {
        var okS = true;
        for (i = 0; i < k; i++) if (!counts[s + i]) { okS = false; break; }
        if (!okS) break;
        if (!bestStraight || k > bestStraight.k) bestStraight = { s: s, k: k };
      }
    }
    if (bestStraight && bestStraight.k >= 5) {
      for (i = 0; i < bestStraight.k; i++) take(bestStraight.s + i, 1);
      moves++; continue;
    }
    // 连对
    var bestPair = null;
    for (s = 3; s <= 12; s++) {
      for (k = 3; s + k - 1 <= 14; k++) {
        var okP = true;
        for (i = 0; i < k; i++) if ((counts[s + i] || 0) < 2) { okP = false; break; }
        if (!okP) break;
        if (!bestPair || k > bestPair.k) bestPair = { s: s, k: k };
      }
    }
    if (bestPair) {
      for (i = 0; i < bestPair.k; i++) take(bestPair.s + i, 2);
      moves++; continue;
    }
    // 炸弹
    var bombRank = ranks.filter(function (r) { return counts[r] === 4; })[0];
    if (bombRank !== undefined && total() > 4) {
      // 四带二能多带走就带
      take(bombRank, 4);
      var needW = Math.min(2, total());
      var wr = ranksOf(counts);
      for (i = 0; i < wr.length && needW > 0; i++) {
        var tw = Math.min(counts[wr[i]], needW);
        take(wr[i], tw); needW -= tw;
      }
      moves++; continue;
    }
    if (bombRank !== undefined) { take(bombRank, 4); moves++; continue; }
    // 三张带一/带二
    var trioRank = ranks.filter(function (r) { return counts[r] === 3; })[0];
    if (trioRank !== undefined) {
      take(trioRank, 3);
      var pairRank = ranksOf(counts).filter(function (r) { return counts[r] === 2; })[0];
      if (pairRank !== undefined) take(pairRank, 2);
      else if (total() > 0) take(ranksOf(counts)[0], 1);
      moves++; continue;
    }
    // 对子 / 单张
    var pr = ranks.filter(function (r) { return counts[r] === 2; })[0];
    if (pr !== undefined) { take(pr, 2); moves++; continue; }
    take(ranks[0], 1); moves++;
  }
  return moves;
}

/* 叫分强度：炸弹/王/2/A/长组合加分，碎单张减分 */
function handStrength(hand) {
  var counts = countByRank(hand);
  var score = 0;
  if (counts[16] && counts[17]) score += 3;
  else {
    if (counts[17]) score += 1.5;
    if (counts[16]) score += 1;
  }
  ranksOf(counts).forEach(function (r) {
    if (counts[r] === 4) score += 3;
    if (r === 15) score += counts[r] * 1;
    if (r === 14) score += counts[r] * 0.4;
    if (counts[r] === 3) score += 0.5;
  });
  // 长顺子潜力（只数极大连续段，避免子段重复计数）
  var run = 0;
  for (var r2 = 3; r2 <= 15; r2++) {
    if (r2 <= 14 && counts[r2]) { run++; continue; }
    if (run >= 5) score += (run - 4) * 0.4;
    run = 0;
  }
  // 没有 2/王等控制牌时当地主很难收尾
  var control = (counts[15] || 0) + (counts[16] ? 1 : 0) + (counts[17] ? 1 : 0);
  if (control === 0) score -= 2;
  else if (control === 1) score -= 0.5;
  var singles = ranksOf(counts).filter(function (r) { return counts[r] === 1 && r < 14; }).length;
  score -= Math.max(0, singles - 3) * 0.3;
  score -= Math.max(0, estimateMoves(hand) - 7) * 0.4;
  return score;
}

/* AI 叫分：返回 0（不叫）或高于 currentHighest 的 1/2/3 */
function decideBid(hand, currentHighest) {
  var st = handStrength(hand);
  var want = 0;
  if (st >= 7) want = 3;
  else if (st >= 5) want = 2;
  else if (st >= 3.2) want = 1;
  return want > currentHighest ? want : 0;
}

/* 拆结构惩罚：拆炸弹/拆王炸/拆三张/拆对子 */
function breakPenalty(hand, move) {
  var handCounts = countByRank(hand);
  var moveCounts = countByRank(move);
  var penalty = 0;
  Object.keys(moveCounts).forEach(function (rk) {
    var r = Number(rk), used = moveCounts[r], have = handCounts[r] || 0;
    if (have === 4 && used < 4) penalty += 6;
    else if (have === 3 && used < 3) penalty += 1.2;
    else if (have === 2 && used === 1) penalty += 0.5;
  });
  if (handCounts[16] && handCounts[17] && move.length < hand.length) {
    var usesJoker = move.some(function (c) { return c.rank >= 16; });
    var usesBoth = moveCounts[16] && moveCounts[17];
    if (usesJoker && !usesBoth) penalty += 6;
  }
  return penalty;
}

function remainingAfter(hand, move) {
  var used = {};
  move.forEach(function (c) { used[c.id] = 1; });
  return hand.filter(function (c) { return !used[c.id]; });
}

function scoreMove(hand, move, mainWeight) {
  var rest = remainingAfter(hand, move);
  if (rest.length === 0) return -1000;
  var a = analyze(move);
  var score = estimateMoves(rest) * 10 - move.length * 0.35 +
    a.mainRank * mainWeight + breakPenalty(hand, move);
  if (a.type === 'bomb' || a.type === 'rocket') score += 9;
  return score;
}

/*
 * AI 领出。ctx: { nextRemaining, prevRemaining, nextIsTeammate, prevIsTeammate }
 * 对手剩 1 张时不领单张（除非只能领单，则领最大）；队友剩 1 张时喂最小单张。
 */
function decideLead(hand, ctx) {
  ctx = ctx || {};
  var moves = generateLeadingMoves(hand);
  if (!moves.length) return null;
  var whole = moves.filter(function (mv) { return mv.length === hand.length; });
  if (whole.length) return whole[0];

  var oppOne = (ctx.nextRemaining === 1 && !ctx.nextIsTeammate) ||
               (ctx.prevRemaining === 1 && !ctx.prevIsTeammate);
  var mateOne = (ctx.nextRemaining === 1 && ctx.nextIsTeammate) ||
                (ctx.prevRemaining === 1 && ctx.prevIsTeammate);
  if (mateOne && !oppOne) {
    var singles = moves.filter(function (mv) { return mv.length === 1; });
    if (singles.length) {
      return singles.sort(function (a, b) { return a[0].rank - b[0].rank; })[0];
    }
  }
  var pool = moves;
  if (oppOne) {
    var nonSingle = moves.filter(function (mv) { return analyze(mv).type !== 'single'; });
    if (nonSingle.length) pool = nonSingle;
    else return moves.sort(function (a, b) { return b[0].rank - a[0].rank; })[0];
  }
  var best = null, bestScore = Infinity;
  pool.forEach(function (mv) {
    var sc = scoreMove(hand, mv, 0.06);
    if (sc < bestScore) { bestScore = sc; best = mv; }
  });
  return best;
}

/*
 * AI 跟牌：返回要出的牌数组，或 null 表示过。
 * ctx: { targetPlayerRemaining, isTeammate(出牌者是队友), nextRemaining, nextIsTeammate }
 * 策略：能走完必出；队友出大牌/剩牌少时让牌；最小能压优先（打分含主牌权重）；
 * 炸弹留到对方剩 1-2 张、自己能收尾或残局时；只有大牌（2/王）能压小牌且对方牌还多时保留大牌过牌。
 */
function decideFollow(hand, target, ctx) {
  ctx = ctx || {};
  var moves = generateBeatingMoves(hand, target);
  if (!moves.length) return null;
  var whole = moves.filter(function (mv) { return mv.length === hand.length; });
  if (whole.length) return whole[0];

  var isBombMove = function (mv) {
    var t = analyze(mv).type;
    return t === 'bomb' || t === 'rocket';
  };
  var normal = moves.filter(function (mv) { return !isBombMove(mv); });
  var bombs = moves.filter(isBombMove);

  if (ctx.isTeammate) {
    var mateStrong = target.mainRank >= 13 || target.type === 'bomb' || target.type === 'rocket' ||
      (ctx.targetPlayerRemaining !== undefined && ctx.targetPlayerRemaining <= 3);
    if (mateStrong) return null;
  }

  var pickBest = function (pool) {
    var best = null, bestScore = Infinity;
    pool.forEach(function (mv) {
      var sc = scoreMove(hand, mv, 0.25);
      if (sc < bestScore) { bestScore = sc; best = mv; }
    });
    return best;
  };

  var oppLow = !ctx.isTeammate && ctx.targetPlayerRemaining !== undefined &&
    ctx.targetPlayerRemaining <= 2;
  var nextOppLow = ctx.nextRemaining !== undefined && ctx.nextRemaining <= 2 && !ctx.nextIsTeammate;

  if (normal.length) {
    var best = pickBest(normal);
    var ba = analyze(best);
    // 拆炸弹/拆王炸才能跟，且对方不紧急：宁可过（除非自己残局冲刺）
    if (breakPenalty(hand, best) >= 6 && !oppLow && hand.length > 5) {
      // 但若有炸弹可用且值得炸，落到下面炸弹判断
      if (!bombs.length) return null;
    } else {
      // 只有 2/王级别大牌能压一张小牌、对方牌还多：留大牌
      if (ba.mainRank >= 15 && target.mainRank <= 11 && !oppLow && !nextOppLow &&
          ctx.targetPlayerRemaining > 3 && hand.length > 4) {
        return null;
      }
      return best;
    }
  }

  if (bombs.length) {
    var bestBomb = pickBest(bombs);
    var rest = remainingAfter(hand, bestBomb);
    var canFinishSoon = rest.length === 0 || estimateMoves(rest) <= 1;
    if (oppLow || nextOppLow || canFinishSoon || hand.length <= 6) return bestBomb;
    return null;
  }
  return null;
}

/* 提示：领出给建议，跟牌给最小能压的一组（无则 null） */
function findHint(hand, target) {
  if (!target) return decideLead(hand, {});
  var moves = generateBeatingMoves(hand, target);
  if (!moves.length) return null;
  var whole = moves.filter(function (mv) { return mv.length === hand.length; });
  if (whole.length) return whole[0];
  var normal = moves.filter(function (mv) {
    var t = analyze(mv).type;
    return t !== 'bomb' && t !== 'rocket';
  });
  var pool = normal.length ? normal : moves;
  var best = null, bestScore = Infinity;
  pool.forEach(function (mv) {
    var sc = scoreMove(hand, mv, 0.25);
    if (sc < bestScore) { bestScore = sc; best = mv; }
  });
  return best;
}

/* ---------- 游戏状态机（界面与自对弈共用） ---------- */

function newGame(rng) {
  rng = rng || Math.random;
  var deck = shuffle(createDeck(), rng);
  return {
    hands: [sortCards(deck.slice(0, 17)), sortCards(deck.slice(17, 34)), sortCards(deck.slice(34, 51))],
    bottom: sortCards(deck.slice(51, 54)),
    landlord: -1,
    phase: 'bidding', // bidding | playing | finished | redeal
    current: Math.floor(rng() * 3),
    bids: [null, null, null],
    bidCount: 0,
    highestBid: 0,
    highestBidder: -1,
    lastPlay: null, // { player, cards, analysis }
    passCount: 0,
    bombCount: 0,
    winner: -1,
    playedCards: []
  };
}

function nextPlayer(p) { return (p + 1) % 3; }

function settleLandlord(state) {
  state.landlord = state.highestBidder;
  state.hands[state.landlord] = sortCards(state.hands[state.landlord].concat(state.bottom));
  state.phase = 'playing';
  state.current = state.landlord;
  state.lastPlay = null;
  state.passCount = 0;
}

/* bid: 0=不叫, 1/2/3。非法返回 {ok:false,error} */
function applyBid(state, player, bid) {
  if (state.phase !== 'bidding') return { ok: false, error: '现在不是叫分阶段' };
  if (player !== state.current) return { ok: false, error: '还没轮到你叫分' };
  if ([0, 1, 2, 3].indexOf(bid) < 0) return { ok: false, error: '叫分只能是 1/2/3 分或不叫' };
  if (bid !== 0 && bid <= state.highestBid) {
    return { ok: false, error: '叫分必须高于当前最高分 ' + state.highestBid + ' 分' };
  }
  state.bids[player] = bid;
  state.bidCount++;
  if (bid > state.highestBid) {
    state.highestBid = bid;
    state.highestBidder = player;
  }
  if (bid === 3) { settleLandlord(state); return { ok: true }; }
  if (state.bidCount >= 3) {
    if (state.highestBid === 0) { state.phase = 'redeal'; return { ok: true, redeal: true }; }
    settleLandlord(state);
    return { ok: true };
  }
  state.current = nextPlayer(player);
  return { ok: true };
}

/* 出牌校验：返回 {ok, analysis} 或 {ok:false,error}，不改状态 */
function validatePlay(state, player, cards) {
  if (state.phase !== 'playing') return { ok: false, error: '现在不能出牌' };
  if (player !== state.current) return { ok: false, error: '还没轮到你出牌' };
  if (!cards || !cards.length) return { ok: false, error: '请先选要出的牌' };
  var handIds = {};
  state.hands[player].forEach(function (c) { handIds[c.id] = 1; });
  for (var i = 0; i < cards.length; i++) {
    if (!handIds[cards[i].id]) return { ok: false, error: '选的牌不在你的手牌里' };
  }
  var all = analyzeAll(cards);
  if (!all.length) return { ok: false, error: '这组牌不是合法牌型' };
  if (state.lastPlay && state.lastPlay.player !== player) {
    var win = beatingAnalysis(cards, state.lastPlay.analysis);
    if (!win) {
      var sameType = all.some(function (a) { return a.type === state.lastPlay.analysis.type; });
      if (!sameType && all[0].type !== 'bomb' && all[0].type !== 'rocket') {
        return { ok: false, error: '跟牌必须同型（' + TYPE_NAME[state.lastPlay.analysis.type] + '）或用炸弹' };
      }
      return { ok: false, error: '这组牌压不过上家，需要同型更大的牌' };
    }
    return { ok: true, analysis: win };
  }
  return { ok: true, analysis: all[0] };
}

function applyPlay(state, player, cards) {
  var v = validatePlay(state, player, cards);
  if (!v.ok) return v;
  var used = {};
  cards.forEach(function (c) { used[c.id] = 1; });
  state.hands[player] = state.hands[player].filter(function (c) { return !used[c.id]; });
  state.playedCards = state.playedCards.concat(cards);
  if (v.analysis.type === 'bomb' || v.analysis.type === 'rocket') state.bombCount++;
  state.lastPlay = { player: player, cards: sortCards(cards), analysis: v.analysis };
  state.passCount = 0;
  if (state.hands[player].length === 0) {
    state.phase = 'finished';
    state.winner = player;
    return { ok: true, analysis: v.analysis, finished: true };
  }
  state.current = nextPlayer(player);
  return { ok: true, analysis: v.analysis };
}

function applyPass(state, player) {
  if (state.phase !== 'playing') return { ok: false, error: '现在不能过牌' };
  if (player !== state.current) return { ok: false, error: '还没轮到你' };
  if (!state.lastPlay || state.lastPlay.player === player) {
    return { ok: false, error: '你是领出，必须出牌，不能过' };
  }
  state.passCount++;
  if (state.passCount >= 2) {
    state.current = state.lastPlay.player;
    state.lastPlay = null;
    state.passCount = 0;
    return { ok: true, newRound: true };
  }
  state.current = nextPlayer(player);
  return { ok: true };
}

function isTeammate(state, a, b) {
  return a !== b && a !== state.landlord && b !== state.landlord;
}

/* AI 一步：叫分阶段返回 {action:'bid',bid}；出牌阶段 {action:'play',cards} 或 {action:'pass'} */
function aiStep(state, player) {
  if (state.phase === 'bidding') {
    return { action: 'bid', bid: decideBid(state.hands[player], state.highestBid) };
  }
  var hand = state.hands[player];
  var nxt = nextPlayer(player), prv = (player + 2) % 3;
  var ctx = {
    nextRemaining: state.hands[nxt].length,
    prevRemaining: state.hands[prv].length,
    nextIsTeammate: isTeammate(state, player, nxt),
    prevIsTeammate: isTeammate(state, player, prv)
  };
  if (!state.lastPlay || state.lastPlay.player === player) {
    return { action: 'play', cards: decideLead(hand, ctx) };
  }
  ctx.targetPlayerRemaining = state.hands[state.lastPlay.player].length;
  ctx.isTeammate = isTeammate(state, player, state.lastPlay.player);
  var mv = decideFollow(hand, state.lastPlay.analysis, ctx);
  if (mv) return { action: 'play', cards: mv };
  return { action: 'pass' };
}

var api = {
  SUITS: SUITS, TYPE_NAME: TYPE_NAME,
  rankLabel: rankLabel, isRed: isRed, cardName: cardName,
  createDeck: createDeck, mulberry32: mulberry32, shuffle: shuffle,
  sortCards: sortCards, sortAsc: sortAsc, countByRank: countByRank,
  analyze: analyze, analyzeAll: analyzeAll,
  beatsAnalysis: beatsAnalysis, beatingAnalysis: beatingAnalysis, canBeat: canBeat,
  generateBeatingMoves: generateBeatingMoves, generateLeadingMoves: generateLeadingMoves,
  estimateMoves: estimateMoves, handStrength: handStrength,
  decideBid: decideBid, decideLead: decideLead, decideFollow: decideFollow, findHint: findHint,
  newGame: newGame, applyBid: applyBid, validatePlay: validatePlay,
  applyPlay: applyPlay, applyPass: applyPass, aiStep: aiStep, isTeammate: isTeammate
};

global.DDZ = api;
if (typeof module !== 'undefined' && module.exports) module.exports = api;

})(typeof window !== 'undefined' ? window : globalThis);
