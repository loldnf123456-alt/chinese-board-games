'use strict';
/* 德州扑克 logic.js 单元测试：node test.js */
const L = require('./logic.js');

let count = 0;
let failures = 0;
function ok(cond, name) {
  count++;
  if (!cond) {
    failures++;
    console.error('FAIL: ' + name);
  }
}
function eq(actual, expected, name) {
  ok(actual === expected, name + ' (expected ' + expected + ', got ' + actual + ')');
}
function seeded(seed) {
  let x = seed >>> 0;
  return function () {
    x = (x * 1103515245 + 12345) % 2147483648;
    return x / 2147483648;
  };
}
/* 牌面简写："As" "Td" "9h" "2c" */
function cards(str) {
  const suitMap = { s: 0, h: 1, c: 2, d: 3 };
  const rankMap = { T: 10, J: 11, Q: 12, K: 13, A: 14 };
  return str.trim().split(/\s+/).map(t => ({
    s: suitMap[t[1]],
    r: rankMap[t[0]] || +t[0]
  }));
}
function cat(str) { return L.evaluate(cards(str)).category; }
function beats(a, b, name) {
  eq(L.compareHands(L.evaluate(cards(a)), L.evaluate(cards(b))), 1, name);
}

/* ---- 牌型类别 ---- */
eq(cat('As Ks Qs Js Ts 2d 3c'), 8, '皇家同花顺');
eq(cat('9s 8s 7s 6s 5s 2d 3c'), 8, '同花顺');
eq(cat('As 2s 3s 4s 5s 9d Kc'), 8, 'A-2-3-4-5 同花顺（轮子）');
eq(cat('As Ad Ac Ah Ks 2d 3c'), 7, '四条');
eq(cat('As Ad Ac Ks Kd 2c 3h'), 6, '葫芦');
eq(cat('As Ad Ac Ks Kd Kc 3h'), 6, '两组三条取大葫芦');
eq(cat('As Ks 9s 5s 2s 3d 4c'), 5, '同花');
eq(cat('As Kd Qc Jh Ts 2d 3c'), 4, '顺子');
eq(cat('As 2d 3c 4h 5s 9d Kc'), 4, '轮子顺子');
eq(cat('As Ad Ac Ks Qd 2c 3h'), 3, '三条');
eq(cat('As Ad Ks Kd Qc 2h 3d'), 2, '两对');
eq(cat('As Ad Ks Qd Jc 2h 3d'), 1, '一对');
eq(cat('As Kd Qc Jh 9s 2d 3c'), 0, '高牌');
eq(cat('As Ks Qs Js 9s 2d 3c'), 5, '同花非顺判同花');
eq(cat('As Ad Ks Kd Qc Qh 3d'), 2, '三对取最大两对');

/* ---- 牌型大小与踢脚 ---- */
beats('9s 8s 7s 6s 5s 2d 3c', 'As Ad Ac Ah Ks 2d 3c', '同花顺 > 四条');
beats('As Ad Ac Ah 2s 3d 4c', 'Ks Kd Kc Kh As 2d 3c', '四 A > 四 K');
beats('As Ad Ac Ah Ks 2d 3c', 'As Ad Ac Ah Qs 2d 3c', '四条比踢脚');
beats('As Ad Ac 2s 2d 3c 4h', 'Ks Kd Kc As Ad 3c 4h', '葫芦先比三条');
beats('As Ad Ac Ks Kd Kc 3h', 'As Ad Ac Qs Qd 2c 3h', '双三条葫芦比对子部分');
beats('As Ks 9s 5s 2s 3d 4c', 'Ks Qs 9s 5s 2s 3d 4c', '同花比最大张');
beats('6s 5d 4c 3h 2s 9d Kc', 'As 2d 3c 4h 5s 9d Kc', '6 高顺 > 轮子顺');
beats('As Ad Ac Ks Qd 2c 3h', 'As Ad Ac Ks Jd 2c 3h', '三条比踢脚');
beats('As Ad Ks Kd Qc 2h 3d', 'As Ad Qs Qd Kc 2h 3d', '两对先比大对');
beats('As Ad Ks Kd Qc 2h 3d', 'As Ad Ks Kd Jc 2h 3d', '两对比踢脚');
beats('As Ad Ks Qd Jc 2h 3d', 'As Ad Ks Qd Tc 2h 3d', '一对比踢脚');
beats('Ks Kd As Qd Jc 2h 3d', 'Qs Qd As Kd Jc 2h 3d', '对 K > 对 Q');
beats('As Kd Qc Jh 9s 2d 3c', 'As Kd Qc Jh 8s 2d 3c', '高牌逐张比');
eq(L.compareHands(L.evaluate(cards('As Kd Qc Jh Ts 2d 3c')),
                  L.evaluate(cards('Ah Ks Qd Jc Th 2s 3d'))), 0, '相同顺子平局');
eq(L.compareHands(L.evaluate(cards('As Ad Ks Qd Jc 9h 3d')),
                  L.evaluate(cards('Ah Ac Kd Qh Js 8c 2d'))), 0, '对 A 同踢脚平局（第六张不算）');

