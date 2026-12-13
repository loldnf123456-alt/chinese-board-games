'use strict';
/* 中国象棋规则 + AI 单元测试：node test.js */
const X = require('./logic.js');

let passed = 0;
let failed = 0;
function check(name, cond) {
  if (cond) { passed++; }
  else { failed++; console.error('FAIL: ' + name); }
}
function hasMove(moves, fx, fy, tx, ty) {
  return moves.some(m => m.from.x === fx && m.from.y === fy && m.to.x === tx && m.to.y === ty);
}
function boardWith(pieces) {
  // pieces: { 'x,y': 'rK', ... }；默认放上双将避免误判（可被覆盖）
  const b = X.emptyBoard();
  b[0][4] = 'bK';
  b[9][3] = 'rK';
  for (const k in pieces) {
    const [x, y] = k.split(',').map(Number);
    if (pieces[k]) b[y][x] = pieces[k]; else b[y][x] = null;
  }
  return b;
}

// ---------- 初始局面 ----------
{
  const b = X.createInitialBoard();
  let red = 0, black = 0;
  b.flat().forEach(p => { if (p && p[0] === 'r') red++; if (p && p[0] === 'b') black++; });
  check('初始红黑各16子', red === 16 && black === 16);
  check('红帅在(4,9)黑将在(4,0)', b[9][4] === 'rK' && b[0][4] === 'bK');
  const legal = X.generateLegalMoves(b, 'r');
  check('初始局面红方合法步数=44（实测 ' + legal.length + '）', legal.length === 44);
  check('初始局面黑方合法步数=44', X.generateLegalMoves(b, 'b').length === 44);
  check('初始局面无人被将', !X.isInCheck(b, 'r') && !X.isInCheck(b, 'b'));
  check('初始局面未结束', !X.gameStatus(b, 'r').over);
  check('初始评估接近0', Math.abs(X.evaluate(b)) < 50);
}

// ---------- 炮：隔子打、不隔不能吃、隔两子不能吃、空走 ----------
{
  // 红炮(4,7)，黑兵(4,5)作炮架，黑车(4,2)可吃；黑马(4,0)隔两子不可吃
  const b = boardWith({ '4,7': 'rC', '4,5': 'bP', '4,2': 'bR', '4,0': 'bN', '4,9': null, '3,9': 'rK' });
  const moves = X.legalMovesFrom(b, 'r', 4, 7);
  check('炮隔一子可吃车', hasMove(moves, 4, 7, 4, 2));
  check('炮隔两子不能吃马', !hasMove(moves, 4, 7, 4, 0));
  check('炮不能直接吃炮架兵（不隔子）', !hasMove(moves, 4, 7, 4, 5));
  check('炮可空走至炮架前', hasMove(moves, 4, 7, 4, 6));
  check('炮不可越过炮架空走', !hasMove(moves, 4, 7, 4, 4) && !hasMove(moves, 4, 7, 4, 3));
  // 无炮架时贴脸不能吃
  const b2 = boardWith({ '4,7': 'rC', '4,6': 'bP' });
  const m2 = X.legalMovesFrom(b2, 'r', 4, 7);
  check('炮无炮架不能吃相邻子', !hasMove(m2, 4, 7, 4, 6));
}

// ---------- 马蹩腿 ----------
{
  const b = boardWith({ '4,5': 'rN', '4,4': 'rP' }); // 上方蹩腿
  const moves = X.legalMovesFrom(b, 'r', 4, 5);
  check('马被蹩腿不能去(3,3)', !hasMove(moves, 4, 5, 3, 3));
  check('马被蹩腿不能去(5,3)', !hasMove(moves, 4, 5, 5, 3));
  check('马其他方向可走(2,4)(6,6)', hasMove(moves, 4, 5, 2, 4) && hasMove(moves, 4, 5, 6, 6));
  check('马共6个落点（蹩掉2个）', moves.length === 6);
  const b2 = boardWith({ '4,5': 'rN' });
  check('马无蹩腿共8个落点', X.legalMovesFrom(b2, 'r', 4, 5).length === 8);
}

