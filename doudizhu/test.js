'use strict';
/* 斗地主单元测试 + AI 自对弈：node test.js */
var DDZ = require('./logic.js');

var passed = 0, failed = 0;
function check(name, cond) {
  if (cond) { passed++; }
  else { failed++; console.log('FAIL: ' + name); }
}
function eq(name, a, b) { check(name + ' (got ' + a + ', want ' + b + ')', a === b); }

/* 用点数串造牌，如 C('3 3 3 4')、C('J Q K A 2')、C('S B')=小王大王 */
var RANK = { J: 11, Q: 12, K: 13, A: 14, '2': 15, S: 16, B: 17 };
function C(str) {
  var used = {};
  return str.trim().split(/\s+/).map(function (tok, i) {
    var rank = RANK[tok] !== undefined ? RANK[tok] : Number(tok);
    var suit = rank >= 16 ? -1 : (used[rank] = (used[rank] || 0) + 1) - 1;
    return { id: 1000 + i * 7 + rank, rank: rank, suit: suit };
  });
}
function typeOf(str) { var a = DDZ.analyze(C(str)); return a ? a.type : null; }
function beats(a, b) { return DDZ.canBeat(C(a), DDZ.analyze(C(b))); }

/* ---- 牌堆与发牌 ---- */
(function () {
  var deck = DDZ.createDeck();
  eq('牌堆54张', deck.length, 54);
  eq('牌堆id唯一', new Set(deck.map(function (c) { return c.id; })).size, 54);
  var st = DDZ.newGame(DDZ.mulberry32(42));
  eq('三家各17张', st.hands.map(function (h) { return h.length; }).join(','), '17,17,17');
  eq('底牌3张', st.bottom.length, 3);
  var all = st.hands[0].concat(st.hands[1], st.hands[2], st.bottom);
  eq('发牌守恒54且不重复', new Set(all.map(function (c) { return c.id; })).size, 54);
})();

/* ---- 每种牌型识别（合法） ---- */
eq('单张', typeOf('7'), 'single');
eq('单张大王', typeOf('B'), 'single');
eq('对子', typeOf('7 7'), 'pair');
eq('三张', typeOf('7 7 7'), 'trio');
eq('三带一', typeOf('7 7 7 9'), 'trio_single');
eq('三带二', typeOf('7 7 7 9 9'), 'trio_pair');
eq('顺子5张', typeOf('3 4 5 6 7'), 'straight');
eq('顺子12张到A', typeOf('3 4 5 6 7 8 9 10 J Q K A'), 'straight');
eq('连对3对', typeOf('3 3 4 4 5 5'), 'pair_straight');
eq('连对4对', typeOf('8 8 9 9 10 10 J J'), 'pair_straight');
eq('飞机无翅膀', typeOf('3 3 3 4 4 4'), 'plane');
eq('飞机带单', typeOf('3 3 3 4 4 4 8 9'), 'plane_single');
eq('飞机带单翅膀成对', typeOf('3 3 3 4 4 4 8 8'), 'plane_single');
eq('飞机带对', typeOf('3 3 3 4 4 4 8 8 9 9'), 'plane_pair');
eq('飞机三组带单', typeOf('5 5 5 6 6 6 7 7 7 3 4 9'), 'plane_single');
eq('四带两单', typeOf('7 7 7 7 3 9'), 'four_two_single');
eq('四带两单翅膀成对', typeOf('7 7 7 7 9 9'), 'four_two_single');
eq('四带两对', typeOf('7 7 7 7 3 3 9 9'), 'four_two_pair');
eq('炸弹', typeOf('7 7 7 7'), 'bomb');
eq('王炸', typeOf('S B'), 'rocket');
eq('顺子主牌为最高张', DDZ.analyze(C('3 4 5 6 7')).mainRank, 7);
eq('飞机长度为三张组数', DDZ.analyze(C('3 3 3 4 4 4 5 5 5')).length, 3);