/* ---- 边池分层 ---- */
{
  // 三人投入 50/100/100，一人弃牌投入 20
  const pots = L.buildPots([
    { totalBet: 50, folded: false },
    { totalBet: 100, folded: false },
    { totalBet: 100, folded: false },
    { totalBet: 20, folded: true }
  ]);
  eq(pots.reduce((n, p) => n + p.amount, 0), 270, '边池总和 = 总投入');
  eq(pots[0].amount, 80, '第一层 20×4=80');
  eq(pots[0].eligible.join(','), '0,1,2', '第一层弃牌者无资格');
  eq(pots[1].amount, 90, '第二层 30×3=90');
  eq(pots[2].amount, 100, '第三层 50×2=100');
  eq(pots[2].eligible.join(','), '1,2', '第三层只有投入 100 者有资格');
}
{
  const pots = L.buildPots([
    { totalBet: 100, folded: false },
    { totalBet: 100, folded: false },
    { totalBet: 0, folded: true },
    { totalBet: 0, folded: true }
  ]);
  eq(pots.length, 1, '等额投入只有一个池');
  eq(pots[0].amount, 200, '池金额正确');
}

/* ---- 开局与盲注 ---- */
{
  let s = L.createTable();
  s = L.startHand(s, seeded(1));
  eq(s.button, 0, '第一手庄家 0 号');
  eq(s.players[1].bet, 10, '小盲 10');
  eq(s.players[2].bet, 20, '大盲 20');
  eq(s.players[1].stack, 990, '小盲筹码扣除');
  eq(s.toAct, 3, '翻牌前 UTG 先行动');
  eq(s.currentBet, 20, '当前注 = 大盲');
  ok(s.players.every(p => p.hole.length === 2), '每人 2 张底牌');
  const allCards = s.players.flatMap(p => p.hole).concat(s.deck);
  eq(allCards.length, 52, '牌总数 52');
  eq(new Set(allCards.map(c => c.s + '-' + c.r)).size, 52, '无重复牌');
  eq(L.potTotal(s), 30, '底池 30');

  const legal = L.legalActions(s, 3);
  ok(!legal.canCheck, '面对大盲不能让牌');
  eq(legal.callAmount, 20, '跟注额 20');
  eq(legal.minRaiseTo, 40, '最小加注到 40');
}