// ---------- 象塞眼、不过河 ----------
{
  const b = boardWith({ '2,9': 'rB', '1,8': 'rP' }); // 左上塞眼
  const moves = X.legalMovesFrom(b, 'r', 2, 9);
  check('象塞眼不能去(0,7)', !hasMove(moves, 2, 9, 0, 7));
  check('象可去(4,7)', hasMove(moves, 2, 9, 4, 7));
  const b2 = boardWith({ '4,5': 'rB' }); // 红相在河边
  const m2 = X.legalMovesFrom(b2, 'r', 4, 5);
  check('象不过河：不能去(2,3)(6,3)', !hasMove(m2, 4, 5, 2, 3) && !hasMove(m2, 4, 5, 6, 3));
  check('象可回(2,7)(6,7)', hasMove(m2, 4, 5, 2, 7) && hasMove(m2, 4, 5, 6, 7));
  const b3 = boardWith({ '4,4': 'bB' }); // 黑象在河边
  const m3 = X.legalMovesFrom(b3, 'b', 4, 4);
  check('黑象不过河：不能去(2,6)(6,6)', !hasMove(m3, 4, 4, 2, 6) && !hasMove(m3, 4, 4, 6, 6));
}

// ---------- 仕/士、将/帅不出九宫 ----------
{
  const b = boardWith({ '3,9': null, '4,9': 'rK', '3,7': 'rA' });
  const aMoves = X.legalMovesFrom(b, 'r', 3, 7);
  check('仕在九宫角只能去中心(4,8)', aMoves.length === 1 && hasMove(aMoves, 3, 7, 4, 8));
  const b2 = boardWith({ '4,8': 'rA', '3,9': null, '4,9': 'rK', '4,0': null, '3,0': 'bK' });
  const a2 = X.legalMovesFrom(b2, 'r', 4, 8);
  check('仕在中心可去四角', a2.length === 4);
  check('仕不能出九宫到(2,7)', !hasMove(a2, 4, 8, 2, 7));
  const kMoves = X.legalMovesFrom(boardWith({ '3,9': null, '3,7': 'rK', '4,0': null, '5,0': 'bK' }), 'r', 3, 7);
  check('帅在九宫角不能出宫（无(2,7)(3,6)）',
    !hasMove(kMoves, 3, 7, 2, 7) && !hasMove(kMoves, 3, 7, 3, 6) && kMoves.length === 2);
  const bkMoves = X.legalMovesFrom(boardWith({ '5,2': 'bK', '4,0': null }), 'b', 5, 2);
  check('将在九宫角不能出宫', !hasMove(bkMoves, 5, 2, 6, 2) && !hasMove(bkMoves, 5, 2, 5, 3) && bkMoves.length === 2);
}

// ---------- 车、兵/卒 ----------
{
  const b = boardWith({ '0,5': 'rR', '0,2': 'bP', '3,5': 'rP' });
  const rMoves = X.legalMovesFrom(b, 'r', 0, 5);
  check('车可吃黑兵(0,2)', hasMove(rMoves, 0, 5, 0, 2));
  check('车不可越子到(0,1)', !hasMove(rMoves, 0, 5, 0, 1));
  check('车不可吃己方兵(3,5)', !hasMove(rMoves, 0, 5, 3, 5));
  check('车可走到己方兵前(2,5)', hasMove(rMoves, 0, 5, 2, 5));

  const p1 = X.legalMovesFrom(boardWith({ '4,6': 'rP' }), 'r', 4, 6);
  check('兵未过河只能前进', p1.length === 1 && hasMove(p1, 4, 6, 4, 5));
  const p2 = X.legalMovesFrom(boardWith({ '4,4': 'rP' }), 'r', 4, 4);
  check('兵过河可横走不可后退', p2.length === 3 && hasMove(p2, 4, 4, 3, 4) &&
    hasMove(p2, 4, 4, 5, 4) && !hasMove(p2, 4, 4, 4, 5));
  const p3 = X.legalMovesFrom(boardWith({ '4,5': 'bP' }), 'b', 4, 5);
  check('卒过河可横走不可后退', p3.length === 3 && hasMove(p3, 4, 5, 4, 6) && !hasMove(p3, 4, 5, 4, 4));
  const p4 = X.legalMovesFrom(boardWith({ '0,4': 'rP' }), 'r', 0, 4);
  check('兵在边线过河只有前进+一横', p4.length === 2);
}

