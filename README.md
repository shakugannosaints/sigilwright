# 法阵工学 · Sigilwright

![法阵工学标题图](assets/share/og.png)

一款以绘制法阵为主要玩法的增量游戏。用几何构筑法阵，把它们接入蓝图以生产和分配元素，再通过研究与星图扩展构筑手段。游戏内的大书库收录机制说明和推荐法阵，Steam 版提供每周试炼与排行榜。

## 游玩

游戏支持简体中文、英文、日文、俄文。[Steam 商店页](https://store.steampowered.com/app/5797700/)

[GitHub Actions](https://github.com/shakugannosaints/sigilwright/actions/workflows/desktop.yml) 提供 Windows x64、Linux x64 和 macOS Apple 芯片的开发构建。有仓库访问权限的用户可从成功运行的 **Artifacts** 下载。

## 本地开发

推荐使用 Node.js 24 和 pnpm 10.18.0。Windows 上请在 NTFS 目录安装依赖。

```sh
pnpm install --frozen-lockfile
pnpm dev
```

在浏览器打开 Vite 输出的地址，默认是 `http://127.0.0.1:3000`。

- `pnpm test` 运行测试，`pnpm lint` 检查代码。
- `pnpm build` 生成 Web 版，输出到 `dist/`。
- `pnpm desktop:package` 为当前平台打包 Electron 桌面版。

## 工程结构

项目使用 TypeScript、React 和 Vite。`src/core` 包含几何解算、生产和存档，`src/content` 定义游戏内容，`src/ui` 实现界面，`desktop` 负责桌面与 Steam 集成。

更多信息见[工程文档](docs/README.md)、[构建与部署](docs/deployment.md)和[更新日志](CHANGELOG.md)。

## 许可证

源码采用 [GNU AGPL 3.0](LICENSE)。字体、音频等第三方资源遵循各自的许可证，见[第三方资源说明](public/licenses/NOTICE.txt)。
