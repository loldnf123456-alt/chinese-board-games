'use strict';
/*
 * 中国跳棋（Chinese Checkers / Halma 星形棋盘）纯规则 + AI 逻辑
 * 浏览器与 Node 通用，零依赖。
 *
 * 坐标：立方坐标 (a, b, c)，恒有 a + b + c = 0。
 * 棋盘：至少两个坐标落在 [-4, 4] 内的格点，共 121 个，
 *       即中央六边形（边长 5 格）+ 六个三角营地（每营 10 格）。
 * 玩家营地在下方：c <= -5；电脑营地在上方：c >= 5。双方互为目标营地。
 * 六个相邻方向是 (1,-1,0) 的六种排列。
 */

var DIRECTIONS = [
  [1, -1, 0], [1, 0, -1], [0, 1, -1],
  [-1, 1, 0], [-1, 0, 1], [0, -1, 1]
];

function keyOf(a, b, c) { return a + ',' + b + ',' + c; }
function parseKey(k) {
  var p = k.split(',');
  return { a: +p[0], b: +p[1], c: +p[2] };
}

var BOARD_CELLS = [];
var CELL_SET = {};
(function buildBoard() {
  for (var a = -8; a <= 8; a++) {
    for (var b = -8; b <= 8; b++) {
      var c = -a - b;
      var inside = 0;
      if (Math.abs(a) <= 4) inside++;
      if (Math.abs(b) <= 4) inside++;
      if (Math.abs(c) <= 4) inside++;
      if (inside >= 2) {
        var k = keyOf(a, b, c);
        BOARD_CELLS.push({ a: a, b: b, c: c, key: k });
        CELL_SET[k] = true;
      }
    }
  }
})();

function isOnBoard(k) { return !!CELL_SET[k]; }

// 六个营地：以超出 [-4,4] 的坐标区分；player 在下 (c<=-5)，ai 在上 (c>=5)
function campOf(k) {
  var p = parseKey(k);
  if (p.c <= -5) return 'player';
  if (p.c >= 5) return 'ai';
  if (p.a <= -5) return 'leftTop';
  if (p.a >= 5) return 'rightBottom';
  if (p.b <= -5) return 'rightTop';
  if (p.b >= 5) return 'leftBottom';
  return null; // 中央六边形
}

var PLAYER_CAMP = BOARD_CELLS.filter(function (c) { return c.c <= -5; }).map(function (c) { return c.key; });
var AI_CAMP = BOARD_CELLS.filter(function (c) { return c.c >= 5; }).map(function (c) { return c.key; });
var CAMPS = { player: PLAYER_CAMP, ai: AI_CAMP };
var TARGET_CAMP = { player: AI_CAMP, ai: PLAYER_CAMP };
// 目标营地的尖端（推进方向的终点），用于距离评估
var TARGET_APEX = { player: keyOf(-4, -4, 8), ai: keyOf(4, 4, -8) };
var OPPONENT = { player: 'ai', ai: 'player' };

function createInitialState() {
  return {
    pieces: {
      player: PLAYER_CAMP.slice(),
      ai: AI_CAMP.slice()
    },
    turn: 'player',
    winner: null,
    moveCount: 0
  };
}

function cloneState(state) {
  return {
    pieces: {
      player: state.pieces.player.slice(),
      ai: state.pieces.ai.slice()
    },
    turn: state.turn,
    winner: state.winner || null,
    moveCount: state.moveCount || 0
  };
}

function occupancy(state) {
  var occ = {};
  ['player', 'ai'].forEach(function (side) {
    state.pieces[side].forEach(function (k) { occ[k] = side; });
  });
  return occ;
}

function hexDistance(k1, k2) {
  var p = parseKey(k1), q = parseKey(k2);
  return (Math.abs(p.a - q.a) + Math.abs(p.b - q.b) + Math.abs(p.c - q.c)) / 2;
}

/*
 * 连跳 DFS：从 start 出发，沿六个方向跳过相邻棋子落入其后空格，可连续跳、方向可变。
 * occ 为占用表（移动中的棋子已从中移除）；visited 为已落过/出发的格点集合（不可重落）。
 * 返回所有可达落点，每个落点带一条路径 path（不含起点，含终点）。
 */
