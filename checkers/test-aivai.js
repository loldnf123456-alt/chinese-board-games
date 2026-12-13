'use strict';
/*
 * 中国跳棋「电脑对电脑」观战模式冒烟测试：node test-aivai.js
 * 用 logic.js 现有 AI（chooseAiMove）让红蓝双方自对弈整局，
 * 与网页观战模式同一套走子方式（history 取最近 40 个局面防重复），
 * 断言：每步合法、无报错、棋子守恒且不重叠，
 * 每局以一方全部进入对面营地分胜负，或达 500 步上限判和。
 */
const L = require('./logic.js');

const MAX_STEPS = 500; // 与网页观战模式一致：最大 500 步未分胜负判和
const GAMES = 3;

let failures = 0;
function ok(cond, name) {
  if (!cond) {
    failures++;
    console.error('FAIL: ' + name);
  }
}
function seeded(seed) {
  let x = seed >>> 0;
  return function () {
    x = (x * 1103515245 + 12345) % 2147483648;
    return x / 2147483648;
  };
}

for (let g = 1; g <= GAMES; g++) {
  const rng = seeded(20261212 + g * 7919);
  let state = L.createInitialState();
  const history = [L.boardHash(state)];
  let jumpMoves = 0;   // 跳跃步数
  let chainMoves = 0;  // 连跳（≥2 跳）步数
  let maxJumps = 0;
  let passes = 0;      // 无路可走跳过（理论上极少）
  let illegal = null;

  try {
    while (!state.winner && state.moveCount < MAX_STEPS) {
      const side = state.turn;
      const move = L.chooseAiMove(state, side, { rng, history: history.slice(-40) });
      if (!move) { // 与网页一致：无路可走跳过一手，步数照计
        passes++;
        state = L.cloneState(state);
        state.moveCount++;
        state.turn = L.OPPONENT[side];
        history.push(L.boardHash(state));
        continue;
      }
      if (!L.isLegalMove(state, move)) { illegal = move; break; }
      if (move.type === 'jump') {
        jumpMoves++;
        if (move.jumps > 1) chainMoves++;
        maxJumps = Math.max(maxJumps, move.jumps);
      }
      state = L.applyMove(state, move); // 非法走法会抛错
      history.push(L.boardHash(state));
    }
  } catch (e) {
    failures++;
    console.error('FAIL: 第 ' + g + ' 局自对弈抛错: ' + (e && e.stack || e));
    continue;
  }

  const draw = !state.winner && state.moveCount >= MAX_STEPS;
  ok(!illegal, '第 ' + g + ' 局无非法走法' + (illegal ? '（' + JSON.stringify(illegal) + '）' : ''));
  ok(!!state.winner || draw, '第 ' + g + ' 局正常结束（分胜负或达 ' + MAX_STEPS + ' 步上限）');
  ok(state.pieces.player.length === 10 && state.pieces.ai.length === 10,
     '第 ' + g + ' 局双方各 10 子守恒');
  const all = state.pieces.player.concat(state.pieces.ai);
  ok(new Set(all).size === 20, '第 ' + g + ' 局 20 子无重叠');
  ok(all.every(k => L.isOnBoard(k)), '第 ' + g + ' 局所有棋子都在棋盘内');
  if (state.winner) {
    ok(L.countInTarget(state, state.winner) === 10,
       '第 ' + g + ' 局胜者 10 子全部进入对面营地');
  }

  console.log(
    '第 ' + g + ' 局: ' + (draw ? '和棋（' + MAX_STEPS + ' 步上限判和）'
      : (state.winner === 'player' ? '红方' : '蓝方') + '获胜')
    + '，共 ' + state.moveCount + ' 步'
    + '，红方进营 ' + L.countInTarget(state, 'player') + '/10'
    + '，蓝方进营 ' + L.countInTarget(state, 'ai') + '/10'
    + '，跳跃 ' + jumpMoves + ' 步（连跳 ' + chainMoves + ' 步，最多一手 ' + maxJumps + ' 跳）'
    + (passes ? '，无路可走跳过 ' + passes + ' 手' : '')
  );
}

if (failures > 0) {
  console.error('FAILED: ' + failures + ' 项断言失败');
  process.exit(1);
}
console.log('PASS AI 自对弈 ' + GAMES + ' 整局全部正常结束（上限 ' + MAX_STEPS + ' 步判和），无非法走法、无报错');
