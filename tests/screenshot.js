// 整合验证：用 Electron 无头渲染每款游戏并截图（手机竖屏 390x844），收集页面 JS 错误
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');

const BASE = 'http://127.0.0.1:18080';
const OUT = path.join(__dirname, '..', 'screenshots');
const pages = [
  ['home', '/'],
  ['xiangqi', '/xiangqi/'],
  ['chess', '/chess/'],
  ['checkers', '/checkers/'],
  ['junqi', '/junqi/'],
  ['doudizhu', '/doudizhu/'],
];
const sleep = ms => new Promise(r => setTimeout(r, ms));

app.disableHardwareAcceleration();
app.whenReady().then(async () => {
  const win = new BrowserWindow({ width: 390, height: 844, show: false, webPreferences: { sandbox: false } });
  const results = [];
  for (const [name, url] of pages) {
    const errors = [];
    const onConsole = (e, level, msg) => { if (level >= 3) errors.push(msg); };
    win.webContents.on('console-message', onConsole);
    try {
      await win.loadURL(BASE + url);
      await sleep(1200);
      // 在棋盘/页面中部点一下，验证点击不报错（选子/按钮等）；主页不点，避免点进游戏
      if (name !== 'home') {
      win.webContents.sendInputEvent({ type: 'mouseDown', x: 195, y: 420, button: 'left', clickCount: 1 });
      win.webContents.sendInputEvent({ type: 'mouseUp', x: 195, y: 420, button: 'left', clickCount: 1 });
      await sleep(600);
      }
      const img = await win.webContents.capturePage();
      const file = path.join(OUT, name + '.png');
      fs.writeFileSync(file, img.toPNG());
      const title = await win.webContents.executeJavaScript('document.title');
      results.push({ name, url, title, screenshot: file, bytes: fs.statSync(file).size, jsErrors: errors });
    } catch (e) {
      results.push({ name, url, error: String(e), jsErrors: errors });
    }
    win.webContents.removeListener('console-message', onConsole);
  }
  console.log(JSON.stringify(results, null, 2));
  app.quit();
});