function jumpDestinations(occ, start, visited) {
  var results = [];
  var seen = {};
  visited.forEach(function (k) { seen[k] = true; });

  function dfs(current, path) {
    var p = parseKey(current);
    for (var i = 0; i < DIRECTIONS.length; i++) {
      var d = DIRECTIONS[i];
      var mid = keyOf(p.a + d[0], p.b + d[1], p.c + d[2]);
      var land = keyOf(p.a + 2 * d[0], p.b + 2 * d[1], p.c + 2 * d[2]);
      if (!isOnBoard(land)) continue;          // 不能跳出棋盘
      if (!occ[mid]) continue;                 // 中间必须有棋子可借力
      if (occ[land]) continue;                 // 落点必须为空
      if (seen[land]) continue;                // 本回合不可重复落同一格
      seen[land] = true;
      var newPath = path.concat([land]);
      results.push({ to: land, path: newPath, jumps: newPath.length });
      dfs(land, newPath);
    }
  }
  dfs(start, []);
  return results;
}

/*
 * 某枚棋子的全部合法走法：
 *  - 相邻空格移动一格（step）
 *  - 连跳到任一可达落点（jump，path 为完整跳跃路径）
 * 两者不可在同一回合混用（规则本身如此生成）。
 */
function getMovesForPiece(state, side, from) {
  if (state.pieces[side].indexOf(from) < 0) return [];
  var occ = occupancy(state);
  delete occ[from]; // 移动中的棋子原位视为空
  var moves = [];
  var p = parseKey(from);
  for (var i = 0; i < DIRECTIONS.length; i++) {
    var d = DIRECTIONS[i];
    var nb = keyOf(p.a + d[0], p.b + d[1], p.c + d[2]);
    if (isOnBoard(nb) && !occ[nb]) {
      moves.push({ side: side, from: from, to: nb, path: [nb], type: 'step', jumps: 0 });
    }
  }
  jumpDestinations(occ, from, [from]).forEach(function (r) {
    moves.push({ side: side, from: from, to: r.to, path: r.path, type: 'jump', jumps: r.jumps });
  });
  return moves;
}

function getAllMoves(state, side) {
  var moves = [];
  state.pieces[side].forEach(function (from) {
    getMovesForPiece(state, side, from).forEach(function (m) { moves.push(m); });
  });
  return moves;
}

/*
 * 连跳中途的续跳：棋子已停在 current（state 中该子已在 current），
 * visited 含出发点与已落过的格点。返回从 current 继续连跳的全部可达落点。
 */
function getJumpContinuations(state, side, current, visited) {
  if (state.pieces[side].indexOf(current) < 0) return [];
  var occ = occupancy(state);
  delete occ[current];
  return jumpDestinations(occ, current, visited.concat([current])).map(function (r) {
    return { side: side, from: current, to: r.to, path: r.path, type: 'jump', jumps: r.jumps };
  });
}

function countInTarget(state, side) {
  var target = {};
  TARGET_CAMP[side].forEach(function (k) { target[k] = true; });
  return state.pieces[side].filter(function (k) { return target[k]; }).length;
}

function isWin(state, side) {
  return countInTarget(state, side) === 10;
}

function checkWinner(state) {
  if (isWin(state, 'player')) return 'player';
  if (isWin(state, 'ai')) return 'ai';
  return null;
}

function isLegalMove(state, move) {
  if (!move || state.winner) return false;
  var legal = getMovesForPiece(state, move.side, move.from);
  return legal.some(function (m) { return m.to === move.to; });
}

/* 应用一步完整走法（step 或一整段连跳），返回新状态并换边、判胜。非法走法抛错。 */
function applyMove(state, move) {
  if (!isLegalMove(state, move)) {
    throw new Error('非法走法: ' + JSON.stringify(move));
  }
  var next = cloneState(state);
  var idx = next.pieces[move.side].indexOf(move.from);
  next.pieces[move.side][idx] = move.to;
  next.moveCount = (state.moveCount || 0) + 1;
  next.winner = checkWinner(next);
  next.turn = next.winner ? move.side : OPPONENT[move.side];
  return next;
}

/*
 * 应用连跳的一段（界面中途停下/继续时用）：只挪子，不换边、不判胜。
 * 调用方负责保证该段是 getMovesForPiece / getJumpContinuations 给出的合法落点。
 */
function applyPartialMove(state, side, from, to) {
  var next = cloneState(state);
  var idx = next.pieces[side].indexOf(from);
  if (idx < 0) throw new Error('该位置没有己方棋子: ' + from);
  next.pieces[side][idx] = to;
  return next;
}

function boardHash(state) {
  return state.pieces.player.slice().sort().join('|') + '#' +
         state.pieces.ai.slice().sort().join('|') + '#' + state.turn;
}

/* 到目标营地尖端的距离和（越小越接近胜利） */
function sumDistanceToTarget(state, side) {
  var apex = TARGET_APEX[side];
  return state.pieces[side].reduce(function (s, k) { return s + hexDistance(k, apex); }, 0);
}

