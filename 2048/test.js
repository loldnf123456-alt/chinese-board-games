'use strict';
/* 2048 logic.js 单元测试：node test.js */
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
function rowEq(row, expected, name) {
  eq(row.join(','), expected.join(','), name);
}
function gridFrom(rows) {
  const g = [];
  rows.forEach(r => r.forEach(v => g.push(v)));
  return L.createState(g, 0);
}

/* ---- slideRow 合并规则 ---- */
rowEq(L.slideRow([2, 2, 0, 0]).row, [4, 0, 0, 0], '[2,2] 合并为 4');
eq(L.slideRow([2, 2, 0, 0]).gained, 4, '合并得分 = 新块值');
rowEq(L.slideRow([2, 2, 2, 2]).row, [4, 4, 0, 0], '[2,2,2,2] 两两合并');
eq(L.slideRow([2, 2, 2, 2]).gained, 8, '两次合并得分累加');
rowEq(L.slideRow([2, 2, 4, 0]).row, [4, 4, 0, 0], '新合并块同一步不再合并');
rowEq(L.slideRow([4, 2, 2, 0]).row, [4, 4, 0, 0], '[4,2,2] 只合后两个');
rowEq(L.slideRow([2, 4, 8, 16]).row, [2, 4, 8, 16], '互不相同不合并');
ok(!L.slideRow([2, 4, 8, 16]).moved, '无变化 moved=false');
rowEq(L.slideRow([0, 0, 0, 2]).row, [2, 0, 0, 0], '滑动靠拢');
ok(L.slideRow([0, 0, 0, 2]).moved, '纯滑动 moved=true');
rowEq(L.slideRow([0, 2, 0, 2]).row, [4, 0, 0, 0], '隔空同值合并');
rowEq(L.slideRow([8, 8, 8, 0]).row, [16, 8, 0, 0], '三个同值只合前两个');
rowEq(L.slideRow([0, 0, 0, 0]).row, [0, 0, 0, 0], '空行不变');
rowEq(L.slideRow([1024, 1024, 0, 0]).row, [2048, 0, 0, 0], '合成 2048');

/* ---- 四方向 move ---- */
{
  const s = gridFrom([
    [2, 0, 0, 2],
    [0, 4, 0, 0],
    [0, 0, 0, 0],
    [8, 8, 0, 0]
  ]);
  const left = L.move(s, 'left');
  rowEq(left.state.grid.slice(0, 4), [4, 0, 0, 0], '左滑第一行合并');
  rowEq(left.state.grid.slice(12, 16), [16, 0, 0, 0], '左滑第四行合并');
  eq(left.gained, 20, '左滑总得分 4+16');
  eq(left.state.score, 20, '分数累加到 state');
  ok(left.moved, '左滑 moved');
  eq(s.grid[0], 2, 'move 不改原 state');

  const right = L.move(s, 'right');
  rowEq(right.state.grid.slice(0, 4), [0, 0, 0, 4], '右滑靠右合并');
  rowEq(right.state.grid.slice(12, 16), [0, 0, 0, 16], '右滑第四行');

  const up = L.move(s, 'up');
  eq(up.state.grid[L.idx(0, 0)], 2, '上滑第一列顶');
  eq(up.state.grid[L.idx(0, 1)], 8, '上滑第一列第二格');
  eq(up.state.grid[L.idx(1, 0)], 4, '上滑第二列');

  const down = L.move(s, 'down');
  eq(down.state.grid[L.idx(0, 3)], 8, '下滑第一列底');
  eq(down.state.grid[L.idx(3, 3)], 2, '下滑第四列底');
}
{
  // 贴边无可动方向
  const s = gridFrom([
    [2, 4, 8, 16],
    [0, 0, 0, 0],
    [0, 0, 0, 0],
    [0, 0, 0, 0]
  ]);
  ok(!L.move(s, 'left').moved, '已靠左且无合并：左滑无效');
  ok(!L.move(s, 'up').moved, '已靠上：上滑无效');
  ok(L.move(s, 'down').moved, '下滑有效');
  eq(L.move(s, 'left').gained, 0, '无效移动不得分');
}