// ---------- 将帅照面非法 ----------
{
  // 红帅(4,9)黑将(4,0)，中间红车(4,5)挡着；红车横移会照面 → 非法；纵移仍挡 → 合法
  const b = boardWith({ '3,9': null, '4,9': 'rK', '4,5': 'rR' });
  check('有子挡时不照面', !X.kingsFacing(b));
  const moves = X.generateLegalMoves(b, 'r');
  check('移开挡子致照面的步非法（车横移）', !hasMove(moves, 4, 5, 3, 5) && !hasMove(moves, 4, 5, 5, 5));
  check('车纵移仍挡线合法', hasMove(moves, 4, 5, 4, 6) && hasMove(moves, 4, 5, 4, 1));
  const faced = boardWith({ '3,9': null, '4,9': 'rK' });
  check('无子挡时照面判定为true', X.kingsFacing(faced));
  check('照面时红方被判被将', X.isInCheck(faced, 'r'));
  // 帅横移避开照面是合法解法
  check('帅可横移避开照面', hasMove(X.generateLegalMoves(faced, 'r'), 4, 9, 3, 9));
}

// ---------- 将军与解将 ----------
{
  // 黑车(4,5)将军红帅(4,9)；红仕(3,8)可垫(4,8)? 仕斜走 (3,8)->(4,7)/(4,9)... 用红车垫将更直观
  const b = boardWith({ '3,9': null, '4,9': 'rK', '4,5': 'bR', '0,7': 'rR', '4,0': 'bK' });
  check('黑车将军判定', X.isInCheck(b, 'r'));
  const legal = X.generateLegalMoves(b, 'r');
  check('被将时所有合法步都解将', legal.every(m => !X.isInCheck(X.applyMove(b, m), 'r')));
  check('垫车解将合法 (0,7)->(4,7)', hasMove(legal, 0, 7, 4, 7));
  check('帅横移解将合法', hasMove(legal, 4, 9, 3, 9) && hasMove(legal, 4, 9, 5, 9));
  check('帅上移仍在车线非法', !hasMove(legal, 4, 9, 4, 8));
  check('无关棋子乱走非法（无此步）', legal.every(m => m.from.x === 4 || (m.from.x === 0 && m.to.x === 4)));
  // 吃掉将军的棋子解将
  const b2 = boardWith({ '3,9': null, '4,9': 'rK', '4,8': 'bR', '3,8': 'rA', '4,0': null, '3,0': 'bK' });
  check('贴身车将军判定', X.isInCheck(b2, 'r'));
  check('帅可吃贴身车解将', hasMove(X.generateLegalMoves(b2, 'r'), 4, 9, 4, 8));
}

// ---------- 无合法步判负：将死与困毙 ----------
{
  // 将死：黑车(4,8)贴身将军且受卒(4,7)保护，黑车(3,7)(5,7)封死帅的横移
  const mate = boardWith({
    '3,9': null, '4,9': 'rK', '3,7': 'bR', '5,7': 'bR',
    '4,8': 'bR', '4,7': 'bP', '4,0': null, '3,0': 'bK'
  });
  const st = X.gameStatus(mate, 'r');
  check('将死局面判负（over/winner=黑/reason=checkmate）',
    st.over && st.winner === 'b' && st.reason === 'checkmate');
  check('将死局面红无合法步', X.generateLegalMoves(mate, 'r').length === 0);

  // 困毙：红帅(4,9)未被将，但黑卒(3,8)(5,8)控制其全部三个落点
  const stale = boardWith({
    '3,9': null, '4,9': 'rK', '3,8': 'bP', '5,8': 'bP', '4,0': null, '3,0': 'bK'
  });
  const st4 = X.gameStatus(stale, 'r');
  check('困毙局面未被将军', !X.isInCheck(stale, 'r'));
  check('困毙判负（over/winner=黑/reason=stalemate）',
    st4.over && st4.winner === 'b' && st4.reason === 'stalemate');

  // 吃掉将帅判胜（兜底）
  const noKing = boardWith({ '4,0': null });
  const st5 = X.gameStatus(noKing, 'b');
  check('黑将被吃判红胜', st5.over && st5.winner === 'r' && st5.reason === 'king-captured');
}

