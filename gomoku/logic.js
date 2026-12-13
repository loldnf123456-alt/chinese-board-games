'use strict';
/*
 * 五子棋（Gomoku）纯规则 + AI 逻辑，浏览器与 Node 通用，零依赖。
 *
 * 棋盘 15×15，黑先。board 为长度 225 的数组，0 空 / 1 黑 / 2 白，
 * 下标 = y * 15 + x。任一方向连成五子（含长连）即胜，棋盘下满判和。
 * 无禁手规则（休闲玩法）。
 *
 * AI：对每个候选点（已有棋子两格范围内的空点）按四方向棋型打分，
 * 进攻分 + 防守分（防守略打折，优先自己成棋），取最高分；
 * 能成五必成五，对手成五必堵。
 */

var SIZE = 15;
var EMPTY = 0;
var BLACK = 1;
var WHITE = 2;
var DIRECTIONS = [[1, 0], [0, 1], [1, 1], [1, -1]];

function idx(x, y) { return y * SIZE + x; }
function inBoard(x, y) { return x >= 0 && x < SIZE && y >= 0 && y < SIZE; }
function opponent(color) { return color === BLACK ? WHITE : BLACK; }

function createInitialState() {
  return {
    board: new Array(SIZE * SIZE).fill(EMPTY),
    turn: BLACK,
    winner: null,        // BLACK / WHITE / 'draw' / null
    winLine: null,       // 获胜五子坐标 [{x,y}...]
    lastMove: null,
    moveCount: 0
  };
}

function cloneState(state) {
  return {
    board: state.board.slice(),
    turn: state.turn,
    winner: state.winner,
    winLine: state.winLine ? state.winLine.slice() : null,
    lastMove: state.lastMove ? { x: state.lastMove.x, y: state.lastMove.y } : null,
    moveCount: state.moveCount
  };
}

function isLegalMove(state, x, y) {
  return !state.winner && inBoard(x, y) && state.board[idx(x, y)] === EMPTY;
}

/* 以 (x,y) 为中心沿 (dx,dy) 数 color 的连续子，返回坐标数组 */
function lineThrough(board, x, y, dx, dy, color) {
  var cells = [{ x: x, y: y }];
  var i, nx, ny;
  for (i = 1; i < SIZE; i++) {
    nx = x + dx * i; ny = y + dy * i;
    if (!inBoard(nx, ny) || board[idx(nx, ny)] !== color) break;
    cells.push({ x: nx, y: ny });
  }
  for (i = 1; i < SIZE; i++) {
    nx = x - dx * i; ny = y - dy * i;
    if (!inBoard(nx, ny) || board[idx(nx, ny)] !== color) break;
    cells.unshift({ x: nx, y: ny });
  }
  return cells;
}

/* 检查 (x,y) 处的子是否已连五，返回获胜坐标数组或 null */
function winningLineAt(board, x, y) {
  var color = board[idx(x, y)];
  if (color === EMPTY) return null;
  for (var d = 0; d < DIRECTIONS.length; d++) {
    var cells = lineThrough(board, x, y, DIRECTIONS[d][0], DIRECTIONS[d][1], color);
    if (cells.length >= 5) return cells;
  }
  return null;
}

function applyMove(state, x, y) {
  if (!isLegalMove(state, x, y)) return null;
  var next = cloneState(state);
  var color = state.turn;
  next.board[idx(x, y)] = color;
  next.lastMove = { x: x, y: y };
  next.moveCount = state.moveCount + 1;
  var line = winningLineAt(next.board, x, y);
  if (line) {
    next.winner = color;
    next.winLine = line;
  } else if (next.moveCount >= SIZE * SIZE) {
    next.winner = 'draw';
  }
  next.turn = opponent(color);
  return next;
}

/* ---- AI ---- */

