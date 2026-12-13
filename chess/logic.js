'use strict';
/*
 * 国际象棋纯规则 + AI 逻辑（零依赖，浏览器与 Node 通用）
 * 棋盘表示：board[8][8]，board[0] 是第 8 横线（黑方底线），board[7] 是第 1 横线（白方底线）
 * 棋子表示：大写字母 = 白子，小写字母 = 黑子
 *   P/p 兵  N/n 马  B/b 象  R/r 车  Q/q 后  K/k 王，null = 空格
 * 状态 state = {
 *   board, turn: 'w'|'b',
 *   castling: {K,Q,k,q} 易位权,
 *   enPassant: {r,c}|null 可吃过路兵的目标格,
 *   halfmove: 半步计数（50 步规则用，本实现只记录不判和）,
 *   fullmove: 回合数
 * }
 * 走法 move = {from:{r,c}, to:{r,c}, piece, captured, promotion, castle, enPassant, doublePush}
 */

var FILES = 'abcdefgh';

function opponent(color) { return color === 'w' ? 'b' : 'w'; }
function colorOf(piece) { return piece === piece.toUpperCase() ? 'w' : 'b'; }
function typeOf(piece) { return piece.toLowerCase(); }
function inBoard(r, c) { return r >= 0 && r < 8 && c >= 0 && c < 8; }
function squareName(r, c) { return FILES[c] + (8 - r); }
function parseSquare(name) {
  return { r: 8 - parseInt(name[1], 10), c: FILES.indexOf(name[0]) };
}

function emptyBoard() {
  var b = [];
  for (var r = 0; r < 8; r++) b.push([null, null, null, null, null, null, null, null]);
  return b;
}

function initialState() {
  var back = ['r', 'n', 'b', 'q', 'k', 'b', 'n', 'r'];
  var board = emptyBoard();
  for (var c = 0; c < 8; c++) {
    board[0][c] = back[c];
    board[1][c] = 'p';
    board[6][c] = 'P';
    board[7][c] = back[c].toUpperCase();
  }
  return {
    board: board,
    turn: 'w',
    castling: { K: true, Q: true, k: true, q: true },
    enPassant: null,
    halfmove: 0,
    fullmove: 1
  };
}

function cloneState(state) {
  return {
    board: state.board.map(function (row) { return row.slice(); }),
    turn: state.turn,
    castling: { K: state.castling.K, Q: state.castling.Q, k: state.castling.k, q: state.castling.q },
    enPassant: state.enPassant ? { r: state.enPassant.r, c: state.enPassant.c } : null,
    halfmove: state.halfmove,
    fullmove: state.fullmove
  };
}

/* ---------- FEN 读写（便于构造局面与测试） ---------- */

function fromFEN(fen) {
  var parts = fen.trim().split(/\s+/);
  var rows = parts[0].split('/');
  if (rows.length !== 8) throw new Error('FEN 棋盘行数不对: ' + fen);
  var board = emptyBoard();
  for (var r = 0; r < 8; r++) {
    var c = 0;
    for (var i = 0; i < rows[r].length; i++) {
      var ch = rows[r][i];
      if (ch >= '1' && ch <= '8') { c += parseInt(ch, 10); }
      else { board[r][c] = ch; c++; }
    }
    if (c !== 8) throw new Error('FEN 第 ' + (r + 1) + ' 行格数不对: ' + fen);
  }
  var castlingStr = parts[2] || '-';
  var ep = parts[3] && parts[3] !== '-' ? parseSquare(parts[3]) : null;
  return {
    board: board,
    turn: parts[1] === 'b' ? 'b' : 'w',
    castling: {
      K: castlingStr.indexOf('K') >= 0,
      Q: castlingStr.indexOf('Q') >= 0,
      k: castlingStr.indexOf('k') >= 0,
      q: castlingStr.indexOf('q') >= 0
    },
    enPassant: ep,
    halfmove: parts[4] ? parseInt(parts[4], 10) : 0,
    fullmove: parts[5] ? parseInt(parts[5], 10) : 1
  };
}