/* ---- 非法牌型 ---- */
eq('空牌非法', DDZ.analyze([]), null);
eq('两张不同非法', typeOf('3 4'), null);
eq('三张带两单非法', typeOf('7 7 7 8 9'), null);
eq('顺子只有4张非法', typeOf('3 4 5 6'), null);
eq('顺子含2非法', typeOf('10 J Q K A 2'), null);
eq('顺子含王非法', typeOf('J Q K A S'), null);
eq('顺子断张非法', typeOf('3 4 5 6 8'), null);
eq('顺子有对子非法', typeOf('3 3 4 5 6'), null);
eq('连对只有2对非法', typeOf('3 3 4 4'), null);
eq('连对含2非法', typeOf('Q Q K K A A 2 2'), null);
eq('连对断张非法', typeOf('3 3 4 4 6 6'), null);
eq('单组三张带两单不是飞机', typeOf('3 3 3 8 9'), null);
eq('飞机翅膀数量不对非法', typeOf('3 3 3 4 4 4 8'), null);
eq('飞机带对翅膀不成对非法', typeOf('3 3 3 4 4 4 8 8 9 10'), null);
eq('飞机含2非法', typeOf('A A A 2 2 2'), null);
eq('四带一非法', typeOf('7 7 7 7 3'), null);
eq('四带三非法', typeOf('7 7 7 7 3 4 5'), null);

/* ---- 大小比较 ---- */
check('单张大压小', beats('9', '7'));
check('单张小不能压大', !beats('7', '9'));
check('2压A', beats('2', 'A'));
check('小王压2', beats('S', '2'));
check('大王压小王', beats('B', 'S'));
check('对子比较', beats('9 9', '7 7') && !beats('7 7', '9 9'));
check('三张比较', beats('9 9 9', '7 7 7'));
check('三带一比三张部分', beats('9 9 9 3', '7 7 7 K'));
check('三带一翅膀大但主体小不能压', !beats('7 7 7 K', '9 9 9 3'));
check('三带二比较', beats('9 9 9 3 3', '7 7 7 K K'));
check('顺子同长度比较', beats('4 5 6 7 8', '3 4 5 6 7'));
check('顺子不同长度不能跟', !beats('4 5 6 7 8 9', '3 4 5 6 7'));
check('连对同长度比较', beats('4 4 5 5 6 6', '3 3 4 4 5 5'));
check('连对不同长度不能跟', !beats('4 4 5 5 6 6 7 7', '3 3 4 4 5 5'));
check('飞机比较', beats('4 4 4 5 5 5', '3 3 3 4 4 4'));
check('飞机带单比较', beats('4 4 4 5 5 5 3 9', '3 3 3 4 4 4 8 9'));
check('飞机带单不同组数不能跟', !beats('4 4 4 5 5 5 6 6 6 3 8 9', '3 3 3 4 4 4 8 9'));
check('飞机带对比较', beats('4 4 4 5 5 5 3 3 9 9', '3 3 3 4 4 4 8 8 9 9'));
check('飞机不能压飞机带单(不同型)', !beats('5 5 5 6 6 6', '3 3 3 4 4 4 8 9'));
check('四带两单比较', beats('9 9 9 9 3 4', '7 7 7 7 K A'));
check('四带两对比较', beats('9 9 9 9 3 3 4 4', '7 7 7 7 K K A A'));
check('炸弹压顺子', beats('3 3 3 3', '10 J Q K A'));
check('炸弹压飞机带对', beats('3 3 3 3', '4 4 4 5 5 5 8 8 9 9'));
check('大炸弹压小炸弹', beats('9 9 9 9', '7 7 7 7'));
check('小炸弹不能压大炸弹', !beats('7 7 7 7', '9 9 9 9'));
check('王炸压炸弹', beats('S B', '2 2 2 2'));
check('王炸压一切', beats('S B', '3 4 5 6 7'));
check('炸弹不能压王炸', !beats('2 2 2 2', 'S B'));
check('四带二不是炸弹不能压炸弹', !beats('9 9 9 9 3 4', '7 7 7 7'));
check('炸弹压四带二', beats('7 7 7 7', '9 9 9 9 3 4'));
check('不同型不能跟:对子跟单张', !beats('9 9', '7'));
check('不同型不能跟:三带一跟三带二', !beats('9 9 9 3', '7 7 7 8 8'));
check('同型更小不能跟:对子', !beats('5 5', '9 9'));

