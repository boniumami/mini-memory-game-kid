/* =========================================================
 * app.js - 全局入口
 * 负责：全局数据、语音音频上下文（innerAudioContext）
 * ========================================================= */
const CONFIG = require("./utils/config.js");

App({
  globalData: {
    // 语音开关（与 CONFIG.speech.enabled 同步）
    speechEnabled: CONFIG.speech.enabled,
    // 音频上下文（懒创建）
    audioCtx: null,
  },

  onLaunch() {
    // 预创建音频上下文，避免首次播放延迟
    this.initAudio();
  },

  /** 创建 innerAudioContext（方案 B：播放 assets/audio 下的音频文件） */
  initAudio() {
    if (this.globalData.audioCtx) return;
    try {
      const ctx = wx.createInnerAudioContext();
      // 静音模式下也播放（儿童游戏需要语音提示）
      ctx.obeyMuteSwitch = false;
      ctx.onError(() => {
        /* 音频文件缺失或播放失败时静默忽略，不影响游戏 */
      });
      this.globalData.audioCtx = ctx;
    } catch (e) {
      this.globalData.audioCtx = null;
    }
  },

  /**
   * 语音播放（方案 B）
   * @param {string} key CONFIG.audioMap 中的键
   * 若音频文件不存在，onError 静默跳过
   */
  speak(key) {
    if (!this.globalData.speechEnabled || !key) return;
    const file = CONFIG.audioMap[key];
    if (!file) return;
    this.initAudio();
    const ctx = this.globalData.audioCtx;
    if (!ctx) return;
    try {
      ctx.stop();
      ctx.src = "/assets/audio/" + file;
      ctx.play();
    } catch (e) {
      /* 忽略语音错误 */
    }
  },

  /** 停止语音 */
  stopSpeak() {
    const ctx = this.globalData.audioCtx;
    if (ctx) {
      try { ctx.stop(); } catch (e) {}
    }
  },
});
