// The feeds include "(A) word", "A. word", audio-only "(A)" and unlabelled prose.
// A word or an article at the start of a sentence is part of the answer.
function parseOption(raw) {
  const text = String(raw ?? '').trim();
  const match = text.match(/^(?:\(\s*([A-E])\s*\)|([A-E])[).:]|([A-E])$)\s*/i);
  return match
    ? { label: (match[1] || match[2] || match[3]).toUpperCase(), text: text.slice(match[0].length) }
    : { label: '', text };
}

function normalizeQuestion(q) {
  if (!q.choices?.length) return;
  const options = q.choices.map(c => {
    const raw = typeof c === 'string' ? c : (c.raw ?? c.content ?? c.text ?? '');
    const { label, text } = parseOption(raw);
    return { label, text, raw, isCorrect: !!c.isCorrect };
  });
  // Keep a complete explicit label set, even if the feed returns it out of order.
  const labels = new Set(options.map(c => c.label));
  const explicit = options.every((_, i) => labels.has(String.fromCharCode(65 + i)));
  const oldAnswer = String(q.correctAnswer || '').trim();
  let key = options.findIndex(c => c.isCorrect);
  if (key < 0 && oldAnswer) {
    key = options.findIndex(c => String(c.raw).trim() === oldAnswer);
    const label = parseOption(oldAnswer).label;
    if (key < 0 && label) {
      key = explicit ? options.findIndex(c => c.label === label) : label.charCodeAt(0) - 65;
    }
  }
  if (key < 0 || key >= options.length) throw new Error('Missing answer for question ' + q.questionNumber);
  q.choices = options.map((c, i) => ({
    letter: explicit ? c.label : String.fromCharCode(65 + i),
    text: c.text,
    raw: c.raw,
    isCorrect: i === key
  }));
  q.correctAnswer = q.choices[key].letter;
}

module.exports = { normalizeQuestion };