function toFEN(state) {
  var rows = [];
  for (var r = 0; r < 8; r++) {
    var row = '', empty = 0;
    for (var c = 0; c < 8; c++) {
      var p = state.board[r][c];
      if (!p) { empty++; }
      else { if (empty) { row += empty; empty = 0; } row += p; }
    }
    if (empty) row += empty;
    rows.push(row);
  }
  var cast = (state.castling.K ? 'K' : '') + (state.castling.Q ? 'Q' : '') +
             (state.castling.k ? 'k' : '') + (state.castling.q ? 'q' : '');
  return rows.join('/') + ' ' + state.turn + ' ' + (cast || '-') + ' ' +
    (state.enPassant ? squareName(state.enPassant.r, state.enPassant.c) : '-') + ' ' +
    state.halfmove + ' ' + state.fullmove;
}

/* ---------- 攻击判定 ---------- */

var KNIGHT_DELTAS = [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]];
var KING_DELTAS = [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]];
var ROOK_DIRS = [[-1, 0], [1, 0], [0, -1], [0, 1]];
var BISHOP_DIRS = [[-1, -1], [-1, 1], [1, -1], [1, 1]];

// (r,c) 是否被 byColor 一方攻击
function isSquareAttacked(board, r, c, byColor) {
  var i, nr, nc, p;
  // 兵：白兵向上（行号减小）攻击，所以攻击 (r,c) 的白兵在 r+1 行；黑兵在 r-1 行
  var pawnRow = byColor === 'w' ? r + 1 : r - 1;
  var pawn = byColor === 'w' ? 'P' : 'p';
  for (i = -1; i <= 1; i += 2) {
    nc = c + i;
    if (inBoard(pawnRow, nc) && board[pawnRow][nc] === pawn) return true;
  }
  // 马
  var knight = byColor === 'w' ? 'N' : 'n';
  for (i = 0; i < KNIGHT_DELTAS.length; i++) {
    nr = r + KNIGHT_DELTAS[i][0]; nc = c + KNIGHT_DELTAS[i][1];
    if (inBoard(nr, nc) && board[nr][nc] === knight) return true;
  }
  // 王
  var king = byColor === 'w' ? 'K' : 'k';
  for (i = 0; i < KING_DELTAS.length; i++) {
    nr = r + KING_DELTAS[i][0]; nc = c + KING_DELTAS[i][1];
    if (inBoard(nr, nc) && board[nr][nc] === king) return true;
  }
  // 车 / 后（直线）
  var rook = byColor === 'w' ? 'R' : 'r';
  var queen = byColor === 'w' ? 'Q' : 'q';
  for (i = 0; i < ROOK_DIRS.length; i++) {
    nr = r; nc = c;
    while (true) {
      nr += ROOK_DIRS[i][0]; nc += ROOK_DIRS[i][1];
      if (!inBoard(nr, nc)) break;
      p = board[nr][nc];
      if (p) { if (p === rook || p === queen) return true; break; }
    }
  }
  // 象 / 后（斜线）
  var bishop = byColor === 'w' ? 'B' : 'b';
  for (i = 0; i < BISHOP_DIRS.length; i++) {
    nr = r; nc = c;
    while (true) {
      nr += BISHOP_DIRS[i][0]; nc += BISHOP_DIRS[i][1];
      if (!inBoard(nr, nc)) break;
      p = board[nr][nc];
      if (p) { if (p === bishop || p === queen) return true; break; }
    }
  }
  return false;
}

function findKing(board, color) {
  var king = color === 'w' ? 'K' : 'k';
  for (var r = 0; r < 8; r++)
    for (var c = 0; c < 8; c++)
      if (board[r][c] === king) return { r: r, c: c };
  return null;
}

function isInCheck(state, color) {
  var k = findKing(state.board, color);
  if (!k) return false;
  return isSquareAttacked(state.board, k.r, k.c, opponent(color));
}

/* ---------- 走法生成 ---------- */

function makeMoveObj(fromR, fromC, toR, toC, piece, captured, extra) {
  var m = {
    from: { r: fromR, c: fromC },
    to: { r: toR, c: toC },
    piece: piece,
    captured: captured || null,
    promotion: null,
    castle: null,       // 'K'|'Q'|'k'|'q'
    enPassant: false,
    doublePush: false
  };
  if (extra) for (var key in extra) m[key] = extra[key];
  return m;
}

