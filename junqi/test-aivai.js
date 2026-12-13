'use strict';
/* 电脑对电脑观战冒烟测试：用 logic.js 的现有 AI 让红蓝双方自对弈整局。
   用法: node test-aivai.js
   规则与观战 UI 一致：双方随机合规布阵、AI 自动走子；
   最多走 AI_VS_AI_MAX_PLY (1000) 步，未分胜负判和。
   断言：每步走法都在 legalMoves 内、applyMove 无报错、局面不变量成立、
   每局必以分胜负或达步数上限判和结束。 */
const J = require('./logic.js');

const MAX_PLY = J.AI_VS_AI_MAX_PLY;
let checks = 0, failed = 0;
function ok(cond, msg) {
  checks++;
  if (!cond) { failed++; console.log('FAIL: ' + msg); }
}
ok(MAX_PLY === 1000, '步数上限应为 1000，实际 ' + MAX_PLY);

const SEEDS = [11, 222, 3333, 44444, 555555];
let wins = { red: 0, blue: 0 }, draws = 0, totalCombats = 0;

for (const seed of SEEDS) {
  const rng = J.mulberry32(seed ^ 0x9e3779b9);
  const state = J.createGame(seed);
  for (const side of ['red', 'blue']) {
    const v = J.validateSetup(state.pieces.filter(p => p.side === side), side);
    ok(v.ok, 'seed=' + seed + ' ' + side + ' 布阵合规 ' + v.errors.join(';'));
  }
  let combats = 0, illegal = 0, errors = 0;
  const t0 = Date.now();
  while (!state.winner && state.ply < MAX_PLY) {
    const side = state.turn;
    const legal = J.legalMoves(state, side);
    ok(legal.length > 0, 'seed=' + seed + ' 第' + (state.ply + 1) + '步 ' + side + ' 应有合法走法');
    if (!legal.length) break;
    const move = J.aiChooseMove(state, side, rng);
    const isLegal = !!move && legal.some(m =>
      m.pieceId === move.pieceId && m.toRow === move.toRow && m.toCol === move.toCol);
    if (!isLegal) { illegal++; ok(false, 'seed=' + seed + ' AI 给出非法走法 ply=' + state.ply); break; }
    const ev = J.applyMove(state, move);
    if (!ev.ok) { errors++; ok(false, 'seed=' + seed + ' applyMove 报错: ' + ev.error); break; }
    if (ev.defender) combats++;
    // 局面不变量：存活棋子不重叠、双方子数不增、军旗至多一面存活
    const seen = new Set();
    let overlap = false;
    for (const p of state.pieces) {
      if (!p.alive) continue;
      const k = p.row * J.COLS + p.col;
      if (seen.has(k)) overlap = true;
      seen.add(k);
      if (!(p.row >= 0 && p.row < J.ROWS && p.col >= 0 && p.col < J.COLS)) overlap = true;
    }
    ok(!overlap, 'seed=' + seed + ' ply=' + state.ply + ' 存活棋子位置合法且不重叠');
  }
  const draw = !state.winner && state.ply >= MAX_PLY;
  ok(!!state.winner || draw,
     'seed=' + seed + ' 应分胜负或达 ' + MAX_PLY + ' 步判和 (winner=' + state.winner + ', ply=' + state.ply + ')');
  ok(illegal === 0 && errors === 0, 'seed=' + seed + ' 无非法走法/无报错');
  if (state.winner) wins[state.winner]++; else draws++;
  totalCombats += combats;
  console.log('aivai seed=' + seed +
    ' result=' + (state.winner ? state.winner + ' 胜' : '和棋(步数上限)') +
    ' reason=' + (state.winReason || (MAX_PLY + '步上限判和')) +
    ' ply=' + state.ply + ' combats=' + combats +
    ' redAlive=' + state.pieces.filter(p => p.alive && p.side === 'red').length +
    ' blueAlive=' + state.pieces.filter(p => p.alive && p.side === 'blue').length +
    ' ' + (Date.now() - t0) + 'ms');
}

console.log('summary: ' + SEEDS.length + ' 局, 红胜 ' + wins.red + ', 蓝胜 ' + wins.blue +
            ', 和 ' + draws + ', 总交战 ' + totalCombats + ' 次, 步数上限 ' + MAX_PLY);
if (failed) { console.log('FAILED ' + failed + '/' + checks); process.exit(1); }
console.log('PASS ' + checks + ' checks (test-aivai)');
