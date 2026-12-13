'use strict';
/*
 * 中国象棋「电脑对电脑」观战模式冒烟测试
 * 用法（在项目根目录 board-games/ 下）：node xiangqi/test-aivai.js
 * 或在本目录下：node test-aivai.js
 * 让现有 AI（与观战模式相同参数：搜索深度 2 层）红黑自对弈一整局，
 * 到分胜负或达 300 步（半步计）上限判和；断言每步合法、无报错。
 */
const assert = require('assert');
const X = require('./logic.js');

const MAX_PLIES = 300; // 与 index.html 观战模式一致

let board = X.createInitialBoard();
let turn = 'r'; // 红方先行
let plies = 0;
let captures = 0;
let maxMoveMs = 0;
let result = null; // { winner: 'r'|'b'|null, reason }
const t0 = Date.now();

while (plies < MAX_PLIES) {
  const status = X.gameStatus(board, turn);
  assert(!status.over, '第 ' + plies + ' 步时局面已结束却仍在走棋：' + JSON.stringify(status));

  const legal = X.generateLegalMoves(board, turn);
  assert(legal.length > 0, '第 ' + plies + ' 步轮到 ' + turn + ' 却无合法步但 gameStatus 未判结束');

  const moveStart = Date.now();
  const res = X.findBestMove(board, turn, { maxDepth: 2, timeLimitMs: 800 });
  maxMoveMs = Math.max(maxMoveMs, Date.now() - moveStart);

  assert(res && res.move, '第 ' + plies + ' 步 AI 未返回走法（轮到 ' + turn + '）');
  const move = res.move;
  assert.strictEqual(move.piece && move.piece[0], turn,
    '第 ' + plies + ' 步 AI 走了对方的棋子：' + JSON.stringify(move));
  assert(legal.some(m => m.from.x === move.from.x && m.from.y === move.from.y &&
                         m.to.x === move.to.x && m.to.y === move.to.y),
    '第 ' + plies + ' 步 AI 走法非法：' + JSON.stringify(move));
  // 落点棋子记录应与棋盘一致（吃子记录正确）
  assert.strictEqual(move.captured || null, board[move.to.y][move.to.x] || null,
    '第 ' + plies + ' 步吃子记录与棋盘不一致');

  if (move.captured) captures++;
  board = X.applyMove(board, move);
  plies++;
  turn = X.opponent(turn);

  assert(X.findKing(board, 'r') && X.findKing(board, 'b'),
    '第 ' + plies + ' 步后将/帅被吃（应以将死/困毙结束）');
  assert(!X.kingsFacing(board), '第 ' + plies + ' 步后将帅照面');

  const after = X.gameStatus(board, turn);
  if (after.over) {
    result = { winner: after.winner, reason: after.reason };
    break;
  }
}

if (!result) {
  assert.strictEqual(plies, MAX_PLIES, '未分胜负时应正好走满步数上限');
  result = { winner: null, reason: 'ply-limit-draw' };
}

const elapsedMs = Date.now() - t0;
const winnerText = result.winner === 'r' ? '红方获胜'
  : result.winner === 'b' ? '黑方获胜' : '和棋（300 步上限判和）';
console.log('AI vs AI 自对弈完成：' + winnerText +
  ' · 原因 ' + result.reason +
  ' · 共 ' + plies + ' 步（半步计，上限 ' + MAX_PLIES + '）' +
  ' · 吃子 ' + captures + ' 次' +
  ' · 总耗时 ' + elapsedMs + 'ms · 单步最长 ' + maxMoveMs + 'ms');
console.log('PASS: aivai smoke test (1 full game, all ' + plies + ' moves legal)');