// 伪合法走法：不考虑走完后自己王是否被将军（易位的穿越格也在合法过滤里查）
function generatePseudoMoves(state, color) {
  var board = state.board;
  var moves = [];
  for (var r = 0; r < 8; r++) {
    for (var c = 0; c < 8; c++) {
      var piece = board[r][c];
      if (!piece || colorOf(piece) !== color) continue;
      var type = typeOf(piece);
      var i, nr, nc, target;

      if (type === 'p') {
        var dir = color === 'w' ? -1 : 1;
        var startRow = color === 'w' ? 6 : 1;
        var promoRow = color === 'w' ? 0 : 7;
        // 前进一格
        nr = r + dir;
        if (inBoard(nr, c) && !board[nr][c]) {
          if (nr === promoRow) {
            ['q', 'r', 'b', 'n'].forEach(function (pr) {
              moves.push(makeMoveObj(r, c, nr, c, piece, null, { promotion: pr }));
            });
          } else {
            moves.push(makeMoveObj(r, c, nr, c, piece, null));
            // 初始位置前进两格
            var nr2 = r + dir * 2;
            if (r === startRow && !board[nr2][c]) {
              moves.push(makeMoveObj(r, c, nr2, c, piece, null, { doublePush: true }));
            }
          }
        }
        // 斜吃（含吃过路兵）
        for (i = -1; i <= 1; i += 2) {
          nc = c + i; nr = r + dir;
          if (!inBoard(nr, nc)) continue;
          target = board[nr][nc];
          if (target && colorOf(target) !== color && typeOf(target) !== 'k') {
            if (nr === promoRow) {
              ['q', 'r', 'b', 'n'].forEach(function (pr) {
                moves.push(makeMoveObj(r, c, nr, nc, piece, target, { promotion: pr }));
              });
            } else {
              moves.push(makeMoveObj(r, c, nr, nc, piece, target));
            }
          } else if (!target && state.enPassant &&
                     state.enPassant.r === nr && state.enPassant.c === nc) {
            // 被吃掉的兵在 (r, nc)，必须确实是对方兵
            var epPawn = board[r][nc];
            if (epPawn && typeOf(epPawn) === 'p' && colorOf(epPawn) !== color) {
              moves.push(makeMoveObj(r, c, nr, nc, piece, epPawn, { enPassant: true }));
            }
          }
        }
      } else if (type === 'n' || type === 'k') {
        var deltas = type === 'n' ? KNIGHT_DELTAS : KING_DELTAS;
        for (i = 0; i < deltas.length; i++) {
          nr = r + deltas[i][0]; nc = c + deltas[i][1];
          if (!inBoard(nr, nc)) continue;
          target = board[nr][nc];
          if (!target) moves.push(makeMoveObj(r, c, nr, nc, piece, null));
          else if (colorOf(target) !== color && typeOf(target) !== 'k')
            moves.push(makeMoveObj(r, c, nr, nc, piece, target));
        }
        if (type === 'k') addCastlingMoves(state, color, r, c, moves);
      } else {
        var dirs = type === 'r' ? ROOK_DIRS : type === 'b' ? BISHOP_DIRS : ROOK_DIRS.concat(BISHOP_DIRS);
        for (i = 0; i < dirs.length; i++) {
          nr = r; nc = c;
          while (true) {
            nr += dirs[i][0]; nc += dirs[i][1];
            if (!inBoard(nr, nc)) break;
            target = board[nr][nc];
            if (!target) {
              moves.push(makeMoveObj(r, c, nr, nc, piece, null));
            } else {
              if (colorOf(target) !== color && typeOf(target) !== 'k')
                moves.push(makeMoveObj(r, c, nr, nc, piece, target));
              break;
            }
          }
        }
      }
    }
  }
  return moves;
}