/*
 * 局面评估（对 side 而言，越大越好）：
 *  - 到目标尖端的距离：线性项 + 平方项（平方项更重视把落后的子带上来，
 *    且 10 子恰好占满目标营地时取最小，不会把子堆在营地外）；
 *  - 已进入目标营地的子额外奖励，避免进营后又退出；
 *  - 还留在自家营地的子惩罚，鼓励全军出营；
 *  - 贴近中轴（a≈b）小奖励，减少贴边绕路；
 *  - 与友军相邻（可互相借力搭桥）小奖励。
 */
function evaluate(state, side) {
  var apex = TARGET_APEX[side];
  var target = {};
  TARGET_CAMP[side].forEach(function (k) { target[k] = true; });
  var home = {};
  CAMPS[side].forEach(function (k) { home[k] = true; });
  var mine = {};
  state.pieces[side].forEach(function (k) { mine[k] = true; });

  var score = 0;
  state.pieces[side].forEach(function (k) {
    var d = hexDistance(k, apex);
    score -= d * 10 + d * d * 0.6;
    if (target[k]) score += 18;
    if (home[k]) score -= 6;
    var p = parseKey(k);
    score -= Math.abs(p.a - p.b) * 0.4;
    // 友军相邻 = 潜在跳板
    for (var i = 0; i < DIRECTIONS.length; i++) {
      var dir = DIRECTIONS[i];
      if (mine[keyOf(p.a + dir[0], p.b + dir[1], p.c + dir[2])]) score += 0.35;
    }
  });
  return score;
}

/*
 * AI 选步：枚举全部合法走法，贪心取评估最高者。
 *  - 连跳步数与纵深推进给额外小奖励（鼓励借力远跳）；
 *  - 造成近期重复局面的走法重罚，避免原地打转死循环；
 *  - 加少量随机扰动，同一局面不总是同一手。
 * options: { rng: () => [0,1), history: Set/Array of boardHash, randomness: number }
 */
function chooseAiMove(state, side, options) {
  options = options || {};
  var rng = options.rng || Math.random;
  var randomness = options.randomness != null ? options.randomness : 1.2;
  var history = {};
  if (options.history) {
    options.history.forEach(function (h) { history[h] = true; });
  }
  var moves = getAllMoves(state, side);
  if (!moves.length) return null;

  var best = null, bestScore = -Infinity;
  moves.forEach(function (move) {
    var next = cloneState(state);
    next.pieces[side][next.pieces[side].indexOf(move.from)] = move.to;
    next.turn = OPPONENT[side];
    var score = evaluate(next, side);
    // 推进方向：player 向 c 增大，ai 向 c 减小
    var dc = parseKey(move.to).c - parseKey(move.from).c;
    score += (side === 'player' ? dc : -dc) * 1.5;
    score += move.jumps * 2;
    if (history[boardHash(next)]) score -= 80;
    score += rng() * randomness;
    if (score > bestScore) { bestScore = score; best = move; }
  });
  return best;
}

/* 立方坐标 -> 平面坐标（三角格点阵，间距 1；玩家营地在下方） */
function cellToXY(k) {
  var p = parseKey(k);
  return { x: (p.a - p.b) * 0.5, y: (p.a + p.b) * (Math.sqrt(3) / 2) };
}

var api = {
  DIRECTIONS: DIRECTIONS,
  BOARD_CELLS: BOARD_CELLS,
  CELL_SET: CELL_SET,
  PLAYER_CAMP: PLAYER_CAMP,
  AI_CAMP: AI_CAMP,
  CAMPS: CAMPS,
  TARGET_CAMP: TARGET_CAMP,
  TARGET_APEX: TARGET_APEX,
  OPPONENT: OPPONENT,
  keyOf: keyOf,
  parseKey: parseKey,
  isOnBoard: isOnBoard,
  campOf: campOf,
  createInitialState: createInitialState,
  cloneState: cloneState,
  occupancy: occupancy,
  hexDistance: hexDistance,
  getMovesForPiece: getMovesForPiece,
  getAllMoves: getAllMoves,
  getJumpContinuations: getJumpContinuations,
  countInTarget: countInTarget,
  isWin: isWin,
  checkWinner: checkWinner,
  isLegalMove: isLegalMove,
  applyMove: applyMove,
  applyPartialMove: applyPartialMove,
  boardHash: boardHash,
  sumDistanceToTarget: sumDistanceToTarget,
  evaluate: evaluate,
  chooseAiMove: chooseAiMove,
  cellToXY: cellToXY
};

if (typeof module !== 'undefined' && module.exports) {
  module.exports = api;
}
if (typeof window !== 'undefined') {
  window.CheckersLogic = api;
}
