'use strict';
/*
 * 中国象棋规则 + AI（纯逻辑，浏览器与 Node 通用，零依赖）
 * 棋盘：9 列 (x:0..8) × 10 行 (y:0..9)
 *   y=0 黑方底线（顶部），y=9 红方底线（底部）；红方在下、先行。
 * 棋子：两字符字符串，首字符颜色 'r' 红 / 'b' 黑，
 *   次字符类型 K 将/帅 A 仕/士 B 相/象 N 马 R 车 C 炮 P 兵/卒；空位 null。
 * board 为 board[y][x] 二维数组。
 */

var RED = 'r';
var BLACK = 'b';

function opponent(color) { return color === RED ? BLACK : RED; }
function inBoard(x, y) { return x >= 0 && x < 9 && y >= 0 && y < 10; }
function colorOf(piece) { return piece ? piece[0] : null; }
function typeOf(piece) { return piece ? piece[1] : null; }

function emptyBoard() {
  var b = [];
  for (var y = 0; y < 10; y++) { var row = []; for (var x = 0; x < 9; x++) row.push(null); b.push(row); }
  return b;
}

function createInitialBoard() {
  var b = emptyBoard();
  var back = ['R', 'N', 'B', 'A', 'K', 'A', 'B', 'N', 'R'];
  for (var x = 0; x < 9; x++) {
    b[0][x] = 'b' + back[x];
    b[9][x] = 'r' + back[x];
  }
  b[2][1] = 'bC'; b[2][7] = 'bC';
  b[7][1] = 'rC'; b[7][7] = 'rC';
  [0, 2, 4, 6, 8].forEach(function (px) {
    b[3][px] = 'bP';
    b[6][px] = 'rP';
  });
  return b;
}

function cloneBoard(board) {
  return board.map(function (row) { return row.slice(); });
}

function findKing(board, color) {
  var target = color + 'K';
  for (var y = 0; y < 10; y++)
    for (var x = 0; x < 9; x++)
      if (board[y][x] === target) return { x: x, y: y };
  return null;
}

/* 将帅是否照面：同列且中间无子 */
function kingsFacing(board) {
  var rk = findKing(board, RED);
  var bk = findKing(board, BLACK);
  if (!rk || !bk) return false;
  if (rk.x !== bk.x) return false;
  var lo = Math.min(rk.y, bk.y), hi = Math.max(rk.y, bk.y);
  for (var y = lo + 1; y < hi; y++) if (board[y][rk.x]) return false;
  return true;
}

function inPalace(color, x, y) {
  if (x < 3 || x > 5) return false;
  return color === RED ? (y >= 7 && y <= 9) : (y >= 0 && y <= 2);
}

/* 是否已过河（红方 y<=4，黑方 y>=5） */
function crossedRiver(color, y) {
  return color === RED ? y <= 4 : y >= 5;
}

function makeMove(board, fx, fy, tx, ty) {
  return {
    from: { x: fx, y: fy },
    to: { x: tx, y: ty },
    piece: board[fy][fx],
    captured: board[ty][tx]
  };
}

