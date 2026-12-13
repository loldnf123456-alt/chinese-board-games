# Board & Card Games Collection （棋牌合集）

Thirteen classic games as a zero-dependency static web app: five Chinese
board/card games (Xiangqi, Chess, Chinese Checkers, Luzhan Junqi, Dou Dizhu),
Gomoku, Spider Solitaire, Texas Hold'em against 3 AI opponents, 2048,
Minesweeper, Snake, Whack-a-Mole and a vertical shooter. Play against the
computer, or switch the five board/card games into AI-vs-AI spectator mode, polished visuals and a five-dancing-cat win celebration and
just watch. No build step, no CDN, no tracking — it runs fully offline in any
modern browser, on desktop or phone.

![Home screen](screenshots/home.png)

## The games

| Game | Directory | Rules implemented | AI |
|---|---|---|---|
| Xiangqi （中国象棋， Chinese chess) | `xiangqi/` | Full rules: cannon screen captures, horse leg-blocks, elephant eye-blocks and river limit, palace limits for advisors/general, flying-generals rule, check / checkmate / stalemate | Alpha-beta search with iterative deepening and capture quiescence |
| Chess （国际象棋） | `chess/` | Full rules: castling (incl. through-check restrictions), en passant (incl. pin cases), promotion, checkmate / stalemate / insufficient-material draw | Alpha-beta search, selectable difficulty |
| Chinese Checkers （中国跳棋） | `checkers/` | Standard 121-point star board, two players, chain jumps with optional early stop | Heuristic evaluation (progress, camp entry, anti-repetition) |
| Luzhan Junqi （陆战军棋， Land Battle Chess) | `junqi/` | Hidden pieces, full rank combat, bombs, mines (engineers only), flag capture, camps, railway movement incl. engineer turns, random legal deployment with manual swaps | Heuristic AI that does not peek at hidden pieces |
| Dou Dizhu （斗地主， "Fight the Landlord") | `doudizhu/` | Player + 2 AI, bidding 1/2/3, redeal when all pass, all standard combinations (straights, pair chains, airplanes with wings, four-with-two, bombs, rocket), score multiplier settlement | Heuristic play with basic farmer cooperation |
| Gomoku （五子棋） | `gomoku/` | 15×15 board, five in a row wins (overline counts), no forbidden moves | Pattern-scoring AI that attacks and blocks open threes / fours |
| Spider Solitaire （蜘蛛纸牌） | `spider/` | 1-suit and 2-suit modes, same-suit descending sequences move together, stock deals blocked by empty columns, K→A runs auto-collected | — (solitaire; hint + undo included) |
| Texas Hold'em （德州扑克） | `holdem/` | Player vs 3 AI, blinds 10/20, full four betting rounds, min-raise rules, all-ins with layered side pots, split pots | Hand-strength + pot-odds heuristic |
| 2048 | `2048/` | Standard slide/merge rules (no chain merges in one move), 90/10 spawn of 2/4, win at 2048 with endless continuation | — (puzzle; undo included) |
| Minesweeper （扫雷） | `minesweeper/` | Beginner 9×9/10, intermediate 16×16/40, expert 30×16/99; first click always safe (mines placed after it), flood reveal, flags, chord reveal | — (puzzle) |
| Snake （贪吃蛇） | `snake/` | 20×20 board, direction queue (no instant reversal), tail-chase is legal, speed rises with score | — (arcade) |
| Whack-a-Mole （打仓鼠） | `whack/` | 60-second rounds, golden moles, combo bonuses, spawn rate and mole speed ramp up over time | — (arcade) |
| Vertical Shooter （打飞机） | `shooter/` | Three enemy types, dual main weapons (red scatter / blue piercing laser, 5 upgrade levels), M/H sub-weapons (straight / homing missiles), bomb stock, shield pickups, a turreted boss every 5 waves with two phases, 3 lives | — (arcade) |

## Two modes (the five board/card games)

Each of the five board/card game pages has a mode switch at the top:

- **Player vs Computer** — you play one side against the AI. Legal moves are
  highlighted; most games support undo and restart.
