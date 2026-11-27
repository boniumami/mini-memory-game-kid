# 语音音频文件清单（方案 B）

本目录用于存放语音提示音频。`app.js` 中的 `speak()` 会通过
`wx.createInnerAudioContext()` 播放 `assets/audio/` 下的 mp3 文件。

> 说明：**音频文件缺失不会报错**，`onError` 会静默跳过，游戏照常运行。
> 如需语音提示，请按下列文件名放入对应 mp3（建议 1~3 秒、中文童声、采样率 44.1kHz）。

## 需要的文件（与 utils/config.js 的 audioMap 一一对应）

| 文件名 | 触发场景 |
| --- | --- |
| strategy-recall-free.mp3 | 回忆寻宝·自由回忆策略提示 |
| strategy-recall-seq.mp3 | 回忆寻宝·顺序回忆策略提示 |
| recall-correct.mp3 | 回忆寻宝答对 |
| recall-correct-seq.mp3 | 顺序回忆答对 |
| recall-clue-wrong.mp3 | 回忆寻宝·选错提示 |
| recall-clue-miss.mp3 | 回忆寻宝·漏选提示 |
| sort-strategy.mp3 | 分类小管家策略提示 |
| sort-wrong.mp3 | 分类放错提示 |
| sort-perfect.mp3 | 分类全对 |
| sort-done.mp3 | 分类完成（有错误） |
| story-strategy.mp3 | 图像联想小故事策略提示 |
| story-correct.mp3 | 故事关答对 |
| story-clue-wrong.mp3 | 故事关选错提示 |
| story-clue-miss.mp3 | 故事关漏选提示 |
| story-submit.mp3 | 提交小故事 |
| similar-strategy.mp3 | 相似干扰回忆策略提示 |
| similar-correct.mp3 | 相似干扰答对 |
| similar-clue-wrong.mp3 | 相似干扰选错提示 |
| similar-clue-miss.mp3 | 相似干扰漏选提示 |

## 快速开始（无音频也能跑）

1. 直接运行小程序即可，语音会自动跳过。
2. 想加语音时，把上面 19 个 mp3 放进本目录即可，无需改代码。
3. 若想临时关闭语音，点首页右上角 🔊 图标切换为 🔇。