/* 伪合法走法：符合棋子走法，但不检查走完后自己是否被将/照面 */
function generatePseudoMoves(board, color) {
  var moves = [];
  function tryAdd(fx, fy, tx, ty) {
    if (!inBoard(tx, ty)) return false;
    var target = board[ty][tx];
    if (target && colorOf(target) === color) return false;
    moves.push(makeMove(board, fx, fy, tx, ty));
    return !target; // 空位返回 true（滑行棋子可继续）
  }

  for (var y = 0; y < 10; y++) {
    for (var x = 0; x < 9; x++) {
      var piece = board[y][x];
      if (!piece || colorOf(piece) !== color) continue;
      var t = typeOf(piece);
      var dx, dy, i, nx, ny;

      if (t === 'K') {
        var kDirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
        for (i = 0; i < 4; i++) {
          nx = x + kDirs[i][0]; ny = y + kDirs[i][1];
          if (inPalace(color, nx, ny)) tryAdd(x, y, nx, ny);
        }
      } else if (t === 'A') {
        var aDirs = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
        for (i = 0; i < 4; i++) {
          nx = x + aDirs[i][0]; ny = y + aDirs[i][1];
          if (inPalace(color, nx, ny)) tryAdd(x, y, nx, ny);
        }
      } else if (t === 'B') {
        var bDirs = [[2, 2], [2, -2], [-2, 2], [-2, -2]];
        for (i = 0; i < 4; i++) {
          nx = x + bDirs[i][0]; ny = y + bDirs[i][1];
          if (!inBoard(nx, ny)) continue;
          if (crossedRiver(color, ny)) continue; // 象不过河
          if (board[y + bDirs[i][1] / 2][x + bDirs[i][0] / 2]) continue; // 塞象眼
          tryAdd(x, y, nx, ny);
        }
      } else if (t === 'N') {
        // 马走日，蹩腿点为先走一格的正交相邻点
        var nMoves = [
          [1, -2, 0, -1], [-1, -2, 0, -1],
          [1, 2, 0, 1], [-1, 2, 0, 1],
          [2, -1, 1, 0], [2, 1, 1, 0],
          [-2, -1, -1, 0], [-2, 1, -1, 0]
        ];
        for (i = 0; i < 8; i++) {
          nx = x + nMoves[i][0]; ny = y + nMoves[i][1];
          if (!inBoard(nx, ny)) continue;
          if (board[y + nMoves[i][3]][x + nMoves[i][2]]) continue; // 蹩马腿
          tryAdd(x, y, nx, ny);
        }
      } else if (t === 'R') {
        var rDirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
        for (i = 0; i < 4; i++) {
          dx = rDirs[i][0]; dy = rDirs[i][1];
          nx = x + dx; ny = y + dy;
          while (inBoard(nx, ny)) {
            if (!tryAdd(x, y, nx, ny)) break;
            nx += dx; ny += dy;
          }
        }
      } else if (t === 'C') {
        var cDirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
        for (i = 0; i < 4; i++) {
          dx = cDirs[i][0]; dy = cDirs[i][1];
          nx = x + dx; ny = y + dy;
          var screens = 0;
          while (inBoard(nx, ny)) {
            var target = board[ny][nx];
            if (screens === 0) {
              if (!target) {
                moves.push(makeMove(board, x, y, nx, ny));
              } else {
                screens = 1; // 炮架
              }
            } else {
              if (target) {
                if (colorOf(target) !== color) moves.push(makeMove(board, x, y, nx, ny));
                break; // 隔一子后只能吃第一个遇到的子
              }
            }
            nx += dx; ny += dy;
          }
        }
      } else if (t === 'P') {
        var fwd = color === RED ? -1 : 1;
        tryAdd(x, y, x, y + fwd); // 向前一格（不可后退）
        if (crossedRiver(color, y)) {
          tryAdd(x, y, x - 1, y);
          tryAdd(x, y, x + 1, y);
        }
      }
    }
  }
  return moves;
}

function applyMove(board, move) {
  var next = cloneBoard(board);
  next[move.to.y][move.to.x] = next[move.from.y][move.from.x];
  next[move.from.y][move.from.x] = null;
  return next;
}

/* (x,y) 是否被 byColor 一方攻击（直接检测，比生成全部走法快得多） */
function isSquareAttacked(board, x, y, byColor) {
  var dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  var i, nx, ny, p;
  // 车 / 炮：沿四线扫描
  for (i = 0; i < 4; i++) {
    var screens = 0;
    nx = x + dirs[i][0]; ny = y + dirs[i][1];
    while (inBoard(nx, ny)) {
      p = board[ny][nx];
      if (p) {
        if (screens === 0) {
          if (colorOf(p) === byColor && typeOf(p) === 'R') return true;
          screens = 1;
        } else {
          if (colorOf(p) === byColor && typeOf(p) === 'C') return true;
          break;
        }
      }
      nx += dirs[i][0]; ny += dirs[i][1];
    }
  }
  // 马：反推马的位置并查蹩腿点
  var nOff = [[1, 2], [1, -2], [-1, 2], [-1, -2], [2, 1], [2, -1], [-2, 1], [-2, -1]];
  for (i = 0; i < 8; i++) {
    nx = x + nOff[i][0]; ny = y + nOff[i][1];
    if (!inBoard(nx, ny)) continue;
    p = board[ny][nx];
    if (!p || colorOf(p) !== byColor || typeOf(p) !== 'N') continue;
    var legX = nx + (Math.abs(x - nx) === 2 ? Math.sign(x - nx) : 0);
    var legY = ny + (Math.abs(y - ny) === 2 ? Math.sign(y - ny) : 0);
    if (!board[legY][legX]) return true;
  }
  // 兵/卒
  var pawnAt = function (px, py) {
    if (!inBoard(px, py)) return false;
    var q = board[py][px];
    return q && colorOf(q) === byColor && typeOf(q) === 'P';
  };
  if (byColor === RED) {
    if (pawnAt(x, y + 1)) return true; // 红兵向上攻
    if (y <= 4 && (pawnAt(x - 1, y) || pawnAt(x + 1, y))) return true; // 过河横攻
  } else {
    if (pawnAt(x, y - 1)) return true;
    if (y >= 5 && (pawnAt(x - 1, y) || pawnAt(x + 1, y))) return true;
  }
  // 仕/士、相/象、将/帅（非常规局面下也正确）
  var diag = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
  for (i = 0; i < 4; i++) {
    nx = x + diag[i][0]; ny = y + diag[i][1];
    if (inBoard(nx, ny)) {
      p = board[ny][nx];
      if (p && colorOf(p) === byColor && typeOf(p) === 'A') return true;
    }
    nx = x + diag[i][0] * 2; ny = y + diag[i][1] * 2;
    if (inBoard(nx, ny) && !board[y + diag[i][1]][x + diag[i][0]]) {
      p = board[ny][nx];
      if (p && colorOf(p) === byColor && typeOf(p) === 'B') return true;
    }
  }
  for (i = 0; i < 4; i++) {
    nx = x + dirs[i][0]; ny = y + dirs[i][1];
    if (inBoard(nx, ny)) {
      p = board[ny][nx];
      if (p && colorOf(p) === byColor && typeOf(p) === 'K') return true;
    }
  }
  return false;
}

