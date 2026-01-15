# YouTube 视频下载器

一个简单易用的在线 YouTube 视频下载器，支持多画质选择。

## 功能特点

- 🎬 支持 YouTube 视频链接解析
- 🎥 多种画质选择（4K, 2K, 1080p, 720p, 480p 等）
- 📥 一键下载到本地
- 🎨 现代化 UI 设计

## 技术栈

- **前端框架**: Next.js 16 + React 19
- **样式**: Tailwind CSS
- **视频处理**: ytdl-core

## 安装和运行

### 1. 安装依赖

```bash
cd youtube-downloader
npm install
```

### 2. 启动开发服务器

```bash
npm run dev
```

打开浏览器访问 [http://localhost:3000](http://localhost:3000)

### 3. 构建生产版本

```bash
npm run build
npm start
```

## 使用方法

1. 在输入框中粘贴 YouTube 视频链接
2. 点击"获取视频"按钮
3. 等待视频信息加载完成
4. 选择想要的画质
5. 点击下载按钮

## 注意事项

- 仅供个人学习和研究使用
- 请遵守 YouTube 的服务条款
- 下载的视频请勿用于商业用途

## 项目结构

```
youtube-downloader/
├── app/
│   ├── api/
│   │   ├── video-info/    # 获取视频信息 API
│   │   └── download/       # 下载视频 API
│   ├── globals.css        # 全局样式
│   ├── layout.js          # 根布局
│   └── page.js            # 主页面
├── components/            # 组件目录
├── lib/                   # 工具函数
└── public/                # 静态资源
```

## 许可证

MIT
