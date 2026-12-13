/* 五只小花猫获胜庆祝：零依赖共享片段。window.celebrateCats() 显示，输局不要调用。 */
(function () {
  if (window.celebrateCats) return;
  var style = document.createElement('style');
  style.textContent = [
    '.cat-party{position:fixed;inset:0;z-index:9999;display:flex;align-items:center;justify-content:center;background:rgba(8,18,13,.45);backdrop-filter:blur(2px)}',
    '.cat-party-card{position:relative;overflow:hidden;width:min(92vw,460px);padding:26px 16px 20px;border:2px solid #e8c877;border-radius:24px;background:linear-gradient(160deg,#2c4a38,#17281e);box-shadow:0 24px 70px rgba(0,0,0,.55),inset 0 1px rgba(255,255,255,.18);text-align:center;color:#fff6d8;font-family:inherit;animation:catCardIn .45s cubic-bezier(.2,1.5,.35,1)}',
    '.cat-party-title{font-size:clamp(24px,6vw,34px);font-weight:900;letter-spacing:.08em;text-shadow:0 3px 12px rgba(0,0,0,.45)}',
    '.cat-party-sub{margin-top:5px;color:#d8e8d5;font-size:14px}',
    '.cat-row{display:flex;justify-content:center;align-items:flex-end;gap:clamp(2px,2vw,12px);height:104px;margin:14px 0 4px}',
    '.party-cat{position:relative;font-size:clamp(48px,13vw,72px);line-height:1;filter:drop-shadow(0 8px 5px rgba(0,0,0,.35));transform-origin:50% 90%;animation:catDance .62s ease-in-out infinite alternate}',
    '.party-cat:nth-child(2){animation-delay:.1s}.party-cat:nth-child(3){animation-delay:.2s;font-size:clamp(56px,15vw,82px)}.party-cat:nth-child(4){animation-delay:.3s}.party-cat:nth-child(5){animation-delay:.4s}',
    '.party-cat i{position:absolute;left:50%;top:-.22em;transform:translateX(-50%) rotate(-8deg);font-size:.34em;font-style:normal}',
    '.cat-confetti{position:absolute;top:-12px;width:8px;height:14px;border-radius:2px;opacity:.95;animation:catConfetti 2.8s linear infinite}',
    '.cat-party-close{margin-top:12px;min-height:44px;padding:9px 26px;border:1px solid #ffe2a0;border-radius:999px;background:linear-gradient(#a96d22,#7c4c12);color:#fff8df;font-size:16px;font-weight:800;cursor:pointer;box-shadow:0 6px 16px rgba(0,0,0,.35)}',
    '.cat-party-close:active{transform:scale(.96)}',
    '@keyframes catDance{from{transform:translateY(8px) rotate(-9deg) scale(1)}to{transform:translateY(-18px) rotate(9deg) scale(1.06)}}',
    '@keyframes catCardIn{from{opacity:0;transform:translateY(28px) scale(.88)}to{opacity:1;transform:none}}',
    '@keyframes catConfetti{to{transform:translateY(330px) rotate(720deg);opacity:.15}}',
    '@media (prefers-reduced-motion:reduce){.party-cat,.cat-confetti{animation-duration:1.8s}}'
  ].join('');
  document.head.appendChild(style);
  var timer = null;
  window.celebrateCats = function (title, sub) {
    var old = document.querySelector('.cat-party');
    if (old) old.remove();
    if (timer) clearTimeout(timer);
    var root = document.createElement('div');
    root.className = 'cat-party';
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-label', title || '获胜庆祝');
    var cats = ['🐱','🐈','😺','🐈‍⬛','😸'];
    var hats = ['🎀','⭐','👑','🌸','🎉'];
    var colors = ['#ffd75e','#ff7aa8','#6ee7c8','#7cc7ff','#c4a1ff'];
    var confetti = '';
    for (var i = 0; i < 36; i++) {
      confetti += '<span class="cat-confetti" style="left:' + (i * 37 % 100) + '%;background:' + colors[i % colors.length] + ';animation-delay:' + ((i % 12) * .18) + 's;transform:rotate(' + (i * 29 % 180) + 'deg)"></span>';
    }
    root.innerHTML = '<div class="cat-party-card">' + confetti +
      '<div class="cat-party-title">' + (title || '🎉 获胜啦！') + '</div>' +
      '<div class="cat-party-sub">' + (sub || '五只小花猫为你跳支舞') + '</div>' +
      '<div class="cat-row">' + cats.map(function (c, i) { return '<span class="party-cat">' + c + '<i>' + hats[i] + '</i></span>'; }).join('') + '</div>' +
      '<button class="cat-party-close" type="button">收下庆祝</button></div>';
    document.body.appendChild(root);
    function close() { root.remove(); if (timer) clearTimeout(timer); }
    root.querySelector('.cat-party-close').addEventListener('click', close);
    root.addEventListener('click', function (ev) { if (ev.target === root) close(); });
    timer = setTimeout(close, 7000);
  };
})();