// 易位伪合法：有易位权、王车在原位、中间格为空（被攻击与否在合法过滤里查）
function addCastlingMoves(state, color, r, c, moves) {
  var board = state.board;
  var homeRow = color === 'w' ? 7 : 0;
  if (r !== homeRow || c !== 4) return;
  var rook = color === 'w' ? 'R' : 'r';
  var king = board[r][c];
  var shortRight = color === 'w' ? state.castling.K : state.castling.k;
  var longRight = color === 'w' ? state.castling.Q : state.castling.q;
  if (shortRight && board[homeRow][7] === rook &&
      !board[homeRow][5] && !board[homeRow][6]) {
    moves.push(makeMoveObj(r, 4, homeRow, 6, king, null,
      { castle: color === 'w' ? 'K' : 'k' }));
  }
  if (longRight && board[homeRow][0] === rook &&
      !board[homeRow][1] && !board[homeRow][2] && !board[homeRow][3]) {
    moves.push(makeMoveObj(r, 4, homeRow, 2, king, null,
      { castle: color === 'w' ? 'Q' : 'q' }));
  }
}

// 执行一步，返回新状态（不修改原状态）
function applyMove(state, move) {
  var next = cloneState(state);
  var board = next.board;
  var piece = board[move.from.r][move.from.c];
  var color = colorOf(piece);

  board[move.from.r][move.from.c] = null;
  if (move.enPassant) board[move.from.r][move.to.c] = null; // 拿掉被吃过路兵
  board[move.to.r][move.to.c] = move.promotion
    ? (color === 'w' ? move.promotion.toUpperCase() : move.promotion)
    : piece;

  if (move.castle) {
    var row = move.from.r;
    if (move.to.c === 6) { board[row][5] = board[row][7]; board[row][7] = null; }
    else { board[row][3] = board[row][0]; board[row][0] = null; }
  }

  // 更新易位权：王动、车动、车被吃都失去对应易位权
  if (piece === 'K') { next.castling.K = false; next.castling.Q = false; }
  if (piece === 'k') { next.castling.k = false; next.castling.q = false; }
  if (move.from.r === 7 && move.from.c === 0) next.castling.Q = false;
  if (move.from.r === 7 && move.from.c === 7) next.castling.K = false;
  if (move.from.r === 0 && move.from.c === 0) next.castling.q = false;
  if (move.from.r === 0 && move.from.c === 7) next.castling.k = false;
  if (move.to.r === 7 && move.to.c === 0) next.castling.Q = false;
  if (move.to.r === 7 && move.to.c === 7) next.castling.K = false;
  if (move.to.r === 0 && move.to.c === 0) next.castling.q = false;
  if (move.to.r === 0 && move.to.c === 7) next.castling.k = false;

  next.enPassant = move.doublePush
    ? { r: (move.from.r + move.to.r) / 2, c: move.from.c }
    : null;
  next.halfmove = (typeOf(piece) === 'p' || move.captured) ? 0 : state.halfmove + 1;
  if (color === 'b') next.fullmove = state.fullmove + 1;
  next.turn = opponent(color);
  return next;
}

// 合法走法：走完后自己王不被将军；易位额外查起点、穿越格、终点都不被攻击
function generateLegalMoves(state) {
  var color = state.turn;
  var enemy = opponent(color);
  var pseudo = generatePseudoMoves(state, color);
  var legal = [];
  for (var i = 0; i < pseudo.length; i++) {
    var move = pseudo[i];
    if (move.castle) {
      var row = move.from.r;
      var transitC = move.to.c === 6 ? 5 : 3;
      if (isSquareAttacked(state.board, row, 4, enemy)) continue;        // 被将军时不能易位
      if (isSquareAttacked(state.board, row, transitC, enemy)) continue; // 不能穿越被攻击格
      if (isSquareAttacked(state.board, row, move.to.c, enemy)) continue; // 不能落入被攻击格
      legal.push(move);
    } else {
      var next = applyMove(state, move);
      if (!isInCheck(next, color)) legal.push(move);
    }
  }
  return legal;
}

function legalMovesFrom(state, r, c) {
  return generateLegalMoves(state).filter(function (m) {
    return m.from.r === r && m.from.c === c;
  });
}

