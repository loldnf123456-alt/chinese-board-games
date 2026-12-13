'use strict';
/* 国际象棋逻辑单元测试：node test.js 直接跑，全过打印 PASS 与用例数，失败 exit 1 */
const L = require('./logic.js');

let count = 0;
let failures = 0;

function check(name, cond, detail) {
  count++;
  if (cond) {
    console.log('  ok - ' + name);
  } else {
    failures++;
    console.log('  FAIL - ' + name + (detail !== undefined ? '  (' + detail + ')' : ''));
  }
}
function eq(name, actual, expected) {
  check(name, actual === expected, '期望 ' + expected + '，实际 ' + actual);
}
function play(state, from, to, promotion) {
  const m = L.findMove(state, from, to, promotion || null);
  if (!m) throw new Error('找不到合法步 ' + from + '->' + to + (promotion ? '=' + promotion : '') +
    '，局面 ' + L.toFEN(state));
  return L.applyMove(state, m);
}
function hasMove(state, from, to, promotion) {
  return !!L.findMove(state, from, to, promotion || null);
}
// 带种子的伪随机，保证测试可复现
function seededRandom(seed) {
  let s = seed >>> 0;
  return function () {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

console.log('== 初始局面与 perft（走法生成最强校验）==');
{
  const s = L.initialState();
  eq('初始局面合法步数 = 20', L.generateLegalMoves(s).length, 20);
  eq('perft(1) = 20', L.perft(s, 1), 20);
  eq('perft(2) = 400', L.perft(s, 2), 400);
  const t0 = Date.now();
  eq('perft(3) = 8902', L.perft(s, 3), 8902);
  console.log('    perft(3) 耗时 ' + (Date.now() - t0) + 'ms');
  // 已知复杂局面 perft（Kiwipete，含易位/吃过路兵/升变潜力）
  const kiwipete = L.fromFEN('r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1');
  eq('Kiwipete perft(1) = 48', L.perft(kiwipete, 1), 48);
  eq('Kiwipete perft(2) = 2039', L.perft(kiwipete, 2), 2039);
  // 残局局面（吃过路兵钉子等边界）
  const pos3 = L.fromFEN('8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1');
  eq('残局局面 perft(1) = 14', L.perft(pos3, 1), 14);
  eq('残局局面 perft(2) = 191', L.perft(pos3, 2), 191);
  eq('残局局面 perft(3) = 2812', L.perft(pos3, 3), 2812);
  // 升变局面
  const pos4 = L.fromFEN('r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1');
  eq('升变局面 perft(1) = 6', L.perft(pos4, 1), 6);
  eq('升变局面 perft(2) = 264', L.perft(pos4, 2), 264);
  eq('升变局面 perft(3) = 9467', L.perft(pos4, 3), 9467);
}

console.log('== FEN 读写 ==');
{
  const s = L.initialState();
  eq('初始 FEN', L.toFEN(s),
    'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1');
  const fen = 'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1';
  eq('FEN 往返一致', L.toFEN(L.fromFEN(fen)), fen);
}

console.log('== 兵的走法 ==');
{
  let s = L.initialState();
  check('e2-e4 双步合法', hasMove(s, 'e2', 'e4'));
  check('e2-e5 三步不合法', !hasMove(s, 'e2', 'e5'));
  check('兵不能斜走空格 e2-d3', !hasMove(s, 'e2', 'd3'));
  check('兵不能后退 e2-e1', !hasMove(s, 'e2', 'e1'));
  s = play(s, 'e2', 'e4');
  eq('双步后吃过路兵目标格 e3', L.squareName(s.enPassant.r, s.enPassant.c), 'e3');
  check('轮到黑方', s.turn === 'b');
  s = play(s, 'a7', 'a6');
  check('单步后无吃过路兵目标', s.enPassant === null);
  check('已走过的兵不能再双步 e4-e6', !hasMove(s, 'e4', 'e6'));
}

console.log('== 吃过路兵 ==');
{
  let s = L.initialState();
  s = play(s, 'e2', 'e4'); s = play(s, 'a7', 'a6');
  s = play(s, 'e4', 'e5'); s = play(s, 'd7', 'd5');
  check('e5xd6 吃过路兵合法', hasMove(s, 'e5', 'd6'));
  const m = L.findMove(s, 'e5', 'd6');
  check('标记为 enPassant', m.enPassant === true);
  s = L.applyMove(s, m);
  const d6 = L.parseSquare('d6'), d5 = L.parseSquare('d5');
  eq('白兵落在 d6', s.board[d6.r][d6.c], 'P');
  eq('被吃的黑兵从 d5 消失', s.board[d5.r][d5.c], null);
  // 过期：不马上吃就不能再吃
  let s2 = L.initialState();
  s2 = play(s2, 'e2', 'e4'); s2 = play(s2, 'a7', 'a6');
  s2 = play(s2, 'e4', 'e5'); s2 = play(s2, 'd7', 'd5');
  s2 = play(s2, 'g1', 'f3'); s2 = play(s2, 'a6', 'a5');
  check('隔一回合后不能再吃过路兵', !hasMove(s2, 'e5', 'd6'));
  // 吃过路兵暴露王（横线钉子）：白王 a5、白兵 b5、黑兵 c5、黑车 h5
  const pin = L.fromFEN('8/8/8/KPp4r/8/8/8/7k w - c6 0 1');
  check('吃过路兵会暴露王时不合法', !hasMove(pin, 'b5', 'c6'));
  check('该局面兵可正常前进 b5-b6', hasMove(pin, 'b5', 'b6'));
}

console.log('== 王车易位 ==');
{
  const open = L.fromFEN('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1');
  check('白短易位 O-O 合法', hasMove(open, 'e1', 'g1'));
  check('白长易位 O-O-O 合法', hasMove(open, 'e1', 'c1'));
  let s = play(open, 'e1', 'g1');
  eq('易位后王在 g1', s.board[7][6], 'K');
  eq('易位后车在 f1', s.board[7][5], 'R');
  eq('易位后 e1 空', s.board[7][4], null);
  eq('易位后 h1 空', s.board[7][7], null);
  check('易位后白方易位权消失', !s.castling.K && !s.castling.Q);
  check('黑方易位权不受影响', s.castling.k && s.castling.q);
  s = play(s, 'e8', 'c8');
  eq('黑长易位后王在 c8', s.board[0][2], 'k');
  eq('黑长易位后车在 d8', s.board[0][3], 'r');

  // 穿越被攻击格：黑车 f8 攻击 f1，短易位不合法，长易位合法
  const transit = L.fromFEN('5r2/8/8/8/8/8/8/R3K2R w KQ - 0 1');
  check('穿越被攻击格 f1 时短易位不合法', !hasMove(transit, 'e1', 'g1'));
  check('长易位不受影响仍合法', hasMove(transit, 'e1', 'c1'));
  // 落入被攻击格：黑车 g8 攻击 g1
  const into = L.fromFEN('6r1/8/8/8/8/8/8/R3K2R w KQ - 0 1');
  check('落入被攻击格 g1 时短易位不合法', !hasMove(into, 'e1', 'g1'));
  // 被将军时不能易位：黑车 e8 将军
  const inCheck = L.fromFEN('4r3/8/8/8/8/8/8/R3K2R w KQ - 0 1');
  check('被将军时短易位不合法', !hasMove(inCheck, 'e1', 'g1'));
  check('被将军时长易位不合法', !hasMove(inCheck, 'e1', 'c1'));
  // 中间有子挡住
  const blocked = L.fromFEN('r3k2r/8/8/8/8/8/8/R3KB1R w KQkq - 0 1');
  check('象挡在 f1 时短易位不合法', !hasMove(blocked, 'e1', 'g1'));
  check('长易位仍合法', hasMove(blocked, 'e1', 'c1'));
  // 王动过之后不能易位
  let moved = L.fromFEN('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1');
  moved = play(moved, 'e1', 'e2'); moved = play(moved, 'a8', 'a7');
  moved = play(moved, 'e2', 'e1'); moved = play(moved, 'a7', 'a8');
  check('王动过再回来也不能易位', !hasMove(moved, 'e1', 'g1') && !hasMove(moved, 'e1', 'c1'));
  // 车动过只失去那一侧
  let rookMoved = L.fromFEN('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1');
  rookMoved = play(rookMoved, 'h1', 'h2'); rookMoved = play(rookMoved, 'a8', 'a7');
  rookMoved = play(rookMoved, 'h2', 'h1'); rookMoved = play(rookMoved, 'a7', 'a8');
  check('h 车动过后短易位不合法', !hasMove(rookMoved, 'e1', 'g1'));
  check('h 车动过后长易位仍合法', hasMove(rookMoved, 'e1', 'c1'));
}
{
  // 黑后吃掉 h1 车，白方失去短易位权
  let s = L.fromFEN('4k3/8/8/8/8/8/7q/R3K2R b KQ - 0 1');
  s = play(s, 'h2', 'h1');
  check('车被吃后短易位权消失', !s.castling.K);
  check('车被吃后长易位权保留', s.castling.Q);
  check('此时短易位不合法', !hasMove(s, 'e1', 'g1'));
}

console.log('== 兵升变 ==');
{
  const s = L.fromFEN('8/P7/8/8/8/8/k6K/8 w - - 0 1');
  const promos = L.generateLegalMoves(s).filter(m => m.promotion);
  eq('升变有 4 种选择（后/车/象/马）', promos.length, 4);
  check('可升后', hasMove(s, 'a7', 'a8', 'q'));
  check('可升马', hasMove(s, 'a7', 'a8', 'n'));
  check('不选升变子不能走到 a8', !hasMove(s, 'a7', 'a8'));
  const after = play(s, 'a7', 'a8', 'q');
  eq('升变后 a8 是白后', after.board[0][0], 'Q');
  // 吃子升变
  const cap = L.fromFEN('1r6/P7/8/8/8/8/k6K/8 w - - 0 1');
  check('吃子升变 axb8=Q 合法', hasMove(cap, 'a7', 'b8', 'q'));
  const capAfter = play(cap, 'a7', 'b8', 'n');
  eq('吃子升马后 b8 是白马', capAfter.board[0][1], 'N');
  // 黑兵升变
  const black = L.fromFEN('k7/8/8/8/8/8/K6p/8 b - - 0 1');
  check('黑兵可升变 h1=Q', hasMove(black, 'h2', 'h1', 'q'));
}

console.log('== 将军 / 将死 / 逼和 ==');
{
  // Fool's mate：1.f3 e5 2.g4 Qh4#
  let s = L.initialState();
  s = play(s, 'f2', 'f3'); s = play(s, 'e7', 'e5');
  s = play(s, 'g2', 'g4');
  check('Qh4 是合法步', hasMove(s, 'd8', 'h4'));
  const mateMove = L.findMove(s, 'd8', 'h4');
  eq('记谱为 Qh4#', L.moveToSAN(s, mateMove), 'Qh4#');
  s = L.applyMove(s, mateMove);
  const st = L.gameStatus(s);
  check('Fool\'s mate 判定将死', st.over && st.result === 'checkmate');
  eq('Fool\'s mate 胜方是黑方', st.winner, 'b');
  eq('被将死方无合法步', st.legalCount, 0);

  // 将军但可解：黑后 h4 将军，白兵 g3 挡住
  let s2 = L.initialState();
  s2 = play(s2, 'f2', 'f3'); s2 = play(s2, 'e7', 'e5');
  s2 = play(s2, 'a2', 'a3'); s2 = play(s2, 'd8', 'h4');
  const st2 = L.gameStatus(s2);
  check('被将军状态判定', st2.result === 'check' && st2.inCheck && !st2.over);
  check('解将步 g2-g3 合法', hasMove(s2, 'g2', 'g3'));
  check('不解将的步 a3-a4 不合法', !hasMove(s2, 'a3', 'a4'));
  check('送王步 e1-e2 不合法（仍被攻击/被自家兵挡）', !hasMove(s2, 'e1', 'e2'));

  // 逼和：黑王 h8，白后 f7、白王 g6，轮黑走
  const stale = L.fromFEN('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1');
  const st3 = L.gameStatus(stale);
  check('逼和判定（无合法步且未被将军）', st3.over && st3.result === 'stalemate');
  check('逼和时未被将军', !st3.inCheck);
  eq('逼和无胜方', st3.winner, null);

  // 底线将死构造：白车 a8 将死黑王（黑王被自家兵堵住）
  const backRank = L.fromFEN('R5k1/5ppp/8/8/8/8/8/6K1 b - - 0 1');
  const st4 = L.gameStatus(backRank);
  check('底线将死判定', st4.result === 'checkmate' && st4.winner === 'w');

  // 双王局面判和（子力不足）
  const kvk = L.fromFEN('8/8/4k3/8/8/3K4/8/8 w - - 0 1');
  eq('双王局面判和', L.gameStatus(kvk).result, 'draw');
  const knvk = L.fromFEN('8/8/4k3/8/8/3K1N2/8/8 w - - 0 1');
  eq('王+马对王判和', L.gameStatus(knvk).result, 'draw');
}

console.log('== 钉子与送王 ==');
{
  // 白车 e2 被黑车 e8 钉在白王 e1 前面，只能沿 e 线走
  const pin = L.fromFEN('4r3/8/8/8/8/8/4R3/4K2k w - - 0 1');
  check('被钉住的车不能横走 e2-d2', !hasMove(pin, 'e2', 'd2'));
  check('被钉住的车可沿线走 e2-e5', hasMove(pin, 'e2', 'e5'));
  check('被钉住的车可吃钉子 e2xe8', hasMove(pin, 'e2', 'e8'));
  // 王不能走进被攻击格、不能与对方王相邻
  const kings = L.fromFEN('8/8/8/8/8/4k3/8/4K3 w - - 0 1');
  check('王不能走到对方王旁边 e1-e2', !hasMove(kings, 'e1', 'e2'));
  check('王不能斜走到对方王旁边 e1-d2', !hasMove(kings, 'e1', 'd2'));
  check('王可退到安全格 e1-d1', hasMove(kings, 'e1', 'd1'));
  // 马的走法
  const knight = L.fromFEN('8/8/8/8/3N4/8/8/K6k w - - 0 1');
  eq('空旷处马有 8 个落点', L.legalMovesFrom(knight, 4, 3).length, 8);
}

console.log('== AI ==');
{
  const s = L.initialState();
  const t0 = Date.now();
  const m = L.findBestMove(s, { depth: 3, randomness: 0 });
  const elapsed = Date.now() - t0;
  check('AI 在初始局面给出合法步', !!m && L.generateLegalMoves(s).some(x =>
    x.from.r === m.from.r && x.from.c === m.from.c &&
    x.to.r === m.to.r && x.to.c === m.to.c && x.promotion === m.promotion));
  console.log('    AI 深度3 初始局面耗时 ' + elapsed + 'ms，走法 ' +
    L.squareName(m.from.r, m.from.c) + '->' + L.squareName(m.to.r, m.to.c));
  check('AI 单步耗时 < 1500ms', elapsed < 1500, elapsed + 'ms');

  // 中局局面耗时
  const mid = L.fromFEN('r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1');
  const t1 = Date.now();
  const m2 = L.findBestMove(mid, { depth: 3, randomness: 15 });
  const elapsed2 = Date.now() - t1;
  check('AI 在中局给出合法步', !!m2);
  console.log('    AI 深度3 中局(Kiwipete)耗时 ' + elapsed2 + 'ms');
  check('AI 中局单步耗时 < 1500ms', elapsed2 < 1500, elapsed2 + 'ms');

  // AI 应能找到一步将死（黑后 h4#）
  let mate = L.initialState();
  mate = play(mate, 'f2', 'f3'); mate = play(mate, 'e7', 'e5');
  mate = play(mate, 'g2', 'g4');
  const mateMove = L.findBestMove(mate, { depth: 2, randomness: 0 });
  const afterMate = L.applyMove(mate, mateMove);
  eq('AI 能找到一步将死', L.gameStatus(afterMate).result, 'checkmate');

  // AI 应吃掉送上门的后（白后悬空在 d5，黑兵 c6 可吃；深度2应吃）
  const freeQueen = L.fromFEN('4k3/8/2p5/3Q4/8/8/8/4K3 b - - 0 1');
  const capMove = L.findBestMove(freeQueen, { depth: 2, randomness: 0 });
  check('AI 吃掉悬空的后', capMove.captured === 'Q',
    '实际走 ' + L.squareName(capMove.from.r, capMove.from.c) + '->' +
    L.squareName(capMove.to.r, capMove.to.c));
}

console.log('== 随机走法对 AI（至少 30 步，每步合法、无报错）==');
{
  const rand = seededRandom(20261212);
  let totalPlies = 0;
  let games = 0;
  let maxAiMs = 0;
  let allLegal = true;
  while (totalPlies < 60 && games < 10) {
    games++;
    let s = L.initialState();
    while (!L.gameStatus(s).over && totalPlies < 60) {
      const legal = L.generateLegalMoves(s);
      let move;
      if (s.turn === 'w') {
        move = legal[Math.floor(rand() * legal.length)]; // 白方随机合法步
      } else {
        const t = Date.now();
        move = L.findBestMove(s, { depth: 3, randomness: 15 }); // 黑方 AI
        maxAiMs = Math.max(maxAiMs, Date.now() - t);
      }
      const isLegal = legal.some(x =>
        x.from.r === move.from.r && x.from.c === move.from.c &&
        x.to.r === move.to.r && x.to.c === move.to.c &&
        x.promotion === move.promotion);
      if (!isLegal) { allLegal = false; break; }
      s = L.applyMove(s, move);
      totalPlies++;
    }
    console.log('    第 ' + games + ' 局结束/截断，累计 ' + totalPlies + ' 步，状态 ' +
      L.gameStatus(s).result);
  }
  check('随机对 AI 累计至少 30 步', totalPlies >= 30, '实际 ' + totalPlies + ' 步');
  check('随机对 AI 每步都合法', allLegal);
  console.log('    AI 对弈中单步最长耗时 ' + maxAiMs + 'ms');
  check('AI 对弈单步耗时 < 1500ms', maxAiMs < 1500, maxAiMs + 'ms');
}

console.log('== AI 自对弈冒烟（深度2，40 步）==');
{
  let s = L.initialState();
  let plies = 0;
  let ok = true;
  try {
    while (!L.gameStatus(s).over && plies < 40) {
      const move = L.findBestMove(s, { depth: 2, randomness: 20 });
      if (!move) break;
      s = L.applyMove(s, move);
      plies++;
    }
  } catch (e) {
    ok = false;
    console.log('    自对弈异常: ' + e.message);
  }
  check('AI 自对弈无报错', ok);
  check('AI 自对弈至少走 20 步或正常终局', plies >= 20 || L.gameStatus(s).over,
    '实际 ' + plies + ' 步');
  console.log('    自对弈 ' + plies + ' 步，状态 ' + L.gameStatus(s).result);
}

console.log('');
if (failures > 0) {
  console.log('FAIL: ' + failures + ' / ' + count + ' 个用例失败');
  process.exit(1);
}
console.log('PASS: 全部 ' + count + ' 个用例通过');
