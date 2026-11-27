/* =========================================================
 * util.js - 通用工具函数（纯函数，无 DOM 依赖）
 * ========================================================= */

/** 洗牌（Fisher-Yates），返回新数组 */
function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** 从数组中随机取 n 个不重复元素 */
function sample(arr, n) {
  return shuffle(arr).slice(0, Math.min(n, arr.length));
}

/** 返回 YYYY-MM-DD 格式的本地日期字符串 */
function todayStr(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/** 计算两个日期字符串相差的天数（b - a） */
function daysBetween(aStr, bStr) {
  const a = new Date(aStr + "T00:00:00");
  const b = new Date(bStr + "T00:00:00");
  return Math.round((b - a) / (1000 * 60 * 60 * 24));
}

module.exports = {
  shuffle,
  sample,
  todayStr,
  daysBetween,
};