/* color 一方的将/帅是否正被攻击（含照面视为被攻击） */
function isInCheck(board, color) {
  var king = findKing(board, color);
  if (!king) return true;
  if (kingsFacing(board)) return true;
  return isSquareAttacked(board, king.x, king.y, opponent(color));
}

/* 合法走法：走完后自己的将/帅不被将、且不照面 */
function generateLegalMoves(board, color) {
  var pseudo = generatePseudoMoves(board, color);
  var legal = [];
  for (var i = 0; i < pseudo.length; i++) {
    var next = applyMove(board, pseudo[i]);
    if (!findKing(next, color)) continue;
    if (kingsFacing(next)) continue;
    if (!isInCheck(next, color)) legal.push(pseudo[i]);
  }
  return legal;
}

function legalMovesFrom(board, color, x, y) {
  return generateLegalMoves(board, color).filter(function (m) {
    return m.from.x === x && m.from.y === y;
  });
}

/*
 * 局面状态。turn 为轮到走的一方。
 * 返回 { over, winner, reason, inCheck, legalCount }
 * reason: 'checkmate' 将死 / 'stalemate' 困毙（无合法步判负）/ 'king-captured' 将帅被吃
 */
function gameStatus(board, turn) {
  var rk = findKing(board, RED);
  var bk = findKing(board, BLACK);
  if (!rk) return { over: true, winner: BLACK, reason: 'king-captured', inCheck: false, legalCount: 0 };
  if (!bk) return { over: true, winner: RED, reason: 'king-captured', inCheck: false, legalCount: 0 };
  var legal = generateLegalMoves(board, turn);
  var check = isInCheck(board, turn);
  if (legal.length === 0) {
    return {
      over: true,
      winner: opponent(turn),
      reason: check ? 'checkmate' : 'stalemate',
      inCheck: check,
      legalCount: 0
    };
  }
  return { over: false, winner: null, reason: null, inCheck: check, legalCount: legal.length };
}

/* ---------------- AI ---------------- */

var PIECE_VALUE = { K: 100000, R: 600, C: 300, N: 270, A: 120, B: 120, P: 60 };

/* 简单位置分：从红方视角、按红方坐标定义（y=9 为红底线），黑方镜像 */
function positionBonus(type, color, x, y) {
  // ry: 换算成红方坐标系的行（0=对方底线方向推进最深处 … 9=己方底线）
  var ry = color === RED ? y : 9 - y;
  var center = 4 - Math.abs(4 - x); // 0..4
  switch (type) {
    case 'P': {
      var crossed = crossedRiver(color, y);
      var adv = 9 - ry; // 越靠前越大
      return (crossed ? 50 + center * 10 : 0) + adv * (5 + center * 2) + center * 4;
    }
    case 'N': return center * 8 + (ry >= 3 && ry <= 7 ? 10 : 0);
    case 'C': return center * 7 + (ry === 7 ? 8 : 0);
    case 'R': return center * 4 + (9 - ry) * 2;
    case 'A': case 'B': return 6;
    default: return 0;
  }
}

/* 评估：正分对红有利 */
function evaluate(board) {
  var score = 0;
  for (var y = 0; y < 10; y++) {
    for (var x = 0; x < 9; x++) {
      var p = board[y][x];
      if (!p) continue;
      var v = PIECE_VALUE[typeOf(p)] + positionBonus(typeOf(p), colorOf(p), x, y);
      score += colorOf(p) === RED ? v : -v;
    }
  }
  return score;
}