/* ---- 叫分流程 ---- */
(function () {
  var st = DDZ.newGame(DDZ.mulberry32(7));
  var first = st.current;
  check('叫分高于当前才行:先叫2分', DDZ.applyBid(st, first, 2).ok);
  var second = st.current;
  check('叫分不高于最高分被拒', !DDZ.applyBid(st, second, 2).ok);
  check('叫1分低于2分被拒', !DDZ.applyBid(st, second, 1).ok);
  check('不叫可以', DDZ.applyBid(st, second, 0).ok);
  check('第三家不叫后最高分者当地主', DDZ.applyBid(st, st.current, 0).ok && st.landlord === first);
  eq('地主拿底牌共20张', st.hands[first].length, 20);
  eq('地主先出', st.current, first);
  eq('进入出牌阶段', st.phase, 'playing');

  var st2 = DDZ.newGame(DDZ.mulberry32(8));
  var f2 = st2.current;
  DDZ.applyBid(st2, f2, 3);
  eq('叫3分立即当地主', st2.landlord, f2);
  eq('叫3分后进入出牌', st2.phase, 'playing');

  var st3 = DDZ.newGame(DDZ.mulberry32(9));
  DDZ.applyBid(st3, st3.current, 0);
  DDZ.applyBid(st3, st3.current, 0);
  var r = DDZ.applyBid(st3, st3.current, 0);
  check('三家不叫重新发牌', r.ok && st3.phase === 'redeal');
})();

/* ---- 出牌/过牌流程与合法性 ---- */
(function () {
  var st = DDZ.newGame(DDZ.mulberry32(11));
  st.phase = 'playing'; st.landlord = 0; st.current = 0;
  st.hands = [C('3 4 5 6 7 9'), C('8 8 K'), C('10 Q')];
  // 重新编号避免 id 冲突
  st.hands.forEach(function (h, p) { h.forEach(function (c, i) { c.id = p * 100 + i; }); });
  check('领出不能过', !DDZ.applyPass(st, 0).ok);
  check('非法牌型不能出', !DDZ.applyPlay(st, 0, [st.hands[0][0], st.hands[0][1]]).ok);
  check('出顺子合法', DDZ.applyPlay(st, 0, st.hands[0].slice(0, 5)).ok);
  eq('轮到下家', st.current, 1);
  check('不同型跟牌被拒', !DDZ.applyPlay(st, 1, st.hands[1].slice(0, 2)).ok);
  check('有牌可跟也可过', DDZ.applyPass(st, 1).ok);
  check('第二家也过', DDZ.applyPass(st, 2).ok);
  eq('两家过后领出者重新领出', st.current, 0);
  eq('新一轮无上家牌', st.lastPlay, null);
  check('出完最后一张获胜', DDZ.applyPlay(st, 0, st.hands[0].slice()).ok && st.phase === 'finished' && st.winner === 0);
})();

/* ---- 提示 ---- */
(function () {
  var hand = C('4 4 9 9 K');
  var hint = DDZ.findHint(hand, DDZ.analyze(C('3 3')));
  check('提示给出能跟的对子', !!hint && DDZ.canBeat(hint, DDZ.analyze(C('3 3'))));
  eq('提示用最小能压的对子', hint[0].rank, 4);
  eq('无牌可跟提示为null', DDZ.findHint(C('3 4'), DDZ.analyze(C('K K'))), null);
  var leadHint = DDZ.findHint(C('3 4 5 6 7 9'), null);
  check('领出提示合法', !!leadHint && DDZ.analyze(leadHint) !== null);
})();

