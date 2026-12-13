#!/bin/bash
# 棋牌合集一键安装（Debian/Ubuntu）
# 用法: sudo bash install.sh [端口]   默认端口 8080
set -e
PORT="${1:-8080}"
APP_DIR="$(cd "$(dirname "$0")" && pwd)"
SERVICE=board-games

echo "== 棋牌合集安装 =="
echo "目录: $APP_DIR  端口: $PORT"

# 1. 确保 Node 存在
if ! command -v node >/dev/null 2>&1; then
  echo "未检测到 Node，正在安装 nodejs ..."
  apt-get update -y
  apt-get install -y nodejs
fi
echo "Node 版本: $(node --version)"

# 2. 写 systemd 服务（开机自启、崩溃自动重启）
cat > /etc/systemd/system/${SERVICE}.service <<EOF
[Unit]
Description=Board Games (棋牌合集)
After=network.target

[Service]
Type=simple
WorkingDirectory=${APP_DIR}
ExecStart=$(command -v node) ${APP_DIR}/server.js ${PORT}
Restart=always
RestartSec=3

[Install]
WantedBy=multi-user.target
EOF

systemctl daemon-reload
systemctl enable ${SERVICE}
systemctl restart ${SERVICE}
sleep 1
systemctl --no-pager --lines=5 status ${SERVICE} || true

IP=$(hostname -I 2>/dev/null | awk '{print $1}')
echo ""
echo "安装完成！浏览器打开: http://${IP:-服务器IP}:${PORT}/"
echo "常用命令: systemctl status|restart|stop ${SERVICE}"
echo "如云服务器有防火墙/安全组，请放行 TCP ${PORT} 端口。"
