'use strict';
/*
 * 电脑对电脑观战冒烟测试：node test-aivai.js 直接跑
 * 用 logic.js 让 AI（深度 2，与观战模式一致）自对弈至少 1 整局，
 * 直到将死/逼和/子力不足判和，或达观战上限 300 步（半步计）判和。
 * 断言：每步都是合法步（含升变选子）、无报错、必然终止且不超过 300 步。
 * 全过打印 PASS 与结果，失败 exit 1。
 */
const L = require('./logic.js');

const MAX_PLIES = 300; // 与 index.html 观战模式一致

let failures = 0;
function check(name, cond, detail) {
  if (cond) {
    console.log('  ok - ' + name);
  } else {
    failures++;
    console.log('  FAIL - ' + name + (detail !== undefined ? '  (' + detail + ')' : ''));
  }
}

function sameMove(a, b) {
  return a.from.r === b.from.r && a.from.c === b.from.c &&
    a.to.r === b.to.r && a.to.c === b.to.c &&
    (a.promotion || null) === (b.promotion || null);
}

console.log('== AI 自对弈整局（深度2，上限 ' + MAX_PLIES + ' 步）==');
let state = L.initialState();
let plies = 0;
let promotions = 0;
let captures = 0;
let illegal = null;
let error = null;
let maxMoveMs = 0;
const sanList = [];
const t0 = Date.now();

try {
  while (!L.gameStatus(state).over && plies < MAX_PLIES) {
    const legal = L.generateLegalMoves(state);
    const t = Date.now();
    const move = L.findBestMove(state, { depth: 2, randomness: 25 });
    maxMoveMs = Math.max(maxMoveMs, Date.now() - t);
    if (!move) {
      illegal = '第 ' + (plies + 1) + ' 步 AI 未给出走法，但局面未终局';
      break;
    }
    if (!legal.some(m => sameMove(m, move))) {
      illegal = '第 ' + (plies + 1) + ' 步非法走法 ' +
        L.squareName(move.from.r, move.from.c) + '->' +
        L.squareName(move.to.r, move.to.c) +
        (move.promotion ? '=' + move.promotion : '') +
        '，局面 ' + L.toFEN(state);
      break;
    }
    if (move.promotion) promotions++;
    if (move.captured) captures++;
    sanList.push(L.moveToSAN(state, move));
    state = L.applyMove(state, move);
    plies++;
  }
} catch (e) {
  error = e;
}

const elapsed = Date.now() - t0;
const st = L.gameStatus(state);
const capDraw = !st.over && plies >= MAX_PLIES;
const resultText = st.result === 'checkmate'
  ? '将死，' + (st.winner === 'w' ? '白方' : '黑方') + '电脑获胜'
  : st.result === 'stalemate' ? '逼和判和'
  : st.result === 'draw' ? '子力不足判和'
  : capDraw ? '达 ' + MAX_PLIES + ' 步上限判和'
  : '未终止（异常）';

console.log('    结果: ' + resultText);
console.log('    步数: ' + plies + ' 步（半步计），吃子 ' + captures +
  ' 次，升变 ' + promotions + ' 次');
console.log('    最后一步: ' + (sanList[sanList.length - 1] || '无') +
  '，终局 FEN: ' + L.toFEN(state));
console.log('    总耗时 ' + elapsed + 'ms，AI 单步最长 ' + maxMoveMs + 'ms');

check('自对弈无报错', !error, error && error.message);
check('每步都是合法步（含升变选子）', !illegal, illegal || undefined);
check('整局必然终止（终局或达步数上限）', st.over || capDraw,
  '状态 ' + st.result + '，步数 ' + plies);
check('步数不超过上限 ' + MAX_PLIES, plies <= MAX_PLIES, '实际 ' + plies);
check('至少走完 10 步（不是开局即崩）', plies >= 10, '实际 ' + plies);
check('AI 单步耗时 < 1500ms（观战不卡界面）', maxMoveMs < 1500, maxMoveMs + 'ms');

console.log('');
if (failures > 0) {
  console.log('FAIL: ' + failures + ' 项断言失败');
  process.exit(1);
}
console.log('PASS: AI 自对弈 1 整局完成（' + resultText + '，' + plies + ' 步），无非法走法、无报错');
