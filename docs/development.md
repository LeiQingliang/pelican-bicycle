# 开发与发布

## 从哪里改

| 目录 | 职责 |
| --- | --- |
| `src/world/`、`src/core/` | 环岛路径、地形、环境、花木、景物与通用几何计算 |
| `src/ride/`、`src/rider/` | 骑行物理、车辆、镜头和角色动画 |
| `src/input/`、`src/audio/` | 输入优先级、语音与手势生命周期、合成音效 |
| `src/page.html`、`src/ui/`、`src/images/` | 界面、地图、手记、交互与视觉资源 |
| `src/runtime/` | 初始化、逐帧更新、画质调节和中断恢复 |
| `gesture-assets/`、`vendor/` | 本地提供的模型和运行库，第三方版本及来源随仓库保留 |

场景单元在同一个异步初始化函数中运行，装配顺序集中在 `scripts/build.py` 的 `UNITS`。两种发行格式使用相同的场景与输入代码。修改源码后运行以下命令同步根目录的单文件版。

```sh
python scripts/build.py --update-standalone
python -m http.server 8000 --bind 127.0.0.1 --directory dist
```

## 本地验证

构建需要 Python 3.11+。浏览器测试使用 Node.js 22+ 和锁文件中的 Playwright。依赖仅用于开发。

```sh
python scripts/build.py --check
python -m unittest discover -s tests -v
npm ci
npx playwright-core install chromium
npm test
```

Linux 全新环境可以运行 `npx playwright-core install --with-deps chromium`。已有 Chrome 的开发机也可把 `CHROME_PATH` 指向其可执行文件。浏览器测试自行启动本地服务器，权限和媒体输入使用测试设备。

资源测试重组并解压全部模型和两种 WASM 分片，逐字节对照原件。构建测试检查页面引用、静态资源哈希、离线包和同环境下两次构建的一致性。浏览器测试直接访问构建后的页面，覆盖桌面操作、手机触控、驻车、不同帧率的转向、传感器权限与停用。

## 发布与回退

拉取请求运行验证。主分支使用同一套检查，通过后把本次测试的 `dist/` 交给 Pages。工作流只在部署作业中申请 Pages 写权限。线上进入页引用按内容命名的资源，离线包与其 SHA-256 位于 `downloads/`。需要核对下载时，可在 PowerShell 运行 `Get-FileHash .\pelican-bicycle.zip -Algorithm SHA256`，与同目录的 `SHA256SUMS.txt` 比对。

要撤回某次上线，将对应变更回退到主分支并通过相同检查；也可从 Actions 重新运行已验证提交的发布工作流。Pages 的发布源使用 GitHub Actions。查看[当前工作流](../.github/workflows/verify-pages.yml)和[部署历史](https://github.com/LeiQingliang/pelican-bicycle/deployments)。
