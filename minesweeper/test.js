'use strict';
/* 扫雷 logic.js 单元测试：node test.js */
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
function cell(s, x, y) { return s.cells[L.idx(s, x, y)]; }
function mineCount(s) { return s.cells.filter(c => c.mine).length; }

/* ---- 难度配置 ---- */
eq(L.LEVELS.beginner.w + 'x' + L.LEVELS.beginner.h + '/' + L.LEVELS.beginner.mines, '9x9/10', '初级 9×9/10');
eq(L.LEVELS.intermediate.w + 'x' + L.LEVELS.intermediate.h + '/' + L.LEVELS.intermediate.mines, '16x16/40', '中级 16×16/40');
eq(L.LEVELS.expert.w + 'x' + L.LEVELS.expert.h + '/' + L.LEVELS.expert.mines, '30x16/99', '高级 30×16/99');
{
  const s = L.createGame('beginner');
  eq(s.cells.length, 81, '初级 81 格');
  eq(s.status, 'ready', '初始 ready（未布雷）');
  eq(mineCount(s), 0, '首击前无雷');
  eq(L.minesLeft(s), 10, '剩余雷数显示 10');
}

/* ---- 首击安全 + 雷数 + 数字一致性 ---- */
for (const [level, total] of [['beginner', 10], ['intermediate', 40], ['expert', 99]]) {
  for (let seed = 1; seed <= 5; seed++) {
    const rng = seeded(seed * 104729);
    let s = L.createGame(level);
    const cx = Math.floor(s.w / 2), cy = Math.floor(s.h / 2);
    s = L.reveal(s, cx, cy, rng);
    eq(mineCount(s), total, level + ' seed=' + seed + ' 雷数精确');
    ok(!cell(s, cx, cy).mine, level + ' seed=' + seed + ' 首击格无雷');
    ok(L.neighbors(s, cx, cy).every(p => !cell(s, p.x, p.y).mine),
       level + ' seed=' + seed + ' 首击八邻域无雷');
    eq(cell(s, cx, cy).count, 0, level + ' seed=' + seed + ' 首击格数字为 0');
    ok(s.revealedCount > 1, level + ' seed=' + seed + ' 首击洪泛展开一片');
    eq(s.status, 'playing', level + ' seed=' + seed + ' 进入 playing');
  }
}
{
  // 角落首击同样安全
  const s = L.reveal(L.createGame('beginner'), 0, 0, seeded(7));
  ok(!cell(s, 0, 0).mine && !cell(s, 1, 0).mine && !cell(s, 0, 1).mine && !cell(s, 1, 1).mine,
     '角落首击邻域无雷');
  eq(mineCount(s), 10, '角落首击雷数仍精确');
}
{
  // 每格数字 = 周围真实雷数
  const s = L.reveal(L.createGame('intermediate'), 8, 8, seeded(31337));
  let consistent = true;
  for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) {
    const real = L.neighbors(s, x, y).filter(p => cell(s, p.x, p.y).mine).length;
    if (cell(s, x, y).count !== real) consistent = false;
  }
  ok(consistent, '全部格子数字与周围雷数一致');
  // 已揭开格必非雷，revealedCount 与实际一致
  ok(s.cells.every(c => !c.revealed || !c.mine), '已揭开格无雷');
  eq(s.revealedCount, s.cells.filter(c => c.revealed).length, 'revealedCount 一致');
}

/* ---- 旗子 ---- */
{
  let s = L.createGame('beginner');
  s = L.toggleFlag(s, 0, 0);
  ok(cell(s, 0, 0).flagged, '插旗');
  eq(L.minesLeft(s), 9, '插旗后剩余雷数 -1');
  const before = s.revealedCount;
  s = L.reveal(s, 0, 0, seeded(1));
  eq(s.revealedCount, before, '旗子格揭不开');
  eq(s.status, 'ready', '揭旗子格不触发布雷');
  s = L.toggleFlag(s, 0, 0);
  ok(!cell(s, 0, 0).flagged, '拔旗');
  eq(L.minesLeft(s), 10, '拔旗后剩余雷数恢复');

  let s2 = L.reveal(L.createGame('beginner'), 4, 4, seeded(5));
  const opened = s2.cells.findIndex(c => c.revealed);
  const ox = opened % s2.w, oy = Math.floor(opened / s2.w);
  s2 = L.toggleFlag(s2, ox, oy);
  ok(!cell(s2, ox, oy).flagged, '已揭开格不能插旗');
}

/* ---- 踩雷判负 ---- */
{
  let s = L.reveal(L.createGame('beginner'), 4, 4, seeded(99));
  const mi = s.cells.findIndex(c => c.mine && !c.flagged);
  const mx = mi % s.w, my = Math.floor(mi / s.w);
  s = L.reveal(s, mx, my);
  eq(s.status, 'lost', '踩雷判负');
  ok(cell(s, mx, my).exploded, '踩中格标记 exploded');
  ok(s.cells.every(c => !c.mine || c.revealed), '判负后所有雷亮出');
  const after = L.reveal(s, 0, 0);
  eq(after.status, 'lost', '终局后操作无效');
  eq(L.toggleFlag(s, 0, 0).flagsUsed, s.flagsUsed, '终局后不能插旗');
}

