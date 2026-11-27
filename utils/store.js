/* =========================================================
 * store.js - 存储层（wx.getStorageSync / wx.setStorageSync）
 * 替换原 H5 的 localStorage
 * ========================================================= */
const CONFIG = require("./config.js");

const Store = {
  /** 读取全部数据，带默认结构 */
  load() {
    const def = {
      avatarId: null,
      stars: 0,
      badges: { recallMaster: false, sortMaster: false },
      // 回忆寻宝自适应状态
      recall: {
        level: CONFIG.recall.startCount,
        upStreak: 0,
        downStreak: 0,
        sequenceUnlocked: false,
        freeStreak: 0,
      },
      // 每日主线记录：{ date: { recallCorrect, recallTotal, sortCorrect, sortTotal, stars } }
      daily: {},
      // 复习队列：[{ id, level, dueDate, streak, done }]
      reviews: [],
      // 最近一次完成日期
      lastPlayDate: null,
      // 家长面板：关卡开放设置（true=开放）
      stageConfig: { recall: true, sort: true, story: true, similar: true },
      // 难度分层体系状态
      progress: {
        currentLevel: 1,        // 当前等级 1/2/3
        unlockStreak: 0,        // 当前等级连续达标次数
        unlocked: [1],          // 已解锁等级
        history: [],            // 历史记录：[{ date, level, stages:[{type, correct, total, passed}] }]
      },
    };
    try {
      const raw = wx.getStorageSync(CONFIG.storageKey);
      if (!raw) return def;
      const data = typeof raw === "string" ? JSON.parse(raw) : raw;
      // 合并默认值，防止旧数据缺字段
      const progress = Object.assign({}, def.progress, data.progress || {});
      if (!Array.isArray(progress.unlocked) || progress.unlocked.length === 0) {
        progress.unlocked = [1];
      }
      if (!Array.isArray(progress.history)) progress.history = [];
      return Object.assign({}, def, data, {
        badges: Object.assign({}, def.badges, data.badges || {}),
        recall: Object.assign({}, def.recall, data.recall || {}),
        daily: data.daily || {},
        reviews: Array.isArray(data.reviews) ? data.reviews : [],
        stageConfig: Object.assign({}, def.stageConfig, data.stageConfig || {}),
        progress,
      });
    } catch (e) {
      return def;
    }
  },

  /** 保存全部数据 */
  save(data) {
    try {
      wx.setStorageSync(CONFIG.storageKey, JSON.stringify(data));
    } catch (e) {
      /* 存储失败静默处理 */
    }
  },

  /** 清空 */
  clear() {
    try {
      wx.removeStorageSync(CONFIG.storageKey);
    } catch (e) {}
  },
};

module.exports = Store;
