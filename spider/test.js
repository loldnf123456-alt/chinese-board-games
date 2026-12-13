'use strict';
/* 蜘蛛纸牌 logic.js 单元测试：node test.js */
const L = require('./logic.js');

let count = 0;
let failures = 0;
function ok(cond, name) {
  count++;
  if (!cond) {
    failures++;
    console.error('FAIL: ' + name);
  }
}
function eq(actual, expected, name) {
  ok(actual === expected, name + ' (expected ' + expected + ', got ' + actual + ')');
}
function seeded(seed) {
  let x = seed >>> 0;
  return function () {
    x = (x * 1103515245 + 12345) % 2147483648;
    return x / 2147483648;
  };
}
const C = (s, r, up) => L.makeCard(s, r, up !== false);
/* 构造局面：piles 为 10 列数组（不足补空列），stock 张数，foundations 组数 */
function makeState(piles, stockCount, foundations) {
  const full = piles.slice();
  while (full.length < 10) full.push([]);
  return {
    suitCount: 2,
    piles: full,
    stock: Array.from({ length: stockCount || 0 }, () => C(0, 1, false)),
    foundations: foundations || 0,
    score: 500,
    moves: 0,
    status: 'playing'
  };
}
function totalCards(s) {
  return s.piles.reduce((n, p) => n + p.length, 0) + s.stock.length + s.foundations * 13;
}

/* ---- 牌组构成 ---- */
{
  const d1 = L.buildDeck(1);
  eq(d1.length, 104, '单花色 104 张');
  ok(d1.every(c => c.s === 0), '单花色全黑桃');
  for (let r = 1; r <= 13; r++) eq(d1.filter(c => c.r === r).length, 8, '单花色点数 ' + r + ' 有 8 张');

  const d2 = L.buildDeck(2);
  eq(d2.filter(c => c.s === 0).length, 52, '双花色黑桃 52');
  eq(d2.filter(c => c.s === 1).length, 52, '双花色红桃 52');

  const d4 = L.buildDeck(4);
  for (let s = 0; s < 4; s++) eq(d4.filter(c => c.s === s).length, 26, '四花色花色 ' + s + ' 有 26 张');
}

/* ---- 初始布局 ---- */
for (const suits of [1, 2]) {
  const s = L.createGame(suits, seeded(42));
  eq(s.piles.length, 10, suits + ' 花色 10 列');
  eq(s.piles.map(p => p.length).join(','), '6,6,6,6,5,5,5,5,5,5', suits + ' 花色列张数 6/5 分布');
  eq(s.stock.length, 50, suits + ' 花色牌堆 50 张');
  ok(s.piles.every(p => p[p.length - 1].up), suits + ' 花色列顶明牌');
  ok(s.piles.every(p => p.slice(0, -1).every(c => !c.up)), suits + ' 花色列顶以下暗牌');
  eq(totalCards(s), 104, suits + ' 花色总牌数 104');
  eq(s.score, 500, suits + ' 花色初始 500 分');
  eq(s.foundations, 0, suits + ' 花色初始未收组');
}

/* ---- 可移动牌组判定 ---- */
{
  const s = makeState([
    [C(0, 9), C(0, 8), C(0, 7)],          // 同花色递减
    [C(0, 9), C(1, 8)],                   // 异花色递减
    [C(0, 9), C(0, 7)],                   // 不连续
    [C(0, 9, false), C(0, 8)],            // 含暗牌
    [C(0, 8), C(0, 9)],                   // 递增
    [C(1, 5)]                             // 单张
  ]);
  ok(L.isMovableSequence(s, 0, 0), '同花色递减整组可移');
  ok(L.isMovableSequence(s, 0, 1), '同花色递减子组可移');
  ok(L.isMovableSequence(s, 0, 2), '列顶单张可移');
  ok(!L.isMovableSequence(s, 1, 0), '异花色序列不可整组移');
  ok(L.isMovableSequence(s, 1, 1), '异花色序列的列顶单张可移');
  ok(!L.isMovableSequence(s, 2, 0), '不连续不可整组移');
  ok(!L.isMovableSequence(s, 3, 0), '含暗牌不可移');
  ok(!L.isMovableSequence(s, 4, 0), '递增序列不可移');
  ok(L.isMovableSequence(s, 5, 0), '单张明牌可移');
  ok(!L.isMovableSequence(s, 5, 1), '越界下标不可移');
  ok(!L.isMovableSequence(s, 9, 0), '空列无可移');
}