/* ---- 下注流程 ---- */
function act(s, type, amount) {
  const next = L.applyAction(s, s.toAct, { type, amount });
  if (!next) throw new Error('动作被拒: ' + type + ' seat=' + s.toAct);
  return next;
}
{
  // 全员跟注/让牌进翻牌
  let s = L.startHand(L.createTable(), seeded(2));
  s = act(s, 'call');           // UTG 跟 20
  s = act(s, 'call');           // 庄家跟 20
  s = act(s, 'call');           // 小盲补 10
  eq(s.street, 'preflop', '大盲未行动仍在翻牌前');
  eq(s.toAct, 2, '轮到大盲');
  ok(L.legalActions(s, 2).canCheck, '大盲可让牌');
  s = act(s, 'check');
  eq(s.street, 'flop', '进入翻牌圈');
  eq(s.board.length, 3, '翻牌 3 张');
  eq(s.currentBet, 0, '新一轮当前注清零');
  eq(s.toAct, 1, '翻牌后小盲先行动');
  eq(L.potTotal(s), 80, '底池 4×20=80');

  // 翻牌圈全员让牌进转牌
  s = act(s, 'check'); s = act(s, 'check'); s = act(s, 'check'); s = act(s, 'check');
  eq(s.street, 'turn', '进入转牌圈');
  eq(s.board.length, 4, '转牌共 4 张');
  s = act(s, 'check'); s = act(s, 'check'); s = act(s, 'check'); s = act(s, 'check');
  eq(s.street, 'river', '进入河牌圈');
  eq(s.board.length, 5, '河牌共 5 张');
  s = act(s, 'check'); s = act(s, 'check'); s = act(s, 'check'); s = act(s, 'check');
  eq(s.street, 'showdown', '河牌后摊牌');
  eq(s.winners.reduce((n, w) => n + w.amount, 0), 80, '奖金总和 = 底池');
  eq(s.players.reduce((n, p) => n + p.stack, 0), 4000, '筹码守恒');
}
{
  // 加注与最小加注额
  let s = L.startHand(L.createTable(), seeded(3));
  eq(L.applyAction(s, 3, { type: 'raise', amount: 30 }), null, '加注不足最小额被拒');
  s = act(s, 'raise', 60);      // UTG 加到 60（增量 40）
  eq(s.currentBet, 60, '当前注更新为 60');
  eq(L.legalActions(s, s.toAct).minRaiseTo, 100, '再加注最小到 100（增量 40）');
  eq(L.applyAction(s, s.toAct, { type: 'raise', amount: 80 }), null, '再加注增量不足被拒');
  s = act(s, 'fold');           // 庄家弃
  s = act(s, 'fold');           // 小盲弃
  s = act(s, 'fold');           // 大盲弃
  eq(s.street, 'showdown', '只剩一人直接结束');
  eq(s.winners[0].player, 3, '加注者赢池');
  eq(s.winners[0].amount, 60 + 10 + 20, '赢得全部投入');
  eq(s.players.reduce((n, p) => n + p.stack, 0), 4000, '弃牌结束筹码守恒');
}
{
  // 不能 check 面对下注、不能 call 无注
  let s = L.startHand(L.createTable(), seeded(4));
  eq(L.applyAction(s, 3, { type: 'check' }), null, '面对大盲 check 被拒');
  eq(L.applyAction(s, 0, { type: 'call' }), null, '非行动者动作被拒');
  s = act(s, 'call'); s = act(s, 'call'); s = act(s, 'call'); s = act(s, 'check');
  eq(L.applyAction(s, s.toAct, { type: 'call' }), null, '无注时 call 被拒');
}
{
  // 全下与边池结算：短筹码赢主池、长筹码争边池（构造牌面）
  let s = L.createTable();
  s.players[0].stack = 100;
  s.players[1].stack = 1000;
  s.players[2].stack = 1000;
  s.players[3].stack = 1000;
  s = L.startHand(s, seeded(5));
  // 人工指定底牌与公共牌：0 号同花顺最强，1 号四条次之，2/3 弱牌
  s.players[0].hole = cards('As Ks');
  s.players[1].hole = cards('9d 9c');
  s.players[2].hole = cards('2d 3c');
  s.players[3].hole = cards('4d 6c');
  s.deck = cards('Qs Js Ts 9h 9s 8d 7c 5h 4s 3d 2h 6d 7h 8c'); // 尾部先发：pop 顺序
  // 翻牌 pop 三次得 8c 7h 6d —— 不合意，改为直接构造 deck 使 board 为 Qs Js Ts 9h 2h
  s.deck = cards('2h 9h Ts Js Qs'); // pop: Qs Js Ts 9h 2h
  // 行动：UTG(3) 弃，庄家(0) 全下 100，小盲(1) 跟，大盲(2) 跟
  s = act(s, 'fold');
  s = act(s, 'allin');
  eq(s.players[0].allIn, true, '0 号全下');
  s = act(s, 'call');
  s = act(s, 'call');
  eq(s.street, 'flop', '全下跟注后进翻牌');
  // 翻牌圈：1 号下注 200，2 号跟
  eq(s.toAct, 1, '翻牌小盲先行动');
  s = act(s, 'raise', 200);
  s = act(s, 'call');
  eq(s.street, 'turn', '进转牌');
  s = act(s, 'check'); s = act(s, 'check');
  eq(s.street, 'river', '进河牌');
  s = act(s, 'check'); s = act(s, 'check');
  eq(s.street, 'showdown', '摊牌');
  // 0 号同花顺赢主池：投入 100/300/300/0(弃20? 3号未投入) 主池层 100×3=300
  // 1 号四条 9 赢边池 200×2=400
  const w0 = s.winners.filter(w => w.player === 0).reduce((n, w) => n + w.amount, 0);
  const w1 = s.winners.filter(w => w.player === 1).reduce((n, w) => n + w.amount, 0);
  eq(w0, 300, '短筹码同花顺赢主池 300');
  eq(w1, 400, '四条赢边池 400');
  eq(s.players.reduce((n, p) => n + p.stack, 0), 3100, '边池结算筹码守恒');
}

/* ---- AI 合法性与整局守恒 ---- */
for (let seed = 1; seed <= 10; seed++) {
  const rng = seeded(seed * 271828);
  let s = L.createTable();
  let legal = true;
  let hands = 0;
  for (let h = 0; h < 30; h++) {
    s = L.startHand(s, rng);
    let guard = 0;
    while (s.street !== 'showdown' && guard++ < 200) {
      const action = L.chooseAiAction(s, s.toAct, rng);
      const next = L.applyAction(s, s.toAct, action);
      if (!next) { legal = false; break; }
      s = next;
    }
    if (!legal) break;
    hands++;
    if (s.players.some(p => p.stack < 0)) { legal = false; break; }
  }
  ok(legal, 'AI 对局 seed=' + seed + ' 30 手动作全部合法、筹码非负');
  eq(hands, 30, 'AI 对局 seed=' + seed + ' 完成 30 手');
  // 补码会注入筹码，总量只增不减且为 1000 整数倍增量
  const total = s.players.reduce((n, p) => n + p.stack, 0);
  ok(total >= 4000 && (total - 4000) % 1000 === 0,
     'AI 对局 seed=' + seed + ' 筹码总量守恒（补码除外，总量 ' + total + '）');
}
{
  // AI 强度 sanity：AA 翻牌前 > 72 不同花
  const aa = L.handStrength({ players: [{ hole: cards('As Ad') }], board: [] }, 0);
  const weak = L.handStrength({ players: [{ hole: cards('7s 2d') }], board: [] }, 0);
  ok(aa > weak, 'AA 强度高于 72o');
  ok(aa > 0.9, 'AA 强度接近满格');
}

if (failures > 0) {
  console.error('FAILED: ' + failures + ' / ' + count + ' 个用例失败');
  process.exit(1);
}
console.log('PASS ' + count + ' 个用例全部通过');
