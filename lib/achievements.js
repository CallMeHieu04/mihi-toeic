const Study = require('../public/study');

// Each row represents one Vietnamese calendar day, independent of the history display limit.
function apply(days, entry, sign) {
  if (!entry?.breakdown || !Number.isFinite(Date.parse(entry.date))) return;
  const date = Study.vnDate(Date.parse(entry.date));
  const row = days[date] ||= { answered:0, correct:0, exams:0, parts:{} };
  let answered = 0, correct = 0, skipped = 0;
  for (const [part, counts] of Object.entries(entry.breakdown)) {
    const count = counts.correct + counts.wrong;
    answered += count;
    correct += counts.correct;
    skipped += counts.skipped;
    row.parts[part] = (row.parts[part] || 0) + sign * count;
  }
  row.answered += sign * (entry.answered ?? answered);
  row.correct += sign * (entry.correct ?? correct);
  if (['mini','full'].includes(entry.kind) && !entry.practice && !skipped && answered>0) row.exams += sign;
}

function fromHistory(history) {
  const days = {};
  for (const h of history || []) apply(days,h,1);
  return days;
}

function record(progress,history,previous,entry) {
  const days = progress.achievementDays ||= fromHistory(history);
  apply(days,previous,-1);
  apply(days,entry,1);
}

function report(progress,today) {
  const days = progress.achievementDays || fromHistory(progress.history);
  const totals = {answered:0,correct:0,exams:0};
  const parts = new Set();
  for (const row of Object.values(days)) {
    for (const field of Object.keys(totals)) totals[field] += row[field];
    for (const [part,n] of Object.entries(row.parts)) if (n>0) parts.add(part);
  }
  const recent = (progress.history || []).filter(h=>h.breakdown && !h.practice &&
    ['mini','full'].includes(h.kind) && typeof h.score==='number' &&
    Object.values(h.breakdown).every(p=>p.skipped===0)).slice(0,6).reverse()
    .map(h=>({date:Study.vnDate(Date.parse(h.date)),score:h.score,kind:h.kind}));
  return { totals, parts:parts.size, recent, day:days[today] || {answered:0,correct:0},
    seconds:progress.studyTime?.totalSeconds || 0, best:progress.streak?.bestStreak || 0 };
}

async function ranking(db,id,today) {
  const start = new Date(Date.parse(today)-((new Date(today).getUTCDay()+6)%7)*86400000).toISOString().slice(0,10);
  const {rows} = await db.query(`WITH weekly AS (
    SELECT id, sum((d.value->>'total')::numeric) AS seconds
    FROM mihi_users CROSS JOIN LATERAL jsonb_each(coalesce(progress->'studyTime'->'daily','{}'::jsonb)) d
    WHERE (profile->>'suspended') IS DISTINCT FROM 'true' AND d.key BETWEEN $2 AND $3 AND jsonb_typeof(d.value->'total')='number'
    GROUP BY id HAVING sum((d.value->>'total')::numeric)>0
  ), ranks AS (
    SELECT id,rank() OVER (ORDER BY seconds DESC)::int AS position, count(*) OVER ()::int AS participants FROM weekly
  ) SELECT position,participants FROM ranks WHERE id=$1`,[id,start,today]);
  return rows[0] || null;
}

module.exports = {record,report,ranking,fromHistory};
