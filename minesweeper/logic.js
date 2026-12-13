'use strict';
/*
 * 扫雷（Minesweeper）纯逻辑，浏览器与 Node 通用，零依赖。
 *
 * 难度：初级 9×9/10 雷，中级 16×16/40 雷，高级 30×16/99 雷（宽×高）。
 * 首击安全：雷在第一次揭开时才布，且首击格及其八邻域无雷，
 * 保证第一下至少打开一片。揭开空格（周围 0 雷）自动洪泛展开。
 * 旗子格不能揭开；chord（双击已揭开数字格）当周围旗数等于数字时
 * 揭开其余邻格。全部非雷格揭开判胜，踩雷判负并亮出所有雷。
 */

var LEVELS = {
  beginner: { name: '初级', w: 9, h: 9, mines: 10 },
  intermediate: { name: '中级', w: 16, h: 16, mines: 40 },
  expert: { name: '高级', w: 30, h: 16, mines: 99 }
};

function idx(state, x, y) { return y * state.w + x; }
function inBoard(state, x, y) { return x >= 0 && x < state.w && y >= 0 && y < state.h; }

function neighbors(state, x, y) {
  var out = [];
  for (var dy = -1; dy <= 1; dy++) {
    for (var dx = -1; dx <= 1; dx++) {
      if (dx === 0 && dy === 0) continue;
      var nx = x + dx, ny = y + dy;
      if (inBoard(state, nx, ny)) out.push({ x: nx, y: ny });
    }
  }
  return out;
}

/* config: LEVELS 的键，或 {w,h,mines} 自定义（测试用） */
function createGame(config) {
  var c = typeof config === 'string' ? LEVELS[config] : config;
  var cells = [];
  for (var i = 0; i < c.w * c.h; i++) {
    cells.push({ mine: false, revealed: false, flagged: false, count: 0, exploded: false });
  }
  return {
    w: c.w, h: c.h, mineTotal: c.mines,
    cells: cells,
    status: 'ready',       // ready（未首击）/ playing / won / lost
    flagsUsed: 0,
    revealedCount: 0,
    startedAt: null
  };
}

function cloneGame(state) {
  return {
    w: state.w, h: state.h, mineTotal: state.mineTotal,
    cells: state.cells.map(function (c) {
      return { mine: c.mine, revealed: c.revealed, flagged: c.flagged, count: c.count, exploded: c.exploded };
    }),
    status: state.status,
    flagsUsed: state.flagsUsed,
    revealedCount: state.revealedCount,
    startedAt: state.startedAt
  };
}

/* 首击布雷：避开 (safeX,safeY) 及其八邻域；雷数超出可布格时尽量布满 */
function placeMines(state, safeX, safeY, rng) {
  rng = rng || Math.random;
  var safe = {};
  safe[idx(state, safeX, safeY)] = true;
  neighbors(state, safeX, safeY).forEach(function (p) { safe[idx(state, p.x, p.y)] = true; });
  var pool = [];
  for (var i = 0; i < state.cells.length; i++) if (!safe[i]) pool.push(i);
  // Fisher-Yates 洗牌取前 mineTotal 个
  for (var j = pool.length - 1; j > 0; j--) {
    var k = Math.floor(rng() * (j + 1));
    var tmp = pool[j]; pool[j] = pool[k]; pool[k] = tmp;
  }
  var n = Math.min(state.mineTotal, pool.length);
  for (var m = 0; m < n; m++) state.cells[pool[m]].mine = true;
  state.mineTotal = n;
  // 计算每格周围雷数
  for (var y = 0; y < state.h; y++) {
    for (var x = 0; x < state.w; x++) {
      var cell = state.cells[idx(state, x, y)];
      cell.count = neighbors(state, x, y).filter(function (p) {
        return state.cells[idx(state, p.x, p.y)].mine;
      }).length;
    }
  }
}

function checkWin(state) {
  if (state.status === 'playing' &&
      state.revealedCount === state.w * state.h - state.mineTotal) {
    state.status = 'won';
    // 胜利时自动把剩余雷插旗
    state.cells.forEach(function (c) {
      if (c.mine && !c.flagged) { c.flagged = true; state.flagsUsed++; }
    });
  }
}

function revealCell(state, x, y) {
  var cell = state.cells[idx(state, x, y)];
  if (cell.revealed || cell.flagged) return;
  cell.revealed = true;
  state.revealedCount++;
  if (cell.count === 0 && !cell.mine) {
    neighbors(state, x, y).forEach(function (p) { revealCell(state, p.x, p.y); });
  }
}

function lose(state, x, y) {
  state.status = 'lost';
  state.cells[idx(state, x, y)].exploded = true;
  state.cells.forEach(function (c) { if (c.mine) c.revealed = true; });
}

/* 揭开一格，返回新 state（不改原 state）；非法操作返回原样副本 */
function reveal(state, x, y, rng) {
  var next = cloneGame(state);
  if (next.status === 'won' || next.status === 'lost') return next;
  if (!inBoard(next, x, y)) return next;
  var cell = next.cells[idx(next, x, y)];
  if (cell.revealed || cell.flagged) return next;
  if (next.status === 'ready') {
    placeMines(next, x, y, rng);
    next.status = 'playing';
    next.startedAt = Date.now();
  }
  if (cell.mine) {
    lose(next, x, y);
    return next;
  }
  revealCell(next, x, y);
  checkWin(next);
  return next;
}

/* 插旗/拔旗（已揭开格与终局不可操作） */
function toggleFlag(state, x, y) {
  var next = cloneGame(state);
  if (next.status === 'won' || next.status === 'lost') return next;
  if (!inBoard(next, x, y)) return next;
  var cell = next.cells[idx(next, x, y)];
  if (cell.revealed) return next;
  cell.flagged = !cell.flagged;
  next.flagsUsed += cell.flagged ? 1 : -1;
  return next;
}

/* chord：对已揭开数字格，若周围旗数 == 数字，揭开其余未插旗邻格 */
function chord(state, x, y, rng) {
  var next = cloneGame(state);
  if (next.status !== 'playing' || !inBoard(next, x, y)) return next;
  var cell = next.cells[idx(next, x, y)];
  if (!cell.revealed || cell.count === 0) return next;
  var ns = neighbors(next, x, y);
  var flags = ns.filter(function (p) { return next.cells[idx(next, p.x, p.y)].flagged; }).length;
  if (flags !== cell.count) return next;
  for (var i = 0; i < ns.length; i++) {
    var p = ns[i];
    var c = next.cells[idx(next, p.x, p.y)];
    if (c.revealed || c.flagged) continue;
    if (c.mine) { lose(next, p.x, p.y); return next; }
    revealCell(next, p.x, p.y);
  }
  checkWin(next);
  return next;
}

function minesLeft(state) { return state.mineTotal - state.flagsUsed; }

var api = {
  LEVELS: LEVELS,
  idx: idx,
  inBoard: inBoard,
  neighbors: neighbors,
  createGame: createGame,
  reveal: reveal,
  toggleFlag: toggleFlag,
  chord: chord,
  minesLeft: minesLeft
};

if (typeof module !== 'undefined' && module.exports) {
  module.exports = api;
}
if (typeof window !== 'undefined') {
  window.MinesweeperLogic = api;
}