function orderMoves(moves) {
  moves.sort(function (a, b) {
    var sa = a.captured ? PIECE_VALUE[typeOf(a.captured)] * 10 - PIECE_VALUE[typeOf(a.piece)] / 10 : 0;
    var sb = b.captured ? PIECE_VALUE[typeOf(b.captured)] * 10 - PIECE_VALUE[typeOf(b.piece)] / 10 : 0;
    return sb - sa;
  });
  return moves;
}

var searchDeadline = 0;
var searchAborted = false;
var nodeCount = 0;

/* 搜索内部用：原地走子/悔子 + 快速合法步生成（避免大量克隆棋盘） */
function makeInPlace(board, move) {
  board[move.to.y][move.to.x] = move.piece;
  board[move.from.y][move.from.x] = null;
}
function undoInPlace(board, move) {
  board[move.from.y][move.from.x] = move.piece;
  board[move.to.y][move.to.x] = move.captured;
}

function generateLegalMovesFast(board, color, capturesOnly) {
  var pseudo = generatePseudoMoves(board, color);
  var ownKing = findKing(board, color);
  var oppKing = findKing(board, opponent(color));
  var legal = [];
  for (var i = 0; i < pseudo.length; i++) {
    var m = pseudo[i];
    if (capturesOnly && !m.captured) continue;
    makeInPlace(board, m);
    var kx = typeOf(m.piece) === 'K' ? m.to.x : ownKing.x;
    var ky = typeOf(m.piece) === 'K' ? m.to.y : ownKing.y;
    var ok = true;
    if (oppKing && typeOf(m.captured) !== 'K' && kx === oppKing.x) {
      var lo = Math.min(ky, oppKing.y), hi = Math.max(ky, oppKing.y);
      var blocked = false;
      for (var y = lo + 1; y < hi; y++) if (board[y][kx]) { blocked = true; break; }
      if (!blocked) ok = false; // 照面
    }
    if (ok && isSquareAttacked(board, kx, ky, opponent(color))) ok = false;
    undoInPlace(board, m);
    if (ok) legal.push(m);
  }
  return legal;
}

/* 静态搜索：只算吃子（被将时算全部解将步），避免水平线效应送子 */
function quiescence(board, alpha, beta, turn, qDepth, ply) {
  if ((++nodeCount & 1023) === 0 && Date.now() > searchDeadline) {
    searchAborted = true;
    return evaluate(board);
  }
  var standPat = evaluate(board);
  if (qDepth <= 0) return standPat;
  var inCheck = isInCheck(board, turn);
  var moves;
  if (inCheck) {
    moves = generateLegalMovesFast(board, turn, false);
    if (moves.length === 0) {
      var mate = 90000 - ply * 100;
      return turn === RED ? -mate : mate;
    }
  } else {
    if (turn === RED) { if (standPat >= beta) return standPat; if (standPat > alpha) alpha = standPat; }
    else { if (standPat <= alpha) return standPat; if (standPat < beta) beta = standPat; }
    moves = generateLegalMovesFast(board, turn, true);
  }
  orderMoves(moves);
  for (var i = 0; i < moves.length; i++) {
    makeInPlace(board, moves[i]);
    var val = quiescence(board, alpha, beta, opponent(turn), qDepth - 1, ply + 1);
    undoInPlace(board, moves[i]);
    if (searchAborted) return standPat;
    if (turn === RED) {
      if (val > alpha) alpha = val;
      if (alpha >= beta) break;
    } else {
      if (val < beta) beta = val;
      if (alpha >= beta) break;
    }
  }
  return turn === RED ? alpha : beta;
}

function alphaBeta(board, depth, alpha, beta, turn, ply) {
  if ((++nodeCount & 1023) === 0 && Date.now() > searchDeadline) {
    searchAborted = true;
    return evaluate(board);
  }
  if (depth === 0) return quiescence(board, alpha, beta, turn, 6, ply);
  var moves = orderMoves(generateLegalMovesFast(board, turn, false));
  if (moves.length === 0) {
    // 无合法步判负（将死/困毙）：轮到走的一方输；越快将死分越高
    var mate = 90000 - ply * 100;
    return turn === RED ? -mate : mate;
  }
  var i, val;
  if (turn === RED) {
    var best = -Infinity;
    for (i = 0; i < moves.length; i++) {
      makeInPlace(board, moves[i]);
      val = alphaBeta(board, depth - 1, alpha, beta, BLACK, ply + 1);
      undoInPlace(board, moves[i]);
      if (searchAborted) return best === -Infinity ? evaluate(board) : best;
      if (val > best) best = val;
      if (best > alpha) alpha = best;
      if (alpha >= beta) break;
    }
    return best;
  } else {
    var bestB = Infinity;
    for (i = 0; i < moves.length; i++) {
      makeInPlace(board, moves[i]);
      val = alphaBeta(board, depth - 1, alpha, beta, RED, ply + 1);
      undoInPlace(board, moves[i]);
      if (searchAborted) return bestB === Infinity ? evaluate(board) : bestB;
      if (val < bestB) bestB = val;
      if (bestB < beta) beta = bestB;
      if (alpha >= beta) break;
    }
    return bestB;
  }
}