// ---------- AI 基本行为 ----------
{
  const b = X.createInitialBoard();
  const t0 = Date.now();
  const res = X.findBestMove(b, 'b');
  const elapsed = Date.now() - t0;
  check('AI 开局能走出合法步', !!res && X.generateLegalMoves(b, 'b')
    .some(m => m.from.x === res.move.from.x && m.from.y === res.move.from.y &&
               m.to.x === res.move.to.x && m.to.y === res.move.to.y));
  check('AI 单步思考 <1500ms（实测 ' + elapsed + 'ms，深度 ' + (res && res.depth) + '）', elapsed < 1500);
  console.log('AI opening: depth=' + res.depth + ' elapsed=' + elapsed + 'ms score=' + res.score);

  // AI 应吃掉送上门的车（战术）
  const gift = boardWith({ '4,7': 'bC', '4,5': 'rP', '4,2': 'rR' });
  // 黑炮隔红兵可吃红车；但红帅(3,9)黑将(4,0)
  const res2 = X.findBestMove(gift, 'b', { randomness: 0 });
  check('AI 隔子打吃掉红车', res2.move.from.x === 4 && res2.move.from.y === 7 &&
    res2.move.to.x === 4 && res2.move.to.y === 2);

  // AI 应完成一步将死：黑车吃红兵(4,7)将军，双车封死帅的横移，帅上移仍在车线
  const mateIn1 = boardWith({
    '3,9': null, '4,9': 'rK', '4,7': 'rP',
    '3,8': 'bR', '5,8': 'bR', '4,6': 'bR', '4,0': null, '3,0': 'bK'
  });
  check('一步杀局面红当前未被将', !X.isInCheck(mateIn1, 'r'));
  const res3 = X.findBestMove(mateIn1, 'b', { randomness: 0 });
  const stAfter = X.gameStatus(X.applyMove(mateIn1, res3.move), 'r');
  check('AI 走出一步将死', stAfter.over && stAfter.winner === 'b' && stAfter.reason === 'checkmate');
}

// ---------- 模拟对弈：随机合法步（红） vs AI（黑），至少 30 步 ----------
{
  let board = X.createInitialBoard();
  let turn = 'r';
  let plies = 0;
  let aiMaxMs = 0;
  let ok = true;
  // 确定性伪随机，避免测试偶发失败
  let seed = 1234567;
  const rand = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };

  while (plies < 80) {
    const status = X.gameStatus(board, turn);
    if (status.over) break;
    const legal = X.generateLegalMoves(board, turn);
    let move;
    if (turn === 'r') {
      move = legal[Math.floor(rand() * legal.length)];
    } else {
      const t0 = Date.now();
      const res = X.findBestMove(board, 'b');
      aiMaxMs = Math.max(aiMaxMs, Date.now() - t0);
      if (!res) { ok = false; console.error('AI returned no move but game not over'); break; }
      move = res.move;
      const isLegal = legal.some(m => m.from.x === move.from.x && m.from.y === move.from.y &&
        m.to.x === move.to.x && m.to.y === move.to.y);
      if (!isLegal) { ok = false; console.error('AI illegal move at ply ' + plies); break; }
    }
    board = X.applyMove(board, move);
    // 每步后双方将帅都应在（将死时结束，不应真吃将）
    if (!X.findKing(board, 'r') || !X.findKing(board, 'b')) {
      ok = false; console.error('king captured during simulation at ply ' + plies); break;
    }
    if (X.kingsFacing(board)) { ok = false; console.error('kings facing after move at ply ' + plies); break; }
    turn = X.opponent(turn);
    plies++;
  }
  check('模拟对弈无报错且 AI 每步合法（共 ' + plies + ' 步）', ok);
  check('模拟对弈至少 30 步（实际 ' + plies + '）', plies >= 30);
  check('模拟中 AI 单步最长 <1500ms（实测 ' + aiMaxMs + 'ms）', aiMaxMs < 1500);
  console.log('simulation: plies=' + plies + ' aiMaxMs=' + aiMaxMs);
}

// ---------- AI 自对弈（短局，验证双向合法） ----------
{
  let board = X.createInitialBoard();
  let turn = 'r';
  let plies = 0;
  let ok = true;
  while (plies < 30) {
    const status = X.gameStatus(board, turn);
    if (status.over) break;
    const legal = X.generateLegalMoves(board, turn);
    const res = X.findBestMove(board, turn, { maxDepth: 2, timeLimitMs: 800 });
    if (!res || !legal.some(m => m.from.x === res.move.from.x && m.from.y === res.move.from.y &&
        m.to.x === res.move.to.x && m.to.y === res.move.to.y)) { ok = false; break; }
    board = X.applyMove(board, res.move);
    turn = X.opponent(turn);
    plies++;
  }
  check('AI 自对弈 ' + plies + ' 步全部合法', ok && plies >= 20);
  console.log('self-play: plies=' + plies);
}

console.log('');
if (failed > 0) {
  console.error('FAILED: ' + failed + ' / ' + (passed + failed) + ' cases');
  process.exit(1);
}
console.log('PASS: ' + passed + ' cases');
