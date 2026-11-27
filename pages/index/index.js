/* =========================================================
 * index.js - 记忆寻宝小管家 主页面逻辑
 * 完整移植原 H5 全部游戏逻辑：
 *   关卡调度 / 回忆寻宝 / 分类小管家 / 图像联想小故事 / 相似干扰回忆
 *   自适应难度 / 等级解锁 / 计分 / 间隔复习 / 家长面板
 * 全部改为小程序数据绑定 + bindtap，无任何 DOM API
 * ========================================================= */
const CONFIG = require("../../utils/config.js");
const Store = require("../../utils/store.js");
const { shuffle, sample, todayStr } = require("../../utils/util.js");

const app = getApp();

/* ---------- 内部运行时状态（不参与渲染，避免 setData 大对象） ---------- */
const runtime = {
  data: null,          // 持久化数据（Store 结构）
  selectedAvatar: null,
  session: null,       // 当前会话
  recallRound: null,
  sortRound: null,
  storyRound: null,
  similarRound: null,
  timerHandle: null,
};

/* =========================================================
 * 工具：等级配置
 * ========================================================= */
function getLevelConfig(levelId) {
  return CONFIG.levels.find((l) => l.id === levelId) || CONFIG.levels[0];
}
function currentLevelId() {
  return runtime.data.progress.currentLevel || 1;
}
function currentLevelStages() {
  return getLevelConfig(currentLevelId()).stages.slice();
}
/* 家长面板开放的关卡（stageConfig 中为 true 的关卡） */
function getEnabledStages() {
  const cfg = runtime.data.stageConfig || {};
  return CONFIG.stageMeta.map((m) => m.id).filter((id) => cfg[id] !== false);
}
/* 当前等级关卡池 ∩ 家长开放关卡 */
function currentPlayableStages() {
  const enabled = getEnabledStages();
  return currentLevelStages().filter((s) => enabled.indexOf(s) >= 0);
}


/* =========================================================
 * 工具：复习
 * ========================================================= */
function isTodayDone() {
  return !!runtime.data.daily[todayStr()];
}
function getDueReviews() {
  const today = todayStr();
  return runtime.data.reviews.filter((r) => !r.done && r.dueDate <= today);
}

/* =========================================================
 * 工具：语音（方案 B，调用 app.speak）
 * ========================================================= */
function speak(key) {
  if (app && typeof app.speak === "function") app.speak(key);
}