function searchRoot(board, color, depth) {
  var moves = orderMoves(generateLegalMovesFast(board, color, false));
  if (moves.length === 0) return null;
  var scored = [];
  for (var i = 0; i < moves.length; i++) {
    makeInPlace(board, moves[i]);
    // 根节点用全窗口，保证每步分数精确（随机挑选近优步时不误判）
    var val = alphaBeta(board, depth - 1, -Infinity, Infinity, opponent(color), 1);
    undoInPlace(board, moves[i]);
    if (searchAborted) return null;
    scored.push({ move: moves[i], score: val });
  }
  return scored;
}

/*
 * 为 color 选一步。迭代加深：先 2 层保底，时间允许再算 3 层，
 * 总耗时上限约 timeLimitMs（默认 1200ms）。在接近最优的走法里随机挑一步，
 * 避免每局完全一样（随机幅度小，不会送大子）。
 * 返回 { move, depth, score, elapsedMs } 或无合法步时 null。
 */
function findBestMove(board, color, options) {
  options = options || {};
  var timeLimit = options.timeLimitMs || 1200;
  var maxDepth = options.maxDepth || 3;
  var randomness = options.randomness == null ? 12 : options.randomness;
  var start = Date.now();
  searchDeadline = start + timeLimit;
  board = cloneBoard(board);

  var legal = generateLegalMoves(board, color);
  if (legal.length === 0) return null;
  if (legal.length === 1) {
    return { move: legal[0], depth: 0, score: evaluate(applyMove(board, legal[0])), elapsedMs: Date.now() - start };
  }

  var bestScored = null;
  var reachedDepth = 0;
  for (var depth = 2; depth <= maxDepth; depth++) {
    searchAborted = false;
    nodeCount = 0;
    var scored = searchRoot(board, color, depth);
    if (scored && !searchAborted) {
      bestScored = scored;
      reachedDepth = depth;
    } else {
      break;
    }
    if (Date.now() - start > timeLimit * 0.45) break; // 下一层预计超时就不算了
  }
  if (!bestScored) {
    // 极端慢的机器：退回 1 层贪心
    searchDeadline = Date.now() + timeLimit;
    searchAborted = false;
    bestScored = searchRoot(board, color, 1) || legal.map(function (m) {
      return { move: m, score: evaluate(applyMove(board, m)) };
    });
    reachedDepth = 1;
  }

  var bestScore = color === RED
    ? Math.max.apply(null, bestScored.map(function (s) { return s.score; }))
    : Math.min.apply(null, bestScored.map(function (s) { return s.score; }));
  var candidates = bestScored.filter(function (s) {
    return Math.abs(s.score - bestScore) <= randomness;
  });
  var pick = candidates[Math.floor(Math.random() * candidates.length)];
  return {
    move: pick.move,
    depth: reachedDepth,
    score: pick.score,
    elapsedMs: Date.now() - start
  };
}

var Xiangqi = {
  RED: RED,
  BLACK: BLACK,
  opponent: opponent,
  inBoard: inBoard,
  colorOf: colorOf,
  typeOf: typeOf,
  emptyBoard: emptyBoard,
  createInitialBoard: createInitialBoard,
  cloneBoard: cloneBoard,
  findKing: findKing,
  kingsFacing: kingsFacing,
  inPalace: inPalace,
  crossedRiver: crossedRiver,
  generatePseudoMoves: generatePseudoMoves,
  generateLegalMoves: generateLegalMoves,
  legalMovesFrom: legalMovesFrom,
  applyMove: applyMove,
  isInCheck: isInCheck,
  isSquareAttacked: isSquareAttacked,
  gameStatus: gameStatus,
  evaluate: evaluate,
  findBestMove: findBestMove,
  PIECE_VALUE: PIECE_VALUE
};

if (typeof module !== 'undefined' && module.exports) {
  module.exports = Xiangqi;
}
if (typeof window !== 'undefined') {
  window.Xiangqi = Xiangqi;
}