- **Computer vs Computer (spectator)** — both sides (all three seats in Dou
  Dizhu) are played by AI. Controls: start/pause, single-step while paused,
  three speeds, restart, and one-click rematch after settlement. The last move
  is highlighted. Append `?mode=aivai` to a game URL to open straight into
  spectator mode, e.g. `xiangqi/index.html?mode=aivai`.

Spectator notes: Junqi defaults to open pieces (both ranks visible) and can be
switched to hidden; Dou Dizhu shows all three hands. Move caps prevent endless
games and are declared in the UI (draw at 300 plies for Xiangqi/Chess, 500 for
Checkers, 1000 for Junqi). Spectator AI searches slightly shallower than
player-vs-computer mode to stay smooth; it plays at a casual level.

| Xiangqi | Chess | Dou Dizhu (spectator) |
|---|---|---|
| ![Xiangqi](screenshots/xiangqi.png) | ![Chess](screenshots/chess.png) | ![Dou Dizhu spectator](screenshots/doudizhu-aivai.png) |

## Quick start

No server needed — just open `index.html` in a browser:

```bash
git clone <this-repo>
cd board-games
# open index.html in your browser, or serve it:
node server.js          # http://localhost:8080
node server.js 9000     # custom port (or PORT=9000 node server.js)
```

`server.js` is a zero-dependency Node.js static file server (Node built-ins
only).

### Deploy to a Debian/Ubuntu server

```bash
scp -r board-games root@your-server:/opt/
ssh root@your-server
cd /opt/board-games
sudo bash install.sh        # default port 8080; sudo bash install.sh 9000 for another
```

`install.sh` installs Node.js if missing and registers a systemd service
(`board-games`) with autostart and crash restart. Then open
`http://your-server:8080/`. Remember to allow the port in your firewall /
security group; on shared-IP hosts with port forwarding, forward one external
port to the server's 8080.

## Tests

Each game ships a rule test suite runnable with plain Node (no test
framework); the five board/card games also have an AI self-play smoke test:

```bash
cd xiangqi && node test.js          # rule tests
cd xiangqi && node test-aivai.js    # AI-vs-AI self-play smoke test
# same for chess/ checkers/ junqi/ doudizhu/ gomoku/ spider/ holdem/
# 2048/ minesweeper/ snake/ whack/ shooter/
```

**1498 rule test cases** in total, all passing (CI runs every suite on each
push and pull request):

- Xiangqi: 64 — opening move count, cannon/horse/elephant blocking rules,
  palace limits, flying generals, check evasion, checkmate/stalemate, AI
  tactics (wins a rook, mate in one)
- Chess: 93 — castling, en passant, promotion, mate/stalemate, pins; perft
  values match known references (initial position 20 / 400 / 8902, Kiwipete
  48 / 2039)
- Chinese Checkers: 70 — board geometry, chain-jump reachability, win
  detection; self-play games finish in 83–117 moves
- Junqi: 426 — deployment legality, every combat outcome, camps, railway
  movement; 30 self-play games all end by flag capture
- Dou Dizhu: 149 — every combination type and comparison, bidding/play flow;
  300 self-play games all finish with card conservation
- Gomoku: 63 — win detection in all directions, overline, draw board, AI
  tactics (takes the win, blocks fours and open threes), self-play legality
- Spider Solitaire: 107 — deck composition per suit count, movable-sequence
  and placement rules, run collection, stock-deal restrictions, card
  conservation over random play
- Texas Hold'em: 118 — all nine hand categories with tiebreaks (wheel
  straight, kickers, split pots), side-pot layering, blinds/min-raise/betting
  flow, all-in showdown settlement, 300 AI hands with chip conservation
- 2048: 55 — merge rules (incl. no chain merge), four-direction moves, spawn
  distribution, game-over detection, random-game invariants
- Minesweeper: 138 — first-click safety across levels/seeds, exact mine
  counts, number consistency, flood reveal, flags, chord (right and wrong),
  win/lose
- Snake: 47 — movement, direction queue, reversal prevention, growth,
  wall/self collision, legal tail-chase, speed curve
- Whack-a-Mole: 55 — spawn/expire, scoring incl. golden moles and combo
  bonus, miss penalty, difficulty ramp, full-round simulation
