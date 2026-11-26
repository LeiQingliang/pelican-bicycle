# 鹈鹕环岛

沿着海边公路骑过白屋和栈桥，或在岔口拐进草地，去找海角的灯塔。车筐里有鱼，按 F 抛一条，抬头看看鹈鹕能不能接住。

**[开始骑行](https://leiqingliang.github.io/pelican-bicycle/)** · [下载离线版](https://leiqingliang.github.io/pelican-bicycle/downloads/pelican-bicycle.zip) · [游戏反馈](https://github.com/LeiQingliang/pelican-bicycle/issues)

[![系着围巾的鹈鹕骑着红色自行车经过海边，远处有一艘帆船](preview.jpg)](https://leiqingliang.github.io/pelican-bicycle/)

## 操作

- 拖动画面环绕观察，滚轮或双指缩放。控制台可切换八个机位。
- 左上角可在「巡航」与「自由骑行」间切换。长按 A / D 或左右方向键，控制车道位置或自由转弯。W 加力，S 刹车，X 刹停，U 调头，R 回到最近的公路。
- 触屏摇杆左右掌舵，上推加力，下拉制动。地图在自由骑行时显示实际位置和最近的地标。
- 点左上角小地图，在「探访手记」中选择目的地。橙色箭头是车头朝向，金色圆环是目的地。收起地图后，仪表继续显示目标和剩余距离；自由骑行时，方向箭头随车头转动。骑过入口或靠近景物就能点亮手记，五处地标的进度保存在当前浏览器。
- 按 F 抛鱼，按住空格展翅。
- 点击时刻滑杆探索昼夜。按 P 暂停或继续，M 切换声音，H 隐藏或显示界面。

## 语音与手势

在左上角打开「语音与手势」，单独开启想用的输入方式。

- **中文语音**　点击开启后，环境声和动作音效会立即静音。一次说一个口令，如“自由骑行”“左转”“刹车”或“起步”。关闭语音或拒绝麦克风权限后，游戏沿用开启语音前的声音设置。语音识别由浏览器提供，部分浏览器会将音频发送给其服务商。
- **摄像头手势**　首次开启时，支持原生解压的浏览器会按需下载约 10 MB 的识别资源。手腕向镜像预览的左、右侧移动即可转向，握拳刹车、竖拇指加力时也能同时转弯。说“刹车”后须松开拇指再竖起才能重新加力。摄像画面在设备上处理。暂停骑行会暂停取帧，页面进入后台会关闭摄像头和语音监听。

## 本地运行

解压离线包，用支持 WebGL 2 的浏览器打开 `index.html` 即可骑行。若要使用本机摄像头，保留解压后的 `gesture-assets/` 目录，并在同一目录启动本地服务。然后打开 [本机游戏页面](http://localhost:8000/)。

```sh
python -m http.server 8000 --bind 127.0.0.1
```

## 开发与发布

从 `src/` 修改游戏，用 Python 3.11 或更高版本构建。在线版将渲染器、游戏逻辑、样式和封面分开缓存。仓库根目录的 `index.html` 是同一源码生成的离线版本。

```sh
python scripts/build.py --update-standalone
python -m http.server 8000 --bind 127.0.0.1 --directory dist
```

主分支通过构建、资源完整性检查和浏览器回归测试后，GitHub Actions 才会把该次构建发布到 Pages。[开发与发布说明](docs/development.md) · [构建记录](https://github.com/LeiQingliang/pelican-bicycle/actions/workflows/verify-pages.yml)

三维渲染使用 Three.js，手部识别使用 MediaPipe。[Three.js 许可](THIRD_PARTY_NOTICES.txt) · [MediaPipe 许可与模型来源](gesture-assets/NOTICE.txt)