/* ---- 落点规则 ---- */
{
  const s = makeState([
    [C(0, 8), C(0, 7)],   // 牌组底 8
    [C(1, 9)],            // 顶 9：可接 8
    [C(1, 8)],            // 顶 8：不可接 8
    [C(1, 10)],           // 顶 10：不可接 8
    [],                   // 空列
    [C(1, 9, false)]      // 顶暗牌
  ]);
  ok(L.canPlace(s, 0, 0, 1), '接到大 1 点的牌上（异花色可）');
  ok(!L.canPlace(s, 0, 0, 2), '同点数不可接');
  ok(!L.canPlace(s, 0, 0, 3), '小 2 点不可接');
  ok(L.canPlace(s, 0, 0, 4), '空列可放任意牌组');
  ok(!L.canPlace(s, 0, 0, 5), '暗牌顶不可接');
  ok(!L.canPlace(s, 0, 0, 0), '不能移到自己列');
  ok(L.canPlace(s, 0, 1, 2), '子组底 7 可接到 8 上');
}

/* ---- 移牌执行 ---- */
{
  const s = makeState([
    [C(0, 5, false), C(0, 8), C(0, 7)],
    [C(1, 9)]
  ], 50);
  const next = L.moveCards(s, 0, 1, 1);
  ok(next !== null, '合法移牌成功');
  eq(next.piles[0].length, 1, '源列剩 1 张');
  ok(next.piles[0][0].up, '露出的暗牌自动翻开');
  eq(next.piles[1].map(c => c.r).join(','), '9,8,7', '目标列叠放正确');
  eq(next.score, 499, '移牌扣 1 分');
  eq(next.moves, 1, '步数 +1');
  eq(s.piles[0].length, 3, 'moveCards 不改原局面');
  eq(totalCards(next), 3 + 1 + 50, '移牌后总牌数不变');

  ok(L.moveCards(s, 0, 1, 2) !== null, '移到空列合法');
}
{
  const s = makeState([[C(0, 8)], [C(1, 8)]]);
  eq(L.moveCards(s, 0, 0, 1), null, '非法落点移牌返回 null');
}

/* ---- 整组收走 ---- */
{
  // 列顶 K→A 同花色，移入最后一张 A 触发收走
  const run = [];
  for (let r = 13; r >= 2; r--) run.push(C(0, r));
  const s = makeState([
    [C(1, 4, false)].concat(run),   // 暗牌 + K..2
    [C(0, 1)]                        // A 待移入
  ]);
  const next = L.moveCards(s, 1, 0, 0);
  eq(next.foundations, 1, 'K→A 同花色整组收走');
  eq(next.piles[0].length, 1, '收走后只剩底下暗牌');
  ok(next.piles[0][0].up, '收走后露出暗牌翻开');
  eq(next.score, 500 - 1 + 100, '收组 +100 分');
  eq(next.status, 'playing', '未收满继续游戏');
}
{
  // 异花色 K→A 不收
  const run = [];
  for (let r = 13; r >= 2; r--) run.push(C(r % 2, r));
  const s = makeState([run, [C(0, 1)]]);
  const next = L.moveCards(s, 1, 0, 0);
  eq(next.foundations, 0, '异花色序列不收走');
  eq(next.piles[0].length, 13, '异花色 13 张留在列上');
}
{
  // 收满 8 组获胜
  const run = [];
  for (let r = 13; r >= 2; r--) run.push(C(0, r));
  const s = makeState([run, [C(0, 1)]], 0, 7);
  const next = L.moveCards(s, 1, 0, 0);
  eq(next.foundations, 8, '收满 8 组');
  eq(next.status, 'won', '判胜');
  eq(L.moveCards(next, 0, 0, 1), null, '获胜后不能再移');
}

