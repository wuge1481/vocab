# 语感单词(YuGan Vocab)

自用的免费「听句跟读」背单词应用 —— 复刻「光言道·语感记单词」的学习理念:

> 系统朗读一句固定例句 → 「叮」提示音 → 你跟读 → 熟练度累积(+25%/次, 可调)→ 达到阈值进入间隔复习(1/3/7/15/30 天)。不考拼写、不逼背词义, 靠「听+说」让大脑在语音和语境中自然吸收单词。

在线地址:https://wuge1481.github.io/vocab/

## 功能

- **词书**:高考 3500 / 四级 / 六级 / 考研 / 雅思 / 托福 / 日语 JLPT N5–N1 / 五十音
- **学习**:自动朗读例句 → 提示音 → 跟读;单词发音;跟读录音回放自查
- **记忆**:熟练度累积、掌握阈值、间隔复习、「没记住」降级;首页显示待复习数
- **生词本**:全词库搜索、手动添加、AI 查词(本机 key)
- **数据**:例句固定(每词一条, AI 生成);进度存浏览器本地, 支持导出/导入
- **形态**:移动优先 + 深色主题 + PWA(可添加到主屏幕)

## 数据来源

- 词表:开源项目 [qwerty-learner](https://github.com/Kaiyiwing/qwerty-learner) 的公开词典文件
- 例句:DeepSeek 批量生成(`enrich.mjs`)
- 发音:浏览器系统 TTS(免费);可选升级为微软神经网络音色(见下)

## 自然语音(可选, 推荐)

系统 TTS 音色较机械。想要和原站同款的真人级神经语音:

1. 注册免费 Cloudflare 账号 → Workers 与 Pages → 创建 Worker
2. 粘贴 `worker/tts-worker.js` 全部内容 → 部署(无需任何 key, 免费额度足够个人使用)
3. 把 Worker 地址(如 `https://tts-xxx.workers.dev`)填进网站「设置 → 自然语音代理地址」
4. 之后所有单词/例句发音自动走微软真人音色(ja-JP-NanamiNeural / en-US-AriaNeural), 失败自动回落系统音色

## 目录

- `fetch-books.mjs` 下载开源词表并归一化 → `raw/`
- `enrich.mjs` DeepSeek 批量生成例句(断点续跑)→ `books/`
- `build.mjs` 复制词书到 `site/books/` + 生成索引与搜索表
- `deploy.mjs` 全量部署到 GitHub Pages 仓库
- `worker/tts-worker.js` 自然语音 Worker(Cloudflare)
- `site/` 站点(纯静态, 无构建)

## 本地运行

任意静态服务器指向 `site/`, 例如:

```bash
npx serve site
```

## 部署

`site/` 内容即 GitHub Pages 根目录(仓库 wuge1481/vocab)。