Page({
  data: {
    // 屏幕：home / game / result
    screen: "home",
    speechEnabled: CONFIG.speech.enabled,

    // 首页
    avatars: CONFIG.avatars,
    selectedAvatar: null,
    homeLevel: { cur: 1, curName: "", hasNext: false, nextName: "", nextDesc: "", streak: 0, unlockNeed: CONFIG.unlockStreak, pct: 0 },
    homeStatusText: "",
    startBtnText: "开始今天的寻宝",
    startDisabled: true,

    // 游戏通用
    stage: "",            // recall / sort / story / similar
    gameLevelName: "",
    gameRound: "",
    starCount: 0,
    strategyText: "",
    timerShow: false,
    timerPct: 100,
    btnConfirmShow: false,
    btnNextShow: false,
    btnNextText: "继续",

    // 回忆寻宝
    recallCards: [],
    recallHint: "",

    // 分类小管家
    sortItems: [],
    sortBaskets: [],
    sortSelectedIdx: -1,
    sortHint: "",

    // 图像联想小故事
    storyCards: [],
    storyHint: "",
    storyInputShow: false,
    storyInput: "",
    storySubmitted: false,

    // 相似干扰回忆
    similarCards: [],
    similarHint: "",

    // 结算
    resultAvatar: "🐰",
    resultTitle: "",
    resultStarCount: 0,
    resultBadges: [],
    resultLevel: { show: false },
    resultEncourage: "",
    resultReview: "",

    // 家长面板
    parentShow: false,
    parentUnlocked: false,
    parentPwd: "",
    parentPwdErr: "",
    panelToday: { has: false },
    panelStrategy: {},
  },

  /* =========================================================
   * 生命周期
   * ========================================================= */
  onLoad() {
    runtime.data = Store.load();
    if (runtime.data.avatarId) {
      runtime.selectedAvatar = runtime.data.avatarId;
    }
    this.setData({ selectedAvatar: runtime.selectedAvatar });
    this.renderHomeLevel();
    this.updateHomeStatus();
  },

  onUnload() {
    this.clearTimer();
  },

  /* =========================================================
   * 屏幕切换
   * ========================================================= */
  showScreen(name) {
    this.setData({ screen: name });
  },

  /* =========================================================
   * 首页：等级进度
   * ========================================================= */
  renderHomeLevel() {
    const cur = currentLevelId();
    const curCfg = getLevelConfig(cur);
    const nextCfg = CONFIG.levels.find((l) => l.id === cur + 1);
    const streak = runtime.data.progress.unlockStreak || 0;
    const homeLevel = {
      cur,
      curName: curCfg.name,
      hasNext: !!nextCfg,
      nextName: nextCfg ? nextCfg.name : "",
      nextDesc: nextCfg ? nextCfg.desc : "",
      streak,
      unlockNeed: CONFIG.unlockStreak,
      pct: nextCfg ? Math.min(100, Math.round((streak / CONFIG.unlockStreak) * 100)) : 100,
    };
    this.setData({ homeLevel });
  },

  /* =========================================================
   * 首页：状态与开始按钮
   * ========================================================= */
  updateHomeStatus() {
    if (!runtime.selectedAvatar) {
      this.setData({ startDisabled: true, startBtnText: "开始今天的寻宝", homeStatusText: "" });
      return;
    }
    const due = getDueReviews();
    const done = isTodayDone();

    if (done && due.length === 0) {
      this.setData({
        startDisabled: true,
        startBtnText: "今天已经完成啦",
        homeStatusText: "今天已经玩过一轮啦，明天再来吧 🌙",
      });
      return;
    }
    if (due.length > 0) {
      this.setData({
        startDisabled: false,
        startBtnText: "开始复习寻宝",
        homeStatusText: `有 ${due.length} 个宝藏等你复习哦 🔁`,
      });
      return;
    }
    if (currentPlayableStages().length === 0) {
      this.setData({
        startDisabled: true,
        startBtnText: "暂无关卡可玩",
        homeStatusText: "家长还没有开放任何关卡，请到家长面板设置 🛠️",
      });
      return;
    }
    this.setData({ startDisabled: false, startBtnText: "开始今天的寻宝", homeStatusText: "" });
  },


  /* =========================================================
   * 首页：选择角色
   * ========================================================= */
  onSelectAvatar(e) {
    const id = e.currentTarget.dataset.id;
    runtime.selectedAvatar = id;
    runtime.data.avatarId = id;
    Store.save(runtime.data);
    this.setData({ selectedAvatar: id });
    this.updateHomeStatus();
  },

  /* =========================================================
   * 语音开关
   * ========================================================= */
  onToggleSound() {
    const enabled = !this.data.speechEnabled;
    CONFIG.speech.enabled = enabled;
    if (app) app.globalData.speechEnabled = enabled;
    if (!enabled && app && typeof app.stopSpeak === "function") app.stopSpeak();
    this.setData({ speechEnabled: enabled });
  },

  /* =========================================================
   * 会话启动
   * ========================================================= */
  onStart() {
    if (!runtime.selectedAvatar) return;

    const due = getDueReviews();
    const isReview = due.length > 0;

    runtime.session = {
      isReview,
      reviewItems: isReview ? due : [],
      starsEarned: 0,
      recallCorrect: 0,
      recallTotal: 0,
      sortCorrect: 0,
      sortTotal: 0,
      usedSequence: false,
      sortStrategyStars: 0,
      stageStats: {},
      plan: [],
      planIndex: 0,
    };

    if (isReview) {
      // 复习不受家长关卡开关影响（方案 A）
      runtime.session.plan = ["recall"];
    } else {
      const available = currentPlayableStages();
      if (available.length === 0) {
        runtime.session = null;
        wx.showToast({ title: "家长还没有开放任何关卡", icon: "none" });
        return;
      }
      runtime.session.plan = sample(available, Math.min(CONFIG.stagesPerDay, available.length));
    }


    this.setData({ starCount: 0, strategyText: "" });
    this.showScreen("game");
    this.runNextStage();
  },

  /* =========================================================
   * 关卡调度
   * ========================================================= */
  runNextStage() {
    const s = runtime.session;
    if (!s) return;
    if (s.planIndex >= s.plan.length) {
      this.finishSession();
      return;
    }
    const stage = s.plan[s.planIndex];
    if (stage === "recall") this.startRecallSession();
    else if (stage === "sort") this.startSortSession();
    else if (stage === "story") this.startStorySession();
    else if (stage === "similar") this.startSimilarSession();
    else {
      s.planIndex++;
      this.runNextStage();
    }
  },

  /* =========================================================
   * 计分
   * ========================================================= */
  addStars(n) {
    if (!n || n <= 0) return;
    const s = runtime.session;
    s.starsEarned += n;
    runtime.data.stars += n;
    Store.save(runtime.data);
    this.setData({ starCount: s.starsEarned });
  },

  setStrategy(text) {
    this.setData({ strategyText: text || "" });
  },

  /* =========================================================
   * 计时条
   * ========================================================= */
  runTimer(durationMs, onDone) {
    this.clearTimer();
    this.setData({ timerShow: true, timerPct: 100 });
    const start = Date.now();
    runtime.timerHandle = setInterval(() => {
      const elapsed = Date.now() - start;
      const ratio = Math.max(0, 1 - elapsed / durationMs);
      this.setData({ timerPct: Number((ratio * 100).toFixed(1)) });
      if (ratio <= 0) {
        this.clearTimer();
        this.setData({ timerShow: false });
        if (typeof onDone === "function") onDone.call(this);
      }
    }, 60);
  },

  clearTimer() {
    if (runtime.timerHandle) {
      clearInterval(runtime.timerHandle);
      runtime.timerHandle = null;
    }
  },

  /* =========================================================
   * 关卡达标统计
   * ========================================================= */
  recordStageStat(type, isCorrect) {
    const s = runtime.session;
    if (!s) return;
    if (!s.stageStats[type]) s.stageStats[type] = { correct: 0, total: 0 };
    s.stageStats[type].total++;
    if (isCorrect) s.stageStats[type].correct++;
  },

  /* =========================================================
   * ============ 回忆寻宝 ============
   * ========================================================= */
  startRecallSession() {
    const s = runtime.session;
    s.recallRoundIndex = 0;
    this.setData({
      stage: "recall",
      gameLevelName: s.isReview ? "复习寻宝" : "回忆寻宝",
      btnConfirmShow: false,
      btnNextShow: false,
    });
    this.nextRecallRound();
  },

  nextRecallRound() {
    const s = runtime.session;
    const total = s.isReview ? s.reviewItems.length : CONFIG.recall.roundsPerSession;

    if (s.recallRoundIndex >= total) {
      s.planIndex++;
      this.runNextStage();
      return;
    }

    this.setData({ gameRound: `第 ${s.recallRoundIndex + 1} / ${total} 轮` });

    let count;
    if (s.isReview) {
      const item = s.reviewItems[s.recallRoundIndex];
      count = item ? item.level : CONFIG.recall.startCount;
    } else {
      count = runtime.data.recall.level;
    }
    count = Math.max(CONFIG.recall.minCount, Math.min(CONFIG.recall.maxCount, count));

    const useSequence = !s.isReview && runtime.data.recall.sequenceUnlocked && Math.random() < 0.5;

    const targets = sample(CONFIG.recallPool, count);
    const distractors = sample(
      CONFIG.recallPool.filter((x) => !targets.includes(x)),
      CONFIG.recall.candidateExtra
    );
    const candidates = shuffle(targets.concat(distractors));

    runtime.recallRound = { targets, candidates, useSequence, selected: [], phase: "show" };

    const strategyText = useSequence
      ? "试试按顺序记：先记第一个，再记第二个，像排队一样～"
      : "小妙招：把卡片分成小组合来记，比如「水果一组、动物一组」～";
    this.setStrategy(strategyText);
    speak(useSequence ? "recall_strategy_seq" : "recall_strategy_free");

    this.showRecallCards(targets, useSequence);
  },

  showRecallCards(targets, useSequence) {
    const cards = targets.map((emoji, idx) => ({
      key: "t_" + idx + "_" + emoji,
      emoji,
      order: useSequence ? idx + 1 : 0,
      cls: "",
    }));
    this.setData({
      recallCards: cards,
      recallHint: useSequence ? "按顺序看一遍，记住它们的先后哦" : "仔细看看这些卡片，记住它们",
      btnConfirmShow: false,
      btnNextShow: false,
    });

    const showMs = Math.min(
      CONFIG.recall.maxShowMs,
      CONFIG.recall.baseShowMs + (targets.length - 1) * CONFIG.recall.perCardExtraMs
    );
    this.runTimer(showMs, this.hideRecallCards);
  },

  hideRecallCards() {
    const round = runtime.recallRound;
    if (!round) return;
    round.phase = "select";

    const cards = round.candidates.map((emoji, idx) => ({
      key: "c_" + idx + "_" + emoji,
      emoji,
      order: 0,
      cls: "selectable",
    }));
    this.setData({
      recallCards: cards,
      recallHint: "刚才看到了哪些？点一点把它们找出来吧",
      btnConfirmShow: true,
      btnNextShow: false,
    });
  },

  /* =========================================================
   * ============ 分类小管家 ============
   * ========================================================= */
  startSortSession() {
    const s = runtime.session;
    s.sortRoundIndex = 0;
    this.setData({
      stage: "sort",
      gameLevelName: "分类小管家",
      btnConfirmShow: false,
      btnNextShow: false,
    });
    this.nextSortRound();
  },

  nextSortRound() {
    const s = runtime.session;
    const total = CONFIG.sort.roundsPerSession;
    if (s.sortRoundIndex >= total) {
      s.planIndex++;
      this.runNextStage();
      return;
    }
    this.setData({ gameRound: `第 ${s.sortRoundIndex + 1} / ${total} 轮` });

    const perCat = Math.max(1, Math.floor(CONFIG.sort.itemsPerRound / CONFIG.sortCategories.length));
    let items = [];
    CONFIG.sortCategories.forEach((cat) => {
      sample(cat.items, perCat).forEach((emoji) => {
        items.push({ emoji, catId: cat.id });
      });
    });
    items = shuffle(items);

    runtime.sortRound = { items, placed: 0, correct: 0, wrong: 0, phase: "sort" };

    const strategyText = "小妙招：先看看它属于哪一类，再放进对应的筐里～";
    this.setStrategy(strategyText);
    speak("sort_strategy");

    this.renderSortStage();
  },

  renderSortStage() {
    const round = runtime.sortRound;
    const sortItems = round.items.map((item, idx) => ({
      idx,
      emoji: item.emoji,
      placed: !!item.placed,
      wrongFlash: false,
    }));
    const sortBaskets = CONFIG.sortCategories.map((cat) => ({
      id: cat.id,
      name: cat.name,
      emoji: cat.emoji,
      placedItems: [],
    }));
    this.setData({
      sortItems,
      sortBaskets,
      sortSelectedIdx: -1,
      sortHint: "先点卡片，再点对应的筐把它放进去",
    });
  },

  onSortSelectItem(e) {
    const idx = Number(e.currentTarget.dataset.idx);
    const round = runtime.sortRound;
    if (!round || round.phase !== "sort") return;
    const item = round.items[idx];
    if (!item || item.placed) return;
    this.setData({ sortSelectedIdx: idx });
  },

  onSortDropBasket(e) {
    const catId = e.currentTarget.dataset.catid;
    const idx = this.data.sortSelectedIdx;
    if (idx < 0) return;
    this.handleDrop(idx, catId);
  },

  handleDrop(idx, catId) {
    const round = runtime.sortRound;
    if (!round || round.phase !== "sort") return;
    const item = round.items[idx];
    if (!item || item.placed) return;

    if (item.catId === catId) {
      // 正确
      item.placed = true;
      round.placed++;
      round.correct++;
      this.addStars(CONFIG.stars.sortCorrect);

      // 更新数据：从池中移除，加入对应筐
      const sortItems = this.data.sortItems.map((it) =>
        it.idx === idx ? Object.assign({}, it, { placed: true }) : it
      );
      const sortBaskets = this.data.sortBaskets.map((b) =>
        b.id === catId ? Object.assign({}, b, { placedItems: b.placedItems.concat(item.emoji) }) : b
      );
      this.setData({ sortItems, sortBaskets, sortSelectedIdx: -1, sortHint: "放对啦！继续加油～" });
    } else {
      // 错误：弱提示，不移动
      round.wrong++;
      const catName = (CONFIG.sortCategories.find((c) => c.id === item.catId) || {}).name || "";
      const sortItems = this.data.sortItems.map((it) =>
        it.idx === idx ? Object.assign({}, it, { wrongFlash: true }) : it
      );
      this.setData({
        sortItems,
        sortSelectedIdx: -1,
        sortHint: `再想想～它好像不是这一类哦（提示：它属于「${catName}」吗？）`,
      });
      speak("sort_wrong");
      setTimeout(() => {
        const reset = this.data.sortItems.map((it) =>
          it.idx === idx ? Object.assign({}, it, { wrongFlash: false }) : it
        );
        this.setData({ sortItems: reset });
      }, 400);
    }

    if (round.placed >= round.items.length) {
      this.finishSortRound();
    }
  },

  finishSortRound() {
    const round = runtime.sortRound;
    const s = runtime.session;
    round.phase = "done";
    s.sortTotal++;
    const perfect = round.wrong === 0;
    this.recordStageStat("sort", perfect);

    if (perfect) {
      s.sortCorrect++;
      this.addStars(CONFIG.stars.sortStrategy);
      s.sortStrategyStars++;
      const msg = "全部分对啦！你把它们分成了小组合，这样记得更牢！";
      this.setStrategy(msg);
      speak("sort_perfect");
    } else {
      const msg = "分类完成！分组记忆是个好办法，下次试试先想类别再放～";
      this.setStrategy(msg);
      speak("sort_done");
    }

    this.setData({
      sortHint: perfect ? "完美分组！⭐ 策略星星 +1" : "完成啦，分组记忆会越来越熟练～",
      btnNextShow: true,
      btnNextText: s.sortRoundIndex + 1 >= CONFIG.sort.roundsPerSession ? "完成分类关" : "下一轮",
    });
  },

  /* =========================================================
   * ============ 图像联想小故事 ============
   * ========================================================= */
  startStorySession() {
    const s = runtime.session;
    s.storyRoundIndex = 0;
    this.setData({
      stage: "story",
      gameLevelName: "图像联想小故事",
      btnConfirmShow: false,
      btnNextShow: false,
    });
    this.nextStoryRound();
  },

  nextStoryRound() {
    const s = runtime.session;
    const total = CONFIG.story.roundsPerSession;
    if (s.storyRoundIndex >= total) {
      s.planIndex++;
      this.runNextStage();
      return;
    }
    this.setData({ gameRound: `第 ${s.storyRoundIndex + 1} / ${total} 轮` });

    const lv = currentLevelId();
    let count = CONFIG.story.baseCount + (lv - 1) * CONFIG.story.perLevelExtra;
    count = Math.max(CONFIG.story.baseCount, Math.min(CONFIG.story.maxCount, count));

    const targets = sample(CONFIG.recallPool, count);
    const distractors = sample(
      CONFIG.recallPool.filter((x) => !targets.includes(x)),
      CONFIG.story.candidateExtra
    );
    const candidates = shuffle(targets.concat(distractors));

    runtime.storyRound = { targets, candidates, selected: [], phase: "show", storySubmitted: false };

    const strategyText = "试着把这几个东西编一个小故事，把它们串起来记住～";
    this.setStrategy(strategyText);
    speak("story_strategy");

    const cards = targets.map((emoji, idx) => ({ key: "t_" + idx + "_" + emoji, emoji, cls: "" }));
    this.setData({
      storyCards: cards,
      storyHint: "观察这些卡片，想想怎么编个小故事",
      storyInputShow: false,
      storyInput: "",
      storySubmitted: false,
      btnConfirmShow: false,
      btnNextShow: false,
    });

    const showMs = Math.min(
      CONFIG.story.maxShowMs,
      CONFIG.story.baseShowMs + (targets.length - 1) * CONFIG.story.perCardExtraMs
    );
    this.runTimer(showMs, this.hideStoryCards);
  },

  hideStoryCards() {
    const round = runtime.storyRound;
    if (!round) return;
    round.phase = "select";
    const cards = round.candidates.map((emoji, idx) => ({
      key: "c_" + idx + "_" + emoji,
      emoji,
      cls: "selectable",
    }));
    this.setData({
      storyCards: cards,
      storyHint: "刚才看到了哪些？点一点把它们找出来吧",
      btnConfirmShow: true,
      btnNextShow: false,
    });
  },

  onStoryInput(e) {
    this.setData({ storyInput: e.detail.value });
  },

  onSubmitStory() {
    const round = runtime.storyRound;
    const s = runtime.session;
    if (!round || round.storySubmitted) return;
    const text = (this.data.storyInput || "").trim();
    if (!text) {
      this.setData({ storyHint: "先写一句小故事再提交吧～" });
      return;
    }
    round.storySubmitted = true;
    this.addStars(CONFIG.story.storyStar);
    s.storyStrategyStars = (s.storyStrategyStars || 0) + 1;
    const msg = "好棒！你把它们编成了故事，这样更容易记住！";
    this.setStrategy(msg);
    speak("story_submit");
    this.setData({
      storyHint: `小故事收到啦！⭐ 策略星星 +${CONFIG.story.storyStar}`,
      storySubmitted: true,
    });
  },

  /* =========================================================
   * ============ 相似干扰回忆 ============
   * ========================================================= */
  startSimilarSession() {
    const s = runtime.session;
    s.similarRoundIndex = 0;
    this.setData({
      stage: "similar",
      gameLevelName: "相似干扰回忆",
      btnConfirmShow: false,
      btnNextShow: false,
    });
    this.nextSimilarRound();
  },

  nextSimilarRound() {
    const s = runtime.session;
    const total = CONFIG.similar.roundsPerSession;
    if (s.similarRoundIndex >= total) {
      s.planIndex++;
      this.runNextStage();
      return;
    }
    this.setData({ gameRound: `第 ${s.similarRoundIndex + 1} / ${total} 轮` });

    const lv = currentLevelId();
    let count = CONFIG.similar.baseCount + (lv - 1) * CONFIG.similar.perLevelExtra;
    count = Math.max(CONFIG.similar.baseCount, Math.min(CONFIG.similar.maxCount, count));
    let distractorCount = CONFIG.similar.baseDistractors + (lv - 1) * CONFIG.similar.perLevelExtraDistractors;
    distractorCount = Math.max(CONFIG.similar.baseDistractors, Math.min(CONFIG.similar.maxDistractors, distractorCount));

    const groups = shuffle(CONFIG.similarGroups);
    const targets = [];
    const similarDistractors = [];
    for (const group of groups) {
      if (targets.length >= count) break;
      const pick = sample(group, 1)[0];
      if (pick && !targets.includes(pick)) {
        targets.push(pick);
        group.forEach((g) => {
          if (g !== pick && !similarDistractors.includes(g)) similarDistractors.push(g);
        });
      }
    }
    if (targets.length < count) {
      const extra = sample(
        CONFIG.recallPool.filter((x) => !targets.includes(x)),
        count - targets.length
      );
      targets.push(...extra);
    }

    const distractors = sample(similarDistractors, distractorCount);
    const candidates = shuffle(targets.concat(distractors));

    runtime.similarRound = { targets, candidates, selected: [], phase: "show" };

    const strategyText = "小心哦，有些卡片长得很像，仔细看清楚再记～";
    this.setStrategy(strategyText);
    speak("similar_strategy");

    const cards = targets.map((emoji, idx) => ({ key: "t_" + idx + "_" + emoji, emoji, cls: "" }));
    this.setData({
      similarCards: cards,
      similarHint: "仔细看看这些卡片，注意区分相似的图案",
      btnConfirmShow: false,
      btnNextShow: false,
    });

    const showMs = Math.min(
      CONFIG.similar.maxShowMs,
      CONFIG.similar.baseShowMs + (targets.length - 1) * CONFIG.similar.perCardExtraMs
    );
    this.runTimer(showMs, this.hideSimilarCards);
  },

  hideSimilarCards() {
    const round = runtime.similarRound;
    if (!round) return;
    round.phase = "select";
    const cards = round.candidates.map((emoji, idx) => ({
      key: "c_" + idx + "_" + emoji,
      emoji,
      cls: "selectable",
    }));
    this.setData({
      similarCards: cards,
      similarHint: "刚才看到了哪些？小心相似的干扰项哦",
      btnConfirmShow: true,
      btnNextShow: false,
    });
  },

  /* =========================================================
   * 通用：候选卡片点选（回忆/故事/相似 共用）
   * ========================================================= */
  onToggleCandidate(e) {
    const emoji = e.currentTarget.dataset.emoji;
    const stage = this.data.stage;
    let round = null;
    let listKey = "";
    if (stage === "recall") { round = runtime.recallRound; listKey = "recallCards"; }
    else if (stage === "story") { round = runtime.storyRound; listKey = "storyCards"; }
    else if (stage === "similar") { round = runtime.similarRound; listKey = "similarCards"; }
    if (!round || round.phase !== "select") return;

    const idx = round.selected.indexOf(emoji);
    if (idx >= 0) {
      round.selected.splice(idx, 1);
    } else {
      round.selected.push(emoji);
    }

    const list = this.data[listKey].map((c) => {
      if (c.emoji === emoji) {
        const selected = round.selected.includes(emoji);
        return Object.assign({}, c, { cls: selected ? "selectable selected" : "selectable" });
      }
      return c;
    });
    this.setData({ [listKey]: list });
  },

  /* =========================================================
   * 通用：揭晓候选卡片对错
   * ========================================================= */
  revealCards(listKey, targets, selected) {
    const list = this.data[listKey].map((c) => {
      let cls = "disabled";
      if (targets.includes(c.emoji)) cls = "disabled correct";
      else if (selected.includes(c.emoji)) cls = "disabled wrong";
      return Object.assign({}, c, { cls });
    });
    this.setData({ [listKey]: list });
  },

  /* =========================================================
   * 确认按钮：按当前关卡分发
   * ========================================================= */
  onConfirm() {
    const s = runtime.session;
    if (!s) return;
    const stage = s.plan[s.planIndex];
    if (stage === "recall") this.submitRecall();
    else if (stage === "story") this.submitStoryRecall();
    else if (stage === "similar") this.submitSimilarRecall();
  },

  /* =========================================================
   * 回忆寻宝：提交
   * ========================================================= */
  submitRecall() {
    const round = runtime.recallRound;
    const s = runtime.session;
    if (!round || round.phase !== "select") return;
    round.phase = "result";

    const targets = round.targets;
    const selected = round.selected;
    const wrongSet = selected.filter((x) => !targets.includes(x));
    const missed = targets.filter((x) => !selected.includes(x));
    const isCorrect = wrongSet.length === 0 && missed.length === 0;

    this.revealCards("recallCards", targets, selected);

    s.recallTotal++;
    if (isCorrect) s.recallCorrect++;
    this.recordStageStat("recall", isCorrect);

    if (isCorrect) {
      this.addStars(CONFIG.stars.recallCorrect);
      if (round.useSequence) {
        this.addStars(CONFIG.stars.recallStrategy);
        s.usedSequence = true;
      }
    }

    if (!s.isReview) this.updateRecallDifficulty(isCorrect);
    if (s.isReview) this.updateReviewItem(s.recallRoundIndex, isCorrect);

    if (isCorrect) {
      const msg = round.useSequence
        ? "太棒了！你按顺序记住了它们，这是很棒的策略！"
        : "找对啦！你把卡片记在心里了，真厉害！";
      this.setStrategy(msg);
      speak(round.useSequence ? "recall_correct_seq" : "recall_correct");
    } else {
      let clue = "差一点点～再想想：它们是不是可以分成小组合？";
      let key = "recall_clue_wrong";
      if (wrongSet.length > 0) {
        clue = "有几个不是刚才的哦，试着回忆它们的样子～";
        key = "recall_clue_wrong";
      } else if (missed.length > 0) {
        clue = "还有宝藏没找到呢，想想刚才有没有漏掉的～";
        key = "recall_clue_miss";
      }
      this.setStrategy(clue);
      speak(key);
    }

    const total = s.isReview ? s.reviewItems.length : CONFIG.recall.roundsPerSession;
    this.setData({
      btnConfirmShow: false,
      btnNextShow: true,
      btnNextText: s.recallRoundIndex + 1 >= total ? "完成回忆关" : "下一轮",
    });
  },

  updateRecallDifficulty(isCorrect) {
    const r = runtime.data.recall;
    if (isCorrect) {
      r.upStreak++;
      r.downStreak = 0;
      if (r.upStreak >= CONFIG.recall.upStreak) {
        r.level = Math.min(CONFIG.recall.maxCount, r.level + 1);
        r.upStreak = 0;
      }
      if (!r.sequenceUnlocked) {
        r.freeStreak = (r.freeStreak || 0) + 1;
        if (r.freeStreak >= CONFIG.recall.sequenceUnlockStreak) {
          r.sequenceUnlocked = true;
        }
      }
    } else {
      r.downStreak++;
      r.upStreak = 0;
      r.freeStreak = 0;
      if (r.downStreak >= CONFIG.recall.downStreak) {
        r.level = Math.max(CONFIG.recall.minCount, r.level - 1);
        r.downStreak = 0;
      }
    }
    Store.save(runtime.data);
  },

  updateReviewItem(index, isCorrect) {
    const s = runtime.session;
    const item = s.reviewItems[index];
    if (!item) return;
    const real = runtime.data.reviews.find((r) => r.id === item.id);
    if (!real) return;
    if (isCorrect) {
      real.streak = (real.streak || 0) + 1;
      if (real.streak >= CONFIG.consolidateStreak) real.done = true;
    } else {
      real.streak = 0;
    }
    Store.save(runtime.data);
  },

  /* =========================================================
   * 故事关：提交回忆
   * ========================================================= */
  submitStoryRecall() {
    const round = runtime.storyRound;
    const s = runtime.session;
    if (!round || round.phase !== "select") return;
    round.phase = "result";

    const targets = round.targets;
    const selected = round.selected;
    const wrongSet = selected.filter((x) => !targets.includes(x));
    const missed = targets.filter((x) => !selected.includes(x));
    const isCorrect = wrongSet.length === 0 && missed.length === 0;

    this.revealCards("storyCards", targets, selected);

    s.recallTotal++;
    if (isCorrect) {
      s.recallCorrect++;
      this.addStars(CONFIG.stars.recallCorrect);
    }
    this.recordStageStat("story", isCorrect);

    if (isCorrect) {
      const msg = "找对啦！编故事的方法很管用吧～";
      this.setStrategy(msg);
      speak("story_correct");
    } else {
      const clue = wrongSet.length > 0
        ? "有几个不是刚才的哦，想想你的小故事里有没有它们～"
        : "还有宝藏没找到呢，回忆一下小故事里的角色～";
      this.setStrategy(clue);
      speak(wrongSet.length > 0 ? "story_clue_wrong" : "story_clue_miss");
    }

    this.setData({
      storyInputShow: true,
      storySubmitted: false,
      btnConfirmShow: false,
      btnNextShow: true,
      btnNextText: s.storyRoundIndex + 1 >= CONFIG.story.roundsPerSession ? "完成故事关" : "下一轮",
    });
  },

  /* =========================================================
   * 相似干扰：提交
   * ========================================================= */
  submitSimilarRecall() {
    const round = runtime.similarRound;
    const s = runtime.session;
    if (!round || round.phase !== "select") return;
    round.phase = "result";

    const targets = round.targets;
    const selected = round.selected;
    const wrongSet = selected.filter((x) => !targets.includes(x));
    const missed = targets.filter((x) => !selected.includes(x));
    const isCorrect = wrongSet.length === 0 && missed.length === 0;

    this.revealCards("similarCards", targets, selected);

    s.recallTotal++;
    if (isCorrect) {
      s.recallCorrect++;
      this.addStars(CONFIG.stars.recallCorrect);
    }
    this.recordStageStat("similar", isCorrect);

    if (isCorrect) {
      const msg = "太厉害了！相似的卡片也没骗到你！";
      this.setStrategy(msg);
      speak("similar_correct");
    } else {
      const clue = wrongSet.length > 0
        ? "有几个长得很像但不是刚才的哦，再仔细分辨一下～"
        : "还有宝藏没找到呢，想想那些相似的图案～";
      this.setStrategy(clue);
      speak(wrongSet.length > 0 ? "similar_clue_wrong" : "similar_clue_miss");
    }

    this.setData({
      btnConfirmShow: false,
      btnNextShow: true,
      btnNextText: s.similarRoundIndex + 1 >= CONFIG.similar.roundsPerSession ? "完成本关" : "下一轮",
    });
  },

  /* =========================================================
   * 下一轮按钮：按当前关卡分发
   * ========================================================= */
  onNext() {
    const s = runtime.session;
    if (!s) return;
    const stage = s.plan[s.planIndex];
    if (stage === "recall") {
      s.recallRoundIndex++;
      this.nextRecallRound();
    } else if (stage === "sort") {
      s.sortRoundIndex++;
      this.nextSortRound();
    } else if (stage === "story") {
      s.storyRoundIndex++;
      this.nextStoryRound();
    } else if (stage === "similar") {
      s.similarRoundIndex++;
      this.nextSimilarRound();
    }
  },

  /* =========================================================
   * 结算
   * ========================================================= */
  finishSession() {
    const s = runtime.session;
    this.clearTimer();

    const today = todayStr();
    const prev = runtime.data.daily[today] || {
      recallCorrect: 0, recallTotal: 0, sortCorrect: 0, sortTotal: 0, stars: 0,
    };
    runtime.data.daily[today] = {
      recallCorrect: prev.recallCorrect + s.recallCorrect,
      recallTotal: prev.recallTotal + s.recallTotal,
      sortCorrect: prev.sortCorrect + s.sortCorrect,
      sortTotal: prev.sortTotal + s.sortTotal,
      stars: prev.stars + s.starsEarned,
    };

    if (s.recallCorrect >= Math.ceil(s.recallTotal * 0.75) && s.recallTotal > 0) {
      runtime.data.badges.recallMaster = true;
    }
    if (s.sortStrategyStars > 0) {
      runtime.data.badges.sortMaster = true;
    }

    if (!s.isReview) {
      runtime.data.lastPlayDate = today;
      this.scheduleReviews(today);
      this.updateLevelProgress(s, today);
    }

    Store.save(runtime.data);

    this.renderResult(s);
    this.showScreen("result");
  },

  updateLevelProgress(s, today) {
    const prog = runtime.data.progress;
    const stageRecords = [];
    let allPassed = true;
    let anyStage = false;

    Object.keys(s.stageStats).forEach((type) => {
      const st = s.stageStats[type];
      if (!st || st.total === 0) return;
      anyStage = true;
      const rate = st.correct / st.total;
      const passed = rate >= CONFIG.passRate;
      if (!passed) allPassed = false;
      stageRecords.push({ type, correct: st.correct, total: st.total, passed });
    });

    prog.history.push({ date: today, level: currentLevelId(), stages: stageRecords });
    if (prog.history.length > 30) prog.history = prog.history.slice(-30);

    if (anyStage && allPassed) {
      prog.unlockStreak = (prog.unlockStreak || 0) + 1;
    } else {
      prog.unlockStreak = 0;
    }

    const nextLevel = currentLevelId() + 1;
    const nextCfg = CONFIG.levels.find((l) => l.id === nextLevel);
    if (nextCfg && prog.unlockStreak >= CONFIG.unlockStreak && !prog.unlocked.includes(nextLevel)) {
      prog.unlocked.push(nextLevel);
      prog.currentLevel = nextLevel;
      prog.unlockStreak = 0;
      s.justUnlockedLevel = nextLevel;
    }
  },

  scheduleReviews(fromDate) {
    const level = runtime.data.recall.level;
    CONFIG.reviewDays.forEach((offset) => {
      const due = new Date(fromDate + "T00:00:00");
      due.setDate(due.getDate() + offset);
      runtime.data.reviews.push({
        id: `rv_${fromDate}_${offset}_${Math.random().toString(36).slice(2, 7)}`,
        level,
        dueDate: todayStr(due),
        streak: 0,
        done: false,
      });
    });
    runtime.data.reviews = runtime.data.reviews.filter((r) => !r.done).slice(-20);
  },

  renderResult(s) {
    const av = CONFIG.avatars.find((a) => a.id === runtime.selectedAvatar) || CONFIG.avatars[0];

    const resultBadges = [
      { key: "recallMaster", emoji: "🧠", name: "回忆小达人", got: runtime.data.badges.recallMaster },
      { key: "sortMaster", emoji: "🧺", name: "分组小能手", got: runtime.data.badges.sortMaster },
    ];

    const encourage = this.pickEncourage(s);

    let resultReview;
    if (s.isReview) {
      const remaining = getDueReviews().length;
      resultReview = remaining > 0
        ? `还有 ${remaining} 个宝藏需要复习，明天再来吧～`
        : "复习都完成啦，这些宝藏你已经记得很牢了！";
    } else {
      resultReview = "明天和后天会提醒你复习今天的内容，记得回来哦～";
    }

    this.setData({
      resultAvatar: av.emoji,
      resultTitle: s.isReview ? "复习完成啦！" : "今天的寻宝完成啦！",
      resultStarCount: s.starsEarned,
      resultBadges,
      resultEncourage: encourage,
      resultReview,
    });

    this.renderResultLevel(s);
    speak("recall_correct");
  },

  pickEncourage(s) {
    const pool = [];
    if (s.recallTotal > 0) pool.push("你主动回忆的样子真棒，这就是让记忆变牢的好方法！");
    if (s.sortStrategyStars > 0) pool.push("你会把东西分组来记，这个办法很聪明！");
    if (s.usedSequence) pool.push("按顺序记忆是个好习惯，继续保持！");
    if (pool.length === 0) pool.push("今天也认真练习啦，休息一下，明天会记得更好～");
    return pool[Math.floor(Math.random() * pool.length)];
  },

  renderResultLevel(s) {
    if (s.isReview) {
      this.setData({ resultLevel: { show: false } });
      return;
    }
    const cur = currentLevelId();
    const curCfg = getLevelConfig(cur);
    const nextCfg = CONFIG.levels.find((l) => l.id === cur + 1);
    const streak = runtime.data.progress.unlockStreak || 0;

    const resultLevel = {
      show: true,
      cur,
      curName: curCfg.name,
      justUnlocked: !!s.justUnlockedLevel,
      justUnlockedName: s.justUnlockedLevel ? getLevelConfig(s.justUnlockedLevel).name : "",
      hasNext: !!nextCfg,
      nextName: nextCfg ? nextCfg.name : "",
      streak,
      unlockNeed: CONFIG.unlockStreak,
      pct: nextCfg ? Math.min(100, Math.round((streak / CONFIG.unlockStreak) * 100)) : 100,
    };
    this.setData({ resultLevel });
  },

  /* =========================================================
   * 结算：回到首页
   * ========================================================= */
  onBackHome() {
    runtime.session = null;
    runtime.recallRound = null;
    runtime.sortRound = null;
    runtime.storyRound = null;
    runtime.similarRound = null;
    this.clearTimer();
    this.renderHomeLevel();
    this.updateHomeStatus();
    this.showScreen("home");
  },

  /* =========================================================
   * 家长面板
   * ========================================================= */
  onOpenParent() {
    this.setData({
      parentShow: true,
      parentUnlocked: false,
      parentPwd: "",
      parentPwdErr: "",
    });
  },

  onCloseParent() {
    this.setData({ parentShow: false });
  },

  onModalTap() {
    // 点击遮罩关闭
    this.setData({ parentShow: false });
  },

  noop() {
    // 阻止冒泡（点击弹窗内容不关闭）
  },

  onParentPwdInput(e) {
    this.setData({ parentPwd: e.detail.value });
  },

  onUnlockParent() {
    const pwd = (this.data.parentPwd || "").trim();
    if (pwd === CONFIG.parentPassword) {
      this.setData({ parentUnlocked: true, parentPwdErr: "" });
      this.renderParentContent();
    } else {
      this.setData({ parentPwdErr: "密码不对哦，请再试一次" });
    }
  },

  renderParentContent() {
    const today = todayStr();
    const d = runtime.data.daily[today];

    let panelToday;
    if (!d) {
      panelToday = { has: false };
    } else {
      const recallRate = d.recallTotal > 0 ? Math.round((d.recallCorrect / d.recallTotal) * 100) : 0;
      const sortRate = d.sortTotal > 0 ? Math.round((d.sortCorrect / d.sortTotal) * 100) : 0;
      panelToday = {
        has: true,
        recallRate,
        recallCorrect: d.recallCorrect,
        recallTotal: d.recallTotal,
        sortRate,
        sortCorrect: d.sortCorrect,
        sortTotal: d.sortTotal,
        stars: d.stars,
      };
    }

    const r = runtime.data.recall;
    const pendingReviews = runtime.data.reviews.filter((x) => !x.done).length;
    const panelStrategy = {
      recallLevel: r.level,
      sequenceUnlocked: r.sequenceUnlocked,
      recallMaster: runtime.data.badges.recallMaster,
      sortMaster: runtime.data.badges.sortMaster,
      pendingReviews,
    };

    // 关卡开放设置：由 stageMeta + stageConfig 组合
    const cfg = runtime.data.stageConfig || {};
    const stageOptions = CONFIG.stageMeta.map((m) => ({
      id: m.id,
      name: m.name,
      emoji: m.emoji,
      enabled: cfg[m.id] !== false,
    }));

    this.setData({ panelToday, panelStrategy, stageOptions });
  },

  /* 家长面板：切换关卡开放状态 */
  onToggleStage(e) {
    const id = e.currentTarget.dataset.stage;
    const enabled = e.detail.value;
    if (!id) return;
    if (!runtime.data.stageConfig) {
      runtime.data.stageConfig = { recall: true, sort: true, story: true, similar: true };
    }
    runtime.data.stageConfig[id] = enabled;
    Store.save(runtime.data);
    // 刷新面板开关状态
    const stageOptions = this.data.stageOptions.map((o) =>
      o.id === id ? Object.assign({}, o, { enabled }) : o
    );
    this.setData({ stageOptions });
    // 首页状态可能变化（全部关闭时禁用开始）
    this.updateHomeStatus();
  },


  onResetData() {
    wx.showModal({
      title: "确认清空",
      content: "确定要清空本机的游戏记录吗？此操作不可恢复。",
      success: (res) => {
        if (res.confirm) {
          Store.clear();
          runtime.data = Store.load();
          runtime.selectedAvatar = null;
          this.setData({ parentShow: false, selectedAvatar: null });
          this.renderHomeLevel();
          this.updateHomeStatus();
        }
      },
    });
  },
});