- Vertical Shooter: 113 — movement clamping, firing, spawning, collisions,
  lives/invincibility, dual main-weapon upgrade/switch, M/H sub-weapon homing,
  bomb stock/screen-clear, shield, boss spawn/turrets/phases/settlement

See `tests/TEST-REPORT.md` for the full verification record, including
headless mobile-viewport rendering checks (390×844, zero JS errors).

## Technical notes

- **Zero dependencies**: vanilla HTML/CSS/JS per game (`index.html` +
  `logic.js`). No frameworks, no CDN, no external requests — works offline
  and from `file://`.
- **Mobile-friendly**: portrait layouts designed for phones first; the whole
  collection is ~2 MB including screenshots.
- **Logic separated from UI**: each `logic.js` is a pure rules/AI engine that
  also runs under Node for the test suites.
- **No data collection**: nothing is sent anywhere; there is no backend
  besides the optional static file server.

## Known simplifications

Honest list of what is intentionally not implemented:

- Xiangqi: no long-check / long-chase loss rulings, no repetition draw.
- Chess: no fifty-move or threefold-repetition draw claims.
- Chinese Checkers: two-player only; the AI is a greedy one-move heuristic
  (casual strength).
- Junqi: grid board with a reasonably simplified railway layout; no undo
  (hidden information makes it unsuitable).
- Dou Dizhu: no coin/spring （春天） settlement; the AI does not count cards.
- Spectator AI is casual level — occasional quick mates and cap draws happen.
- Gomoku: no forbidden-move (renju) rules; the AI is a one-move pattern
  scorer, not a search engine.
- Spider Solitaire: 1-suit and 2-suit only (no 4-suit mode in the UI).
- Texas Hold'em: no rake or antes; busted AI rebuys to 1000 automatically;
  odd split-pot chips go to the earliest seat; the AI is a heuristic, not a
  solver.
- The eight newer games are single-player only (no spectator mode).

## License

[MIT](LICENSE) © 2026 Li Chaojie

---

# 棋牌合集（中文说明）

十三款经典游戏的零依赖静态 Web 应用：五款棋牌（象棋、国际象棋、中国跳棋、
陆战军棋、斗地主）可以单机打电脑、也可以切换成电脑对电脑观战；另有五子棋、
蜘蛛纸牌、德州扑克（对 3 个 AI）、2048、扫雷、贪吃蛇、打仓鼠、打飞机。
无需构建、不引 CDN、不收集数据，浏览器打开就能玩，手机电脑都行，离线可用。

| 游戏 | 目录 | 说明 |
|---|---|---|
| 中国象棋 | `xiangqi/` | 完整规则（炮隔子、马蹩腿、象塞眼/不过河、仕将不出九宫、将帅照面、将死/困毙），AI alpha-beta 搜索 |
| 国际象棋 | `chess/` | 完整规则（易位、过路兵、升变、将死/逼和/子力不足判和），AI alpha-beta 搜索，可选难度 |
| 中国跳棋 | `checkers/` | 121 格点六角星棋盘，双人对弈，连跳可中途停，启发式 AI |
| 陆战军棋 | `junqi/` | 暗棋对弈、完整军衔交战、地雷/炸弹/行营/铁路（含工兵转弯）、随机布阵可手动换位，AI 不偷看暗棋 |
| 斗地主 | `doudizhu/` | 玩家 + 2 电脑，叫分 1/2/3、全牌型（顺子/连对/飞机带翅/四带二/炸弹/火箭），倍数结算 |
| 五子棋 | `gomoku/` | 15×15 连五获胜（长连也算），棋型评分 AI 能攻能守，会堵活三冲四 |
| 蜘蛛纸牌 | `spider/` | 单花色/双花色，同花色递减整组移牌，有空列不能发牌，K→A 整组自动收走，带提示与撤销 |
| 德州扑克 | `holdem/` | 玩家对 3 个 AI，盲注 10/20，完整四轮下注、最小加注、全下边池分层结算 |
| 2048 | `2048/` | 标准滑动合并（同一步不连锁合并），键盘/触屏，带撤销 |
| 扫雷 | `minesweeper/` | 初/中/高级三档，首击必安全，洪泛展开、插旗、双击快速展开 |
| 贪吃蛇 | `snake/` | 方向队列防瞬间掉头，追尾合法，速度随分数递增 |
| 打仓鼠 | `whack/` | 60 秒一局，金地鼠、连击奖励，难度随时间递增 |
| 打飞机 | `shooter/` | 纵版射击，双主武器（红散射/蓝激光，5 级升级）、M/H 双副武器、炸弹库存、护盾拾取、每 5 波双炮塔 Boss（两阶段），3 条命 |