/* ---- 发牌 ---- */
{
  let s = L.createGame(1, seeded(11));
  ok(L.canDeal(s), '初始可发牌');
  for (let round = 1; round <= 5; round++) {
    const before = s.piles.map(p => p.length);
    s = L.deal(s);
    ok(s !== null, '第 ' + round + ' 次发牌成功');
    ok(s.piles.every((p, i) => p.length === before[i] + 1), '第 ' + round + ' 次每列 +1 张');
    ok(s.piles.every(p => p[p.length - 1].up), '第 ' + round + ' 次发的是明牌');
    eq(totalCards(s), 104, '第 ' + round + ' 次发牌后总牌数 104');
  }
  eq(s.stock.length, 0, '5 次发完牌堆');
  ok(!L.canDeal(s), '牌堆空不可发');
  eq(L.deal(s), null, '牌堆空发牌返回 null');
}
{
  // 有空列不能发牌
  const piles = Array.from({ length: 9 }, () => [C(0, 5)]);
  piles.push([]);
  const s = makeState(piles, 50);
  ok(!L.canDeal(s), '有空列不可发牌');
  eq(L.deal(s), null, '有空列发牌返回 null');
}
{
  // 发牌触发整组收走
  const run = [];
  for (let r = 13; r >= 2; r--) run.push(C(0, r));
  const piles = [run];
  for (let i = 1; i < 10; i++) piles.push([C(1, 5)]);
  const s = makeState(piles, 10);
  s.stock[9] = C(0, 1, false); // deal 从 stock 尾部取，第一列拿到最后一张
  const next = L.deal(s);
  eq(next.foundations, 1, '发牌补齐 A 后整组收走');
}

/* ---- 合法移动枚举 ---- */
{
  const s = makeState([
    [C(0, 8), C(0, 7)],
    [C(1, 9)],
    [C(1, 8)]
  ]);
  const moves = L.legalMoves(s);
  ok(moves.some(m => m.from === 0 && m.index === 0 && m.to === 1), '枚举含整组移到 9');
  ok(moves.some(m => m.from === 0 && m.index === 1 && m.to === 2), '枚举含子组移到 8');
  ok(moves.every(m => L.canPlace(s, m.from, m.index, m.to)), '枚举的移动全部合法');
  ok(!moves.some(m => m.from === m.to), '枚举不含原地移动');
}
{
  // 随机乱移 + 发牌：总牌数恒 104、状态自洽
  const rng = seeded(20261213);
  let s = L.createGame(2, rng);
  let consistent = true;
  for (let step = 0; step < 300 && s.status !== 'won'; step++) {
    const moves = L.legalMoves(s);
    if (moves.length && rng() < 0.8) {
      const m = moves[Math.floor(rng() * moves.length)];
      const next = L.moveCards(s, m.from, m.index, m.to);
      if (!next) { consistent = false; break; }
      s = next;
    } else if (L.canDeal(s)) {
      s = L.deal(s);
    } else {
      break;
    }
    if (totalCards(s) !== 104) consistent = false;
    // 明牌下方不可能是明牌被暗牌压住的逆序：每列暗牌都在明牌之下
    for (const pile of s.piles) {
      let seenUp = false;
      for (const c of pile) {
        if (c.up) seenUp = true;
        else if (seenUp) consistent = false;
      }
    }
  }
  ok(consistent, '随机对局 300 步总牌数守恒且明暗顺序合法');
}

if (failures > 0) {
  console.error('FAILED: ' + failures + ' / ' + count + ' 个用例失败');
  process.exit(1);
}
console.log('PASS ' + count + ' 个用例全部通过');