function findMove(state, fromName, toName, promotion) {
  var from = parseSquare(fromName), to = parseSquare(toName);
  var moves = generateLegalMoves(state);
  for (var i = 0; i < moves.length; i++) {
    var m = moves[i];
    if (m.from.r === from.r && m.from.c === from.c &&
        m.to.r === to.r && m.to.c === to.c &&
        (m.promotion || null) === (promotion || null)) return m;
  }
  return null;
}

/* ---------- 局面判定 ---------- */

function insufficientMaterial(board) {
  var minors = [];
  for (var r = 0; r < 8; r++) {
    for (var c = 0; c < 8; c++) {
      var p = board[r][c];
      if (!p) continue;
      var t = typeOf(p);
      if (t === 'p' || t === 'r' || t === 'q') return false;
      if (t === 'b' || t === 'n') minors.push(p);
    }
  }
  // 只剩双王，或一方只剩王+单轻子（马/象），不可能将死
  return minors.length <= 1;
}

// 返回 {over, result:'playing'|'check'|'checkmate'|'stalemate'|'draw', winner, inCheck, legalCount}
function gameStatus(state) {
  var legal = generateLegalMoves(state);
  var inCheck = isInCheck(state, state.turn);
  if (legal.length === 0) {
    if (inCheck) {
      return { over: true, result: 'checkmate', winner: opponent(state.turn),
               inCheck: true, legalCount: 0 };
    }
    return { over: true, result: 'stalemate', winner: null,
             inCheck: false, legalCount: 0 };
  }
  if (insufficientMaterial(state.board)) {
    return { over: true, result: 'draw', winner: null,
             inCheck: inCheck, legalCount: legal.length };
  }
  return { over: false, result: inCheck ? 'check' : 'playing', winner: null,
           inCheck: inCheck, legalCount: legal.length };
}

/* ---------- 记谱（简化代数记谱法，用于界面棋谱） ---------- */

function moveToSAN(state, move) {
  var san;
  if (move.castle) {
    san = move.to.c === 6 ? 'O-O' : 'O-O-O';
  } else if (typeOf(move.piece) === 'p') {
    san = move.captured
      ? FILES[move.from.c] + 'x' + squareName(move.to.r, move.to.c)
      : squareName(move.to.r, move.to.c);
    if (move.promotion) san += '=' + move.promotion.toUpperCase();
  } else {
    // 同类棋子也能走到同一格时加消歧（列优先，其次行）
    var others = generateLegalMoves(state).filter(function (m) {
      return m.piece === move.piece &&
        m.to.r === move.to.r && m.to.c === move.to.c &&
        !(m.from.r === move.from.r && m.from.c === move.from.c);
    });
    var disamb = '';
    if (others.length) {
      var sameFile = others.some(function (m) { return m.from.c === move.from.c; });
      disamb = sameFile ? String(8 - move.from.r) : FILES[move.from.c];
    }
    san = move.piece.toUpperCase() + disamb + (move.captured ? 'x' : '') +
          squareName(move.to.r, move.to.c);
  }
  var next = applyMove(state, move);
  var st = gameStatus(next);
  if (st.result === 'checkmate') san += '#';
  else if (st.inCheck) san += '+';
  return san;
}

/* ---------- perft（走法生成校验） ---------- */

function perft(state, depth) {
  if (depth === 0) return 1;
  var moves = generateLegalMoves(state);
  if (depth === 1) return moves.length;
  var nodes = 0;
  for (var i = 0; i < moves.length; i++) {
    nodes += perft(applyMove(state, moves[i]), depth - 1);
  }
  return nodes;
}

/* ---------- AI：子力价值 + 位置分，alpha-beta 搜索 ---------- */

var PIECE_VALUE = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 20000 };