/* ---- spawnRandom / newGame ---- */
{
  const rng = seeded(12345);
  const s = L.newGame(rng);
  const tiles = s.grid.filter(v => v !== 0);
  eq(tiles.length, 2, '开局 2 个块');
  ok(tiles.every(v => v === 2 || v === 4), '开局块为 2 或 4');
  eq(s.score, 0, '开局 0 分');

  // 生成只落在空位、值合法
  let cur = L.createState();
  let allOk = true;
  for (let i = 0; i < 16; i++) {
    const before = cur.grid.slice();
    cur = L.spawnRandom(cur, rng);
    const diff = cur.grid.filter((v, j) => v !== before[j]);
    if (diff.length !== 1 || (diff[0] !== 2 && diff[0] !== 4)) allOk = false;
  }
  ok(allOk, '连续生成 16 次每次只填一个空位且值为 2/4');
  eq(L.emptyCells(cur.grid).length, 0, '填满后无空位');
  const full = L.spawnRandom(cur, rng);
  eq(full.grid.join(','), cur.grid.join(','), '满盘生成无变化');

  // 2/4 比例大致 90/10
  let twos = 0;
  const rng2 = seeded(999);
  for (let i = 0; i < 2000; i++) {
    const one = L.spawnRandom(L.createState(), rng2);
    if (one.grid.includes(2)) twos++;
  }
  ok(twos > 1700 && twos < 1900, '出 2 比例约 90%（实际 ' + twos + '/2000）');
}

/* ---- 胜负判定 ---- */
{
  const dead = gridFrom([
    [2, 4, 2, 4],
    [4, 2, 4, 2],
    [2, 4, 2, 4],
    [4, 2, 4, 2]
  ]);
  ok(L.isGameOver(dead), '棋盘格满盘无合并判结束');
  ok(!L.canMove(dead), 'canMove=false');

  const aliveMerge = gridFrom([
    [2, 2, 4, 8],
    [4, 8, 16, 32],
    [8, 16, 32, 64],
    [16, 32, 64, 128]
  ]);
  ok(!L.isGameOver(aliveMerge), '满盘但有可合并未结束');

  const aliveEmpty = gridFrom([
    [2, 4, 8, 16],
    [4, 8, 16, 32],
    [8, 16, 32, 64],
    [16, 32, 64, 0]
  ]);
  ok(!L.isGameOver(aliveEmpty), '有空位未结束');

  ok(L.hasWon(gridFrom([[2048, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]])), '出现 2048 判达成');
  ok(!L.hasWon(gridFrom([[1024, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]])), '1024 未达成');
  eq(L.maxTile(aliveMerge.grid), 128, 'maxTile 正确');
}

/* ---- 随机对局不变量 ---- */
for (let seed = 1; seed <= 5; seed++) {
  const rng = seeded(seed * 31337);
  let s = L.newGame(rng);
  let invariant = true;
  let steps = 0;
  while (!L.isGameOver(s) && steps < 5000) {
    const dir = L.DIRS[Math.floor(rng() * 4)];
    const r = L.move(s, dir);
    if (!r.moved) continue;
    s = L.spawnRandom(r.state, rng);
    steps++;
    for (const v of s.grid) {
      if (v !== 0 && (v & (v - 1)) !== 0) invariant = false; // 必须是 2 的幂
    }
    if (s.score < 0) invariant = false;
  }
  ok(invariant, '随机对局 seed=' + seed + ' 块值恒为 2 的幂');
  ok(L.isGameOver(s), '随机对局 seed=' + seed + ' 最终结束（' + steps + ' 步，最高 ' + L.maxTile(s.grid) + '）');
}

if (failures > 0) {
  console.error('FAILED: ' + failures + ' / ' + count + ' 个用例失败');
  process.exit(1);
}
console.log('PASS ' + count + ' 个用例全部通过');
