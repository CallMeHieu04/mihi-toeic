// Pure rules shared by the browser and Node.
const Study = (() => {
  const DAY = 86400000;
  function vnDate(timestamp = Date.now()) {
    return new Date(timestamp + 7 * 3600000).toISOString().slice(0, 10);
  }

  function dayBefore(day) {
    return new Date(Date.parse(day) - DAY).toISOString().slice(0, 10);
  }

  function goal(startDate, day) {
    const age = Math.max(0, (Date.parse(day) - Date.parse(startDate || day)) / DAY);
    return (age < 14 ? 15 : age < 28 ? 30 : 60) * 60;
  }

  function streakForDay(data, today, seconds) {
    const startDate = data.startDate || today;
    const days = new Set((data.history || []).filter(d => /^\d{4}-\d{2}-\d{2}$/.test(d) && d <= today));
    if (seconds >= goal(startDate, today)) days.add(today);
    else days.delete(today);
    const history = [...days].sort();
    let previous = null;
    let run = 0;
    let bestStreak = Math.min(data.bestStreak || 0, history.length);
    for (const day of history) {
      run = previous === dayBefore(day) ? run + 1 : 1;
      bestStreak = Math.max(bestStreak, run);
      previous = day;
    }
    const currentStreak = previous === today || previous === dayBefore(today) ? run : 0;
    return { currentStreak, bestStreak, totalDays: history.length, startDate, lastActiveDate: previous, history };
  }

  function answerText(text) {
    return String(text || '').trim().toLowerCase().replace(/[’‘]/g, "'").replace(/[.!?]+$/, '').replace(/\s+/g, ' ');
  }

  function correct(q, value) {
    if (!value) return false;
    if (q.choices.length === 1) return answerText(value) === answerText(q.choices[0].text);
    return value === q.correctAnswer;
  }

  function learnerName(user) {
    for (const value of [user?.fullName, user?.username]) {
      const name = typeof value === 'string' && value.replace(/\s+/g, ' ').trim();
      if (name) return name;
    }
    return 'bạn';
  }

  return { learnerName, intervals:[1,3,7,14,30], vnDate, goal, dayBefore, streakForDay, correct };
})();
if (typeof module !== 'undefined') module.exports = Study;