// 位置分表（从白方视角，board[0]=第8横线 在最上面一行）
var PST = {
  p: [
    [0, 0, 0, 0, 0, 0, 0, 0],
    [50, 50, 50, 50, 50, 50, 50, 50],
    [10, 10, 20, 30, 30, 20, 10, 10],
    [5, 5, 10, 25, 25, 10, 5, 5],
    [0, 0, 0, 20, 20, 0, 0, 0],
    [5, -5, -10, 0, 0, -10, -5, 5],
    [5, 10, 10, -20, -20, 10, 10, 5],
    [0, 0, 0, 0, 0, 0, 0, 0]
  ],
  n: [
    [-50, -40, -30, -30, -30, -30, -40, -50],
    [-40, -20, 0, 0, 0, 0, -20, -40],
    [-30, 0, 10, 15, 15, 10, 0, -30],
    [-30, 5, 15, 20, 20, 15, 5, -30],
    [-30, 0, 15, 20, 20, 15, 0, -30],
    [-30, 5, 10, 15, 15, 10, 5, -30],
    [-40, -20, 0, 5, 5, 0, -20, -40],
    [-50, -40, -30, -30, -30, -30, -40, -50]
  ],
  b: [
    [-20, -10, -10, -10, -10, -10, -10, -20],
    [-10, 0, 0, 0, 0, 0, 0, -10],
    [-10, 0, 5, 10, 10, 5, 0, -10],
    [-10, 5, 5, 10, 10, 5, 5, -10],
    [-10, 0, 10, 10, 10, 10, 0, -10],
    [-10, 10, 10, 10, 10, 10, 10, -10],
    [-10, 5, 0, 0, 0, 0, 5, -10],
    [-20, -10, -10, -10, -10, -10, -10, -20]
  ],
  r: [
    [0, 0, 0, 0, 0, 0, 0, 0],
    [5, 10, 10, 10, 10, 10, 10, 5],
    [-5, 0, 0, 0, 0, 0, 0, -5],
    [-5, 0, 0, 0, 0, 0, 0, -5],
    [-5, 0, 0, 0, 0, 0, 0, -5],
    [-5, 0, 0, 0, 0, 0, 0, -5],
    [-5, 0, 0, 0, 0, 0, 0, -5],
    [0, 0, 0, 5, 5, 0, 0, 0]
  ],
  q: [
    [-20, -10, -10, -5, -5, -10, -10, -20],
    [-10, 0, 0, 0, 0, 0, 0, -10],
    [-10, 0, 5, 5, 5, 5, 0, -10],
    [-5, 0, 5, 5, 5, 5, 0, -5],
    [0, 0, 5, 5, 5, 5, 0, -5],
    [-10, 5, 5, 5, 5, 5, 0, -10],
    [-10, 0, 5, 0, 0, 0, 0, -10],
    [-20, -10, -10, -5, -5, -10, -10, -20]
  ],
  k: [
    [-30, -40, -40, -50, -50, -40, -40, -30],
    [-30, -40, -40, -50, -50, -40, -40, -30],
    [-30, -40, -40, -50, -50, -40, -40, -30],
    [-30, -40, -40, -50, -50, -40, -40, -30],
    [-20, -30, -30, -40, -40, -30, -30, -20],
    [-10, -20, -20, -20, -20, -20, -20, -10],
    [20, 20, 0, 0, 0, 0, 20, 20],
    [20, 30, 10, 0, 0, 10, 30, 20]
  ]
};

// 评估：正分对白方有利
function evaluate(state) {
  var score = 0;
  for (var r = 0; r < 8; r++) {
    for (var c = 0; c < 8; c++) {
      var p = state.board[r][c];
      if (!p) continue;
      var t = typeOf(p);
      if (colorOf(p) === 'w') score += PIECE_VALUE[t] + PST[t][r][c];
      else score -= PIECE_VALUE[t] + PST[t][7 - r][c]; // 黑方位置表上下镜像
    }
  }
  return score;
}

// 走法排序：吃子优先（MVV-LVA），升变优先，提高 alpha-beta 剪枝效率
function orderMoves(moves) {
  moves.sort(function (a, b) {
    return moveOrderScore(b) - moveOrderScore(a);
  });
  return moves;
}
function moveOrderScore(m) {
  var s = 0;
  if (m.captured) s += 10 * PIECE_VALUE[typeOf(m.captured)] - PIECE_VALUE[typeOf(m.piece)] / 10;
  if (m.promotion) s += PIECE_VALUE[m.promotion];
  return s;
}

var MATE_SCORE = 100000;