## 两种模式

五款棋牌游戏页顶部都有模式切换：「人机对战 / 电脑对电脑」（新增八款为单人玩法）。观战模式双方（斗地主
三家）全由 AI 自动对弈，带开始/暂停、单步、慢/中/快三档速度、重开，高亮刚
走的一步，结算后可一键再来一局。地址后加 `?mode=aivai` 可直达观战，如
`xiangqi/index.html?mode=aivai`。军棋观战默认明棋可切暗棋；斗地主观战三家
明牌。防长局步数上限（界面内有说明，满步数判和）：象棋/国际象棋 300 步、
跳棋 500 步、军棋 1000 步。观战 AI 深度略低以保证流畅，棋力为休闲陪练水平。

## 快速开始

不用服务器，浏览器打开 `index.html` 即可。也可以用自带的零依赖 Node 静态
服务器：

```bash
node server.js          # 默认 8080 端口
node server.js 9000     # 指定端口
```

部署到 Debian/Ubuntu 服务器：把整个文件夹上传后 `sudo bash install.sh`
（可带端口参数），自动装 Node（如缺失）并建 systemd 服务开机自启，然后浏览器
打开 `http://服务器IP:8080/`。云服务器记得在防火墙/安全组放行端口；共享 IP
加端口转发的主机，在面板把一个转发端口指向服务器的 8080 即可。

## 测试

每款游戏都有规则测试和 AI 自对弈冒烟测试，纯 Node 直接跑：

```bash
cd xiangqi && node test.js         # 规则测试，每款游戏同理
cd xiangqi && node test-aivai.js   # AI 自对弈冒烟测试，每款游戏同理
```

规则测试共 **1498 个用例**全部通过（象棋 64、国际象棋 93、跳棋 70、军棋
426、斗地主 149、五子棋 63、蜘蛛纸牌 107、德州扑克 118、2048 55、扫雷
138、贪吃蛇 47、打仓鼠 55、打飞机 113），含国际象棋 perft 与已知值核对、
斗地主 300 局自对弈牌数守恒、德州牌型判定与边池结算、扫雷首击安全等。
CI 在每次 push/PR 时自动跑全部测试。完整验证记录见 `tests/TEST-REPORT.md`。

## 已知简化

- 象棋：无长将/长捉判负、无重复局面判和。
- 国际象棋：无五十步/三次重复判和。
- 跳棋：仅双人，AI 为贪心启发式，休闲水平。
- 军棋：网格棋盘、铁路布局合理简化；无悔棋。
- 斗地主：无金币/春天结算；AI 不记牌。
- 五子棋：无禁手规则；AI 为单步棋型评分，非搜索引擎。
- 蜘蛛纸牌：界面只提供单花色/双花色（无四花色）。
- 德州扑克：无抽水/前注；AI 输光自动补码；平局奇数筹码给靠前座位；AI 为启发式策略。
- 新增八款为单人玩法，无观战模式。

## 目录结构

```
board-games/
├── index.html      主页菜单
├── server.js       零依赖 Node 静态服务器
├── install.sh      Debian 一键安装（systemd）
├── xiangqi/        象棋（index.html + logic.js + test.js + test-aivai.js）
├── chess/          国际象棋
├── checkers/       中国跳棋
├── junqi/          陆战军棋
├── doudizhu/       斗地主
├── gomoku/         五子棋
├── spider/         蜘蛛纸牌
├── holdem/         德州扑克
├── 2048/           2048
├── minesweeper/    扫雷
├── snake/          贪吃蛇
├── whack/          打仓鼠
├── shooter/        打飞机
├── tests/          整合测试记录
└── screenshots/    界面截图
```

## 许可证

[MIT](LICENSE) © 2026 Li Chaojie
