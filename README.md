# 本地图片工作台 · Local Image Workbench

**[在线试用（无需安装）](https://yscyao.com/tools/image/)** · [Try online](https://yscyao.com/tools/image/)（网页版提供教程配图示例，下载或克隆后仍可离线使用。）

一个无需安装、无需账号、无需上传的图片批处理工具。浏览器本地完成图片缩放、中心裁剪、格式转换、压缩与下载；适合制作网站配图、缩小附件、统一社交媒体图片尺寸。

**纯静态网页 · 无框架 · 无外部资源 · 无数据上传 · MIT 协议**

## 快速使用

1. 下载或克隆本仓库，解压（如需要）。
2. 直接使用现代浏览器打开 `index.html`。不需要构建、安装依赖或 API Key。
3. 选择输出格式、缩放方式、目标宽高与 JPEG/WebP 画质。
4. 拖入图片或点击“选择图片”，然后点击“开始批量处理”。
5. 预览每张结果的尺寸和体积。单张点击“下载”，或者选择“下载全部（ZIP）”。

也可以从命令行运行本地静态服务器：

```sh
python3 -m http.server 8000
```

然后打开 <http://localhost:8000>。部署到 GitHub Pages 时，选择仓库默认分支的根目录作为发布源即可，不需要执行构建。

## 功能

| 功能 | 说明 |
|---|---|
| 批量导入 | 文件选择与拖放，最多 30 张 |
| 输出格式 | JPG、PNG、WebP |
| 等比缩放 | 在指定宽高范围内完整保留画面（不会拉伸） |
| 中心裁剪 | 先按目标宽高比中心裁剪，再等比缩放 |
| 保持原尺寸 | 只转换格式或压缩画质 |
| 允许放大 | 默认关闭；小图不会被放大。中心裁剪时尺寸可能小于目标值 |
| 画质调整 | JPEG / WebP 支持 10%–100%；PNG 为无损编码，不使用此设置 |
| 结果比较 | 查看每张图片及整个成功批次的原始/输出体积、百分比变化 |
| 下载 | 单个文件，或无第三方 ZIP 库的独立批量打包；支持中文文件名 |
| 错误处理 | 文件类型、尺寸、大小检查；单图失败不影响其他图片；可停止后续处理 |

### 支持与限制

- 输入：现代浏览器能够解码的静态 JPG、PNG、WebP、AVIF、BMP。AVIF/BMP 支持取决于浏览器与系统。**不支持 SVG / GIF**；浏览器可能只保留动画 PNG / WebP 的首帧。本工具不是动画编辑器。
- 输出：JPG / PNG / WebP；若浏览器不支持 WebP 编码会显示错误，可切换至 JPG 或 PNG。
- 每批最多 30 个文件，每个输入不超过 30 MiB，原图和输出上限 4000 万像素，输出边长上限 8192 像素。每批结果或 ZIP 最多 200 MiB。手机等低内存设备建议分批处理。
- PNG 和 WebP 能保留透明背景；转换为 JPG 时透明区域填白色。
- 文件重新编码时不会保留原始 EXIF / IPTC / XMP 等元数据。颜色、旋转、色彩配置文件处理与浏览器实现有关，清理元数据不能替代对图片画面中敏感文字的打码。
- JPEG / WebP 画质是浏览器编码器的提示参数，不保证输出体积一定比原图小，也不保证各浏览器的画质完全一致。
- 改变设置后会清除旧结果，需要重新处理。已下载文件及原文件均不会被修改。
- ZIP 使用 STORE 模式（图片已经压缩，通常不需要再次压缩），并使用 UTF-8 文件名和 CRC-32 校验。超出批量体积上限时，请拆分批次。
- 页面没有账号、统计、外部字体、CDN 或图片网络请求。若从网站访问，初次加载网页自身仍正常需要网络；将全部文件下载到设备后可离线打开。

## 开发和测试

项目不依赖 npm 软件包。需要 Node.js 20+ 才能运行测试。

```sh
node --test tests/*.test.js
```

测试覆盖参数校验、文件限制、缩放/裁剪几何、文件名冲突、ZIP 结构、中文文件名与 CRC-32 校验。

**真实浏览器烟雾测试**：运行上面的 Python 静态服务器，再打开 <http://localhost:8000/tests/browser-smoke.html>。页面会生成一张含透明区域的测试图片，自动导入、缩放并下载 PNG 与 JPG（下载被测试拦截，不创建实际下载文件），检查尺寸、透明度/白底、批次状态及 ZIP 结果。也可以直接打开工具手动测试真实图片和不同尺寸、浏览器。

## Project structure

```
index.html               Browser interface (Chinese)
style.css                Responsive, accessible layout
core.js                  Pure validation, geometry, ZIP and filename utilities
app.js                   Local image decoding, Canvas rendering, downloads and UI
tests/core.test.js       Node.js unit tests
tests/browser-smoke.html Real-browser end-to-end smoke test
LICENSE                  MIT
```

## English summary

Local Image Workbench is a dependency-free browser-based batch image utility.
Open `index.html` directly or serve the static files locally. Select JPG, PNG,
or WebP output; choose contain resize, centered cover crop, or original
dimensions; set lossy quality, add images, and process. Download individual
images or a UTF-8 ZIP archive. Image bytes are decoded and encoded in the
browser, never uploaded by this tool. The original files remain unchanged.
Animated images are not supported; browser codec support, color handling, and
available memory can vary. The interface is in Simplified Chinese. Run
`node --test tests/*.test.js` with Node.js 20+ to check pure helpers.

## License

[MIT](LICENSE)
