'use strict';
/*
 * 2048 纯逻辑，浏览器与 Node 通用，零依赖。
 *
 * 棋盘 4×4，grid 为长度 16 数组（0 空，其余为 2 的幂），下标 = y*4+x。
 * move 只做滑动合并、不生成新块；spawnRandom 单独生成（90% 出 2，10% 出 4），
 * 方便 UI 做动画与测试注入随机源。合并规则：同值相邻合并一次，
 * 一步内新合并出的块不能再合并（[2,2,4] 左滑得 [4,4] 而非 [8]）。
 */

var SIZE = 4;
var DIRS = ['left', 'right', 'up', 'down'];

function idx(x, y) { return y * SIZE + x; }

function emptyGrid() { return new Array(SIZE * SIZE).fill(0); }

function createState(grid, score) {
  return { grid: grid ? grid.slice() : emptyGrid(), score: score || 0 };
}

/* 一行向左滑动合并，返回 {row, gained, moved} */
function slideRow(row) {
  var tiles = row.filter(function (v) { return v !== 0; });
  var out = [];
  var gained = 0;
  for (var i = 0; i < tiles.length; i++) {
    if (i + 1 < tiles.length && tiles[i] === tiles[i + 1]) {
      var merged = tiles[i] * 2;
      out.push(merged);
      gained += merged;
      i++;
    } else {
      out.push(tiles[i]);
    }
  }
  while (out.length < SIZE) out.push(0);
  var moved = out.some(function (v, j) { return v !== row[j]; });
  return { row: out, gained: gained, moved: moved };
}

function getLine(grid, dir, i) {
  var line = [];
  for (var j = 0; j < SIZE; j++) {
    if (dir === 'left') line.push(grid[idx(j, i)]);
    else if (dir === 'right') line.push(grid[idx(SIZE - 1 - j, i)]);
    else if (dir === 'up') line.push(grid[idx(i, j)]);
    else line.push(grid[idx(i, SIZE - 1 - j)]); // down
  }
  return line;
}

function setLine(grid, dir, i, line) {
  for (var j = 0; j < SIZE; j++) {
    if (dir === 'left') grid[idx(j, i)] = line[j];
    else if (dir === 'right') grid[idx(SIZE - 1 - j, i)] = line[j];
    else if (dir === 'up') grid[idx(i, j)] = line[j];
    else grid[idx(i, SIZE - 1 - j)] = line[j];
  }
}

/* 滑动合并（不生成新块），返回 {state, moved, gained}，不改原 state */
function move(state, dir) {
  var grid = state.grid.slice();
  var gained = 0, moved = false;
  for (var i = 0; i < SIZE; i++) {
    var r = slideRow(getLine(grid, dir, i));
    setLine(grid, dir, i, r.row);
    gained += r.gained;
    if (r.moved) moved = true;
  }
  return {
    state: { grid: grid, score: state.score + gained },
    moved: moved,
    gained: gained
  };
}

function emptyCells(grid) {
  var cells = [];
  for (var i = 0; i < grid.length; i++) if (grid[i] === 0) cells.push(i);
  return cells;
}

/* 随机空位生成 2（90%）或 4（10%）；无空位返回原 state 副本 */
function spawnRandom(state, rng) {
  rng = rng || Math.random;
  var grid = state.grid.slice();
  var cells = emptyCells(grid);
  if (cells.length === 0) return { grid: grid, score: state.score };
  var at = cells[Math.floor(rng() * cells.length)];
  grid[at] = rng() < 0.9 ? 2 : 4;
  return { grid: grid, score: state.score };
}

function newGame(rng) {
  var s = createState();
  s = spawnRandom(s, rng);
  s = spawnRandom(s, rng);
  return s;
}

function maxTile(grid) {
  return grid.reduce(function (m, v) { return Math.max(m, v); }, 0);
}

function hasWon(state) { return maxTile(state.grid) >= 2048; }

function canMove(state) {
  if (emptyCells(state.grid).length > 0) return true;
  for (var y = 0; y < SIZE; y++) {
    for (var x = 0; x < SIZE; x++) {
      var v = state.grid[idx(x, y)];
      if (x + 1 < SIZE && state.grid[idx(x + 1, y)] === v) return true;
      if (y + 1 < SIZE && state.grid[idx(x, y + 1)] === v) return true;
    }
  }
  return false;
}

function isGameOver(state) { return !canMove(state); }

var api = {
  SIZE: SIZE,
  DIRS: DIRS,
  idx: idx,
  createState: createState,
  slideRow: slideRow,
  move: move,
  spawnRandom: spawnRandom,
  newGame: newGame,
  emptyCells: emptyCells,
  maxTile: maxTile,
  hasWon: hasWon,
  canMove: canMove,
  isGameOver: isGameOver
};

if (typeof module !== 'undefined' && module.exports) {
  module.exports = api;
}
if (typeof window !== 'undefined') {
  window.Game2048Logic = api;
}