/* 棋型分：count 为落子后该方向连续子数，openEnds 为两端空位数(0/1/2) */
function patternScore(count, openEnds) {
  if (count >= 5) return 10000000;
  if (count === 4) return openEnds === 2 ? 1000000 : openEnds === 1 ? 100000 : 0;
  if (count === 3) return openEnds === 2 ? 50000 : openEnds === 1 ? 5000 : 0;
  if (count === 2) return openEnds === 2 ? 2000 : openEnds === 1 ? 200 : 0;
  if (count === 1) return openEnds === 2 ? 100 : openEnds === 1 ? 10 : 0;
  return 0;
}

/* 假设 color 落在空点 (x,y)，该点四方向棋型分之和（双三/双四自然叠加） */
function evaluatePoint(board, x, y, color) {
  var total = 0;
  for (var d = 0; d < DIRECTIONS.length; d++) {
    var dx = DIRECTIONS[d][0], dy = DIRECTIONS[d][1];
    var count = 1, openEnds = 0, i, nx, ny;
    for (i = 1; i < SIZE; i++) {
      nx = x + dx * i; ny = y + dy * i;
      if (!inBoard(nx, ny)) break;
      if (board[idx(nx, ny)] === color) count++;
      else { if (board[idx(nx, ny)] === EMPTY) openEnds++; break; }
    }
    for (i = 1; i < SIZE; i++) {
      nx = x - dx * i; ny = y - dy * i;
      if (!inBoard(nx, ny)) break;
      if (board[idx(nx, ny)] === color) count++;
      else { if (board[idx(nx, ny)] === EMPTY) openEnds++; break; }
    }
    total += patternScore(count, openEnds);
  }
  return total;
}

function candidatePoints(board) {
  var seen = {};
  var points = [];
  var any = false;
  for (var y = 0; y < SIZE; y++) {
    for (var x = 0; x < SIZE; x++) {
      if (board[idx(x, y)] === EMPTY) continue;
      any = true;
      for (var dy = -2; dy <= 2; dy++) {
        for (var dx = -2; dx <= 2; dx++) {
          var nx = x + dx, ny = y + dy;
          if (!inBoard(nx, ny) || board[idx(nx, ny)] !== EMPTY) continue;
          var k = idx(nx, ny);
          if (!seen[k]) { seen[k] = true; points.push({ x: nx, y: ny }); }
        }
      }
    }
  }
  if (!any) return [{ x: 7, y: 7 }];
  return points;
}

/*
 * AI 选点：进攻分 + 防守分×0.9 + 轻微中心偏好。
 * 成五（进攻 1000 万）必选；堵对手成五（防守同级）次之。
 */
function chooseAiMove(state, color) {
  if (state.winner) return null;
  var foe = opponent(color);
  var candidates = candidatePoints(state.board);
  var best = null, bestScore = -Infinity;
  for (var i = 0; i < candidates.length; i++) {
    var p = candidates[i];
    var attack = evaluatePoint(state.board, p.x, p.y, color);
    var defend = evaluatePoint(state.board, p.x, p.y, foe);
    var centerBonus = 14 - (Math.abs(p.x - 7) + Math.abs(p.y - 7));
    var score = attack + defend * 0.9 + centerBonus;
    if (score > bestScore) { bestScore = score; best = p; }
  }
  return best;
}

var api = {
  SIZE: SIZE,
  EMPTY: EMPTY,
  BLACK: BLACK,
  WHITE: WHITE,
  idx: idx,
  inBoard: inBoard,
  opponent: opponent,
  createInitialState: createInitialState,
  isLegalMove: isLegalMove,
  applyMove: applyMove,
  winningLineAt: winningLineAt,
  evaluatePoint: evaluatePoint,
  candidatePoints: candidatePoints,
  chooseAiMove: chooseAiMove
};

if (typeof module !== 'undefined' && module.exports) {
  module.exports = api;
}
if (typeof window !== 'undefined') {
  window.GomokuLogic = api;
}