/* ---- 胜利判定（小棋盘） ---- */
{
  // 3×3/1 雷，首击角落安全区 4 格，雷只能在远端
  let s = L.createGame({ w: 3, h: 3, mines: 1 });
  s = L.reveal(s, 0, 0, seeded(3));
  eq(mineCount(s), 1, '小棋盘雷数 1');
  // 揭开所有非雷格
  for (let y = 0; y < 3; y++) for (let x = 0; x < 3; x++) {
    if (!cell(s, x, y).mine && !cell(s, x, y).revealed) s = L.reveal(s, x, y);
  }
  eq(s.status, 'won', '揭开全部非雷格判胜');
  eq(s.flagsUsed, 1, '胜利自动给雷插旗');
  eq(L.minesLeft(s), 0, '胜利后剩余雷数 0');
}

/* ---- chord ---- */
{
  // 5×5/3 雷：首击中心，找一个数字格，正确插旗后 chord 展开
  let s = L.reveal(L.createGame({ w: 5, h: 5, mines: 3 }), 2, 2, seeded(2024));
  // 找已揭开且 count>0、周围有未揭开非雷格的格子
  let target = null;
  for (let y = 0; y < 5 && !target; y++) for (let x = 0; x < 5; x++) {
    const c = cell(s, x, y);
    if (c.revealed && c.count > 0 &&
        L.neighbors(s, x, y).some(p => !cell(s, p.x, p.y).revealed && !cell(s, p.x, p.y).mine)) {
      target = { x, y };
      break;
    }
  }
  ok(!!target, '找到可 chord 的数字格');
  if (target) {
    // 旗数不足时 chord 无效
    const beforeCount = s.revealedCount;
    eq(L.chord(s, target.x, target.y).revealedCount, beforeCount, '旗数不足 chord 无效');
    // 给周围所有雷插旗
    L.neighbors(s, target.x, target.y).forEach(p => {
      if (cell(s, p.x, p.y).mine) s = L.toggleFlag(s, p.x, p.y);
    });
    const after = L.chord(s, target.x, target.y);
    ok(after.revealedCount > beforeCount, '旗数正确 chord 展开邻格');
    ok(after.status === 'playing' || after.status === 'won', '正确 chord 不踩雷');
  }
}
{
  // chord 插错旗会踩雷
  let s = L.reveal(L.createGame({ w: 5, h: 5, mines: 3 }), 2, 2, seeded(2024));
  let target = null;
  for (let y = 0; y < 5 && !target; y++) for (let x = 0; x < 5; x++) {
    const c = cell(s, x, y);
    if (c.revealed && c.count > 0 &&
        L.neighbors(s, x, y).some(p => cell(s, p.x, p.y).mine) &&
        L.neighbors(s, x, y).some(p => !cell(s, p.x, p.y).revealed && !cell(s, p.x, p.y).mine)) {
      target = { x, y };
      break;
    }
  }
  ok(!!target, '找到可误 chord 的数字格');
  if (target) {
    // 把旗插在非雷格上凑数
    let need = cell(s, target.x, target.y).count;
    for (const p of L.neighbors(s, target.x, target.y)) {
      if (need === 0) break;
      if (!cell(s, p.x, p.y).revealed && !cell(s, p.x, p.y).mine) {
        s = L.toggleFlag(s, p.x, p.y);
        need--;
      }
    }
    if (need === 0) {
      eq(L.chord(s, target.x, target.y).status, 'lost', '插错旗 chord 踩雷判负');
    } else {
      ok(true, '非雷空格不足凑数，跳过误 chord 断言');
    }
  }
}

/* ---- 边界与不变性 ---- */
{
  let s = L.createGame('beginner');
  eq(L.reveal(s, -1, 0).status, 'ready', '盘外揭开无效');
  eq(L.reveal(s, 9, 0).status, 'ready', '盘外揭开无效（右）');
  eq(L.toggleFlag(s, 0, 99).flagsUsed, 0, '盘外插旗无效');
  const orig = L.createGame('beginner');
  L.reveal(orig, 4, 4, seeded(1));
  eq(orig.status, 'ready', 'reveal 不改原 state');
}
{
  // 随机乱点：状态机自洽，最终必胜或负
  for (let seed = 1; seed <= 5; seed++) {
    const rng = seeded(seed * 555);
    let s = L.reveal(L.createGame('beginner'), 4, 4, rng);
    let guard = 0;
    while (s.status === 'playing' && guard++ < 500) {
      const x = Math.floor(rng() * s.w), y = Math.floor(rng() * s.h);
      s = rng() < 0.2 ? L.toggleFlag(s, x, y) : L.reveal(s, x, y);
    }
    ok(s.status === 'won' || s.status === 'lost', '随机对局 seed=' + seed + ' 有结果（' + s.status + '）');
    eq(s.revealedCount, s.cells.filter(c => c.revealed && !c.mine).length,
       '随机对局 seed=' + seed + ' revealedCount 只数非雷格');
  }
}

if (failures > 0) {
  console.error('FAILED: ' + failures + ' / ' + count + ' 个用例失败');
  process.exit(1);
}
console.log('PASS ' + count + ' 个用例全部通过');
