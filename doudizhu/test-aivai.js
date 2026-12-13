'use strict';
/*
 * 电脑对电脑观战模式冒烟测试：node test-aivai.js
 * 用 logic.js 的 DDZ.aiStep 让三家 AI 自动叫分、出牌，打完整局到分胜负，
 * 断言：每步行动合法（无非法出牌）、牌数守恒（54 张不重不漏）、无报错、
 * 三家不叫时重发不卡住、胜者手牌为空。至少打 3 整局（默认 10 局）。
 */
var DDZ = require('./logic.js');

var GAMES = 10;
var NAMES = ['电脑甲', '电脑乙', '电脑丙'];
var passed = 0, failed = 0;
function check(name, cond) {
  if (cond) { passed++; }
  else { failed++; console.log('FAIL: ' + name); }
}

var landlordWins = 0, farmerWins = 0, totalRedeals = 0, totalSteps = 0, totalBombs = 0;

for (var g = 0; g < GAMES; g++) {
  var rng = DDZ.mulberry32(20261212 + g * 977);
  var st = DDZ.newGame(rng);
  var steps = 0, redeals = 0, ok = true, err = '';

  while (st.phase !== 'finished' && steps < 2000) {
    steps++;
    if (st.phase === 'redeal') {          // 三家不叫：按规则重发，不能卡住
      redeals++;
      st = DDZ.newGame(rng);
      continue;
    }
    var p = st.current;
    var step = DDZ.aiStep(st, p);         // 与观战界面同一入口
    var res;
    if (step.action === 'bid') res = DDZ.applyBid(st, p, step.bid);
    else if (step.action === 'pass') res = DDZ.applyPass(st, p);
    else res = DDZ.applyPlay(st, p, step.cards);
    if (!res.ok) {
      ok = false;
      err = '第 ' + steps + ' 步 ' + NAMES[p] + ' 非法行动(' + step.action + '): ' + res.error;
      break;
    }
    // 牌数守恒：三家手牌 + 已出牌 + 未翻底牌 = 54，且 id 不重复
    var all = st.hands[0].concat(st.hands[1], st.hands[2], st.playedCards);
    if (st.phase === 'bidding' || st.phase === 'redeal') all = all.concat(st.bottom);
    var uniq = {};
    all.forEach(function (c) { uniq[c.id] = 1; });
    if (all.length !== 54 || Object.keys(uniq).length !== 54) {
      ok = false;
      err = '第 ' + steps + ' 步牌数不守恒: 共 ' + all.length + ' 张, 唯一 id ' +
        Object.keys(uniq).length + ' 个';
      break;
    }
  }

  totalSteps += steps;
  totalRedeals += redeals;
  check('第 ' + (g + 1) + ' 局打完分胜负 ' + err, ok && st.phase === 'finished');
  if (st.phase === 'finished') {
    check('第 ' + (g + 1) + ' 局地主已定', st.landlord >= 0 && st.landlord <= 2);
    check('第 ' + (g + 1) + ' 局胜者手牌为空', st.hands[st.winner].length === 0);
    check('第 ' + (g + 1) + ' 局叫分合法', st.highestBid >= 1 && st.highestBid <= 3);
    var landlordWin = st.winner === st.landlord;
    if (landlordWin) landlordWins++; else farmerWins++;
    totalBombs += st.bombCount;
    console.log('第 ' + (g + 1) + ' 局: 地主=' + NAMES[st.landlord] +
      '（叫 ' + st.highestBid + ' 分） 胜者=' + NAMES[st.winner] +
      '（' + (landlordWin ? '地主胜' : '农民胜') + '） 步数=' + steps +
      ' 炸弹=' + st.bombCount + ' 重发=' + redeals + ' 次');
  }
}

console.log('AI 对弈 ' + GAMES + ' 局: 地主胜 ' + landlordWins + ', 农民胜 ' + farmerWins +
  ', 重发 ' + totalRedeals + ' 次, 炸弹共 ' + totalBombs + ' 个, 总步数 ' + totalSteps);
console.log((failed === 0 ? 'PASS' : 'FAIL') + ': ' + passed + ' passed, ' + failed +
  ' failed, total ' + (passed + failed));
process.exit(failed === 0 ? 0 : 1);
