const path = require('node:path');
const { stateDir, readJson } = require('./storage');
const Study = require('../public/study');

// The owner's study clock and completed tests can cover the same minutes.
function getTodayStudyTimeSeconds(today = Study.vnDate()) {
  const days = readJson(path.join(stateDir, 'study_time.json'), {});
  const history = readJson(path.join(stateDir, 'history.json'), []);
  let examSeconds = 0;
  for (const item of history) {
    if (!item.date) continue;
    const timestamp = Date.parse(item.date);
    if (Number.isFinite(timestamp) && Study.vnDate(timestamp) === today) {
      examSeconds += Math.max(0, Number(item.timeSpentSeconds) || 0);
    }
  }
  return Math.max(examSeconds, Number(days[today]?.totalSeconds) || 0);
}

function dailyProgress(today = Study.vnDate()) {
  const streak = readJson(path.join(stateDir, 'streak.json'), {});
  // Keep the original start date for legacy owner data without a startDate.
  const startDate = streak.startDate || '2026-11-22';
  const seconds = getTodayStudyTimeSeconds(today);
  const requiredSeconds = Study.goal(startDate, today);
  const current = Study.streakForDay({ ...streak, startDate }, today, seconds);
  return {
    studied: seconds >= requiredSeconds,
    studiedMinutes: Math.floor(seconds / 60),
    requiredMinutes: requiredSeconds / 60,
    currentStreak: current.currentStreak
  };
}

module.exports = { dailyProgress, getTodayStudyTimeSeconds };