// negamax + alpha-beta，返回当前行棋方视角的分数
function search(state, depth, alpha, beta, ply) {
  if (depth === 0) {
    var ev = evaluate(state);
    return state.turn === 'w' ? ev : -ev;
  }
  var moves = orderMoves(generateLegalMoves(state));
  if (moves.length === 0) {
    if (isInCheck(state, state.turn)) return -MATE_SCORE + ply; // 被将死，越晚越好
    return 0; // 逼和
  }
  if (insufficientMaterial(state.board)) return 0;
  var best = -Infinity;
  for (var i = 0; i < moves.length; i++) {
    var score = -search(applyMove(state, moves[i]), depth - 1, -beta, -alpha, ply + 1);
    if (score > best) best = score;
    if (best > alpha) alpha = best;
    if (alpha >= beta) break;
  }
  return best;
}

/*
 * 为当前行棋方找一步棋。
 * options: { depth: 搜索层数（默认 3，残局子少时自动加深到 4）,
 *            randomness: 在接近最优的走法里随机挑的容差（厘兵，默认 15，0 = 不随机） }
 * 返回 move，或 null（无合法步）。
 */
function findBestMove(state, options) {
  options = options || {};
  var moves = orderMoves(generateLegalMoves(state));
  if (moves.length === 0) return null;
  if (moves.length === 1) return moves[0];

  var depth = options.depth || 3;
  if (!options.depth) {
    // 自适应：残局棋子少、分支小，加深一层仍然很快
    var pieceCount = 0;
    for (var r = 0; r < 8; r++)
      for (var c = 0; c < 8; c++)
        if (state.board[r][c]) pieceCount++;
    if (pieceCount <= 12) depth = 4;
  }
  var randomness = options.randomness === undefined ? 15 : options.randomness;

  var scored = [];
  var alpha = -Infinity;
  for (var i = 0; i < moves.length; i++) {
    var score = -search(applyMove(state, moves[i]), depth - 1, -Infinity, -alpha, 1);
    // 上面用了收窄的窗口，分数可能只是下界；接近最优的候选需要精确分时重搜
    scored.push({ move: moves[i], score: score });
    if (score > alpha) alpha = score;
  }
  var best = Math.max.apply(null, scored.map(function (s) { return s.score; }));

  // 对窗口搜索可能低估的候选（分数在容差附近）用全窗口重搜，保证随机挑选不选到真差棋
  if (randomness > 0 && Math.abs(best) < MATE_SCORE - 1000) {
    for (var j = 0; j < scored.length; j++) {
      if (scored[j].score >= best - randomness - 200 && scored[j].score < best) {
        scored[j].score = -search(applyMove(state, scored[j].move), depth - 1, -Infinity, Infinity, 1);
      }
    }
    best = Math.max.apply(null, scored.map(function (s) { return s.score; }));
  }

  var candidates = scored.filter(function (s) {
    return Math.abs(best) >= MATE_SCORE - 1000
      ? s.score === best
      : s.score >= best - randomness;
  });
  return candidates[Math.floor(Math.random() * candidates.length)].move;
}

var ChessLogic = {
  FILES: FILES,
  opponent: opponent,
  colorOf: colorOf,
  typeOf: typeOf,
  squareName: squareName,
  parseSquare: parseSquare,
  initialState: initialState,
  cloneState: cloneState,
  fromFEN: fromFEN,
  toFEN: toFEN,
  isSquareAttacked: isSquareAttacked,
  findKing: findKing,
  isInCheck: isInCheck,
  generatePseudoMoves: generatePseudoMoves,
  generateLegalMoves: generateLegalMoves,
  legalMovesFrom: legalMovesFrom,
  findMove: findMove,
  applyMove: applyMove,
  gameStatus: gameStatus,
  insufficientMaterial: insufficientMaterial,
  moveToSAN: moveToSAN,
  perft: perft,
  evaluate: evaluate,
  findBestMove: findBestMove,
  PIECE_VALUE: PIECE_VALUE
};

if (typeof module !== 'undefined' && module.exports) {
  module.exports = ChessLogic;
}
if (typeof window !== 'undefined') {
  window.ChessLogic = ChessLogic;
}