/* ---- AI 策略抽查 ---- */
(function () {
  // 队友出大牌时让牌
  var mv = DDZ.decideFollow(C('2 2 5 6'), DDZ.analyze(C('A A')),
    { isTeammate: true, targetPlayerRemaining: 8, nextRemaining: 9 });
  eq('队友出大对子时让牌', mv, null);
  // 对方剩1张且只有炸弹能压顺子时用炸弹
  var mv2 = DDZ.decideFollow(C('3 3 3 3 8'), DDZ.analyze(C('9 10 J Q K')),
    { isTeammate: false, targetPlayerRemaining: 1, nextRemaining: 5 });
  check('对方剩1张时炸', !!mv2 && DDZ.analyze(mv2).type === 'bomb');
  // 对方牌还多时不轻易炸
  var mv3 = DDZ.decideFollow(C('3 3 3 3 8 9 10'), DDZ.analyze(C('9 10 J Q K')),
    { isTeammate: false, targetPlayerRemaining: 12, nextRemaining: 11 });
  eq('对方牌多时保留炸弹过牌', mv3, null);
  // 跟单张用最小能压的
  var mv4 = DDZ.decideFollow(C('5 9 K'), DDZ.analyze(C('4')),
    { isTeammate: false, targetPlayerRemaining: 10, nextRemaining: 10 });
  check('跟单张用最小能压', !!mv4 && mv4[0].rank === 5);
  // 强牌叫3分,弱牌不叫
  eq('王炸+炸弹强牌叫3分', DDZ.decideBid(C('S B 2 2 2 2 A A K Q J 10 9 8 7 6 5'), 0), 3);
  eq('弱牌不叫', DDZ.decideBid(C('3 4 6 8 9 J Q 3 5 7 10 K 4 6 8 9 J'), 0), 0);
  // 领出能一次走完就走完
  var mv5 = DDZ.decideLead(C('3 4 5 6 7'), {});
  eq('领出一次走完', mv5.length, 5);
})();

/* ---- AI 三家自对弈：完整打完多局 ---- */
(function () {
  var GAMES = 20;
  var landlordWins = 0, farmerWins = 0, redeals = 0, totalSteps = 0;
  for (var g = 0; g < GAMES; g++) {
    var rng = DDZ.mulberry32(1000 + g * 131);
    var st = DDZ.newGame(rng);
    var steps = 0, ok = true, err = '';
    while (st.phase !== 'finished' && steps < 2000) {
      steps++;
      if (st.phase === 'redeal') { redeals++; st = DDZ.newGame(rng); continue; }
      var p = st.current;
      var step = DDZ.aiStep(st, p);
      var res;
      if (step.action === 'bid') res = DDZ.applyBid(st, p, step.bid);
      else if (step.action === 'pass') res = DDZ.applyPass(st, p);
      else res = DDZ.applyPlay(st, p, step.cards);
      if (!res.ok) { ok = false; err = '第' + g + '局第' + steps + '步非法: ' + res.error; break; }
      // 牌数守恒: 手牌 + 已出 + (叫分阶段的底牌) = 54
      var inHands = st.hands.reduce(function (s, h) { return s + h.length; }, 0);
      var bottomLeft = st.phase === 'bidding' || st.phase === 'redeal' ? 3 : 0;
      if (inHands + st.playedCards.length + bottomLeft !== 54) {
        ok = false; err = '第' + g + '局牌数不守恒'; break;
      }
    }
    totalSteps += steps;
    check('自对弈第' + (g + 1) + '局打完且每手合法 ' + err, ok && st.phase === 'finished');
    if (st.phase === 'finished') {
      eq('自对弈第' + (g + 1) + '局胜者手牌为空', st.hands[st.winner].length, 0);
      if (st.winner === st.landlord) landlordWins++; else farmerWins++;
    }
  }
  console.log('自对弈 ' + GAMES + ' 局: 地主胜 ' + landlordWins + ', 农民胜 ' + farmerWins +
    ', 重发 ' + redeals + ' 次, 总步数 ' + totalSteps);
})();

console.log((failed === 0 ? 'PASS' : 'FAIL') + ': ' + passed + ' passed, ' + failed + ' failed, total ' + (passed + failed));
process.exit(failed === 0 ? 0 : 1);
