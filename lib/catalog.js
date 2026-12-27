const fs = require('node:fs');
const path = require('node:path');

const contentDir = path.join(__dirname, '..', 'data');
const read = name => JSON.parse(fs.readFileSync(path.join(contentDir, name + '.json'), 'utf8'));
const tests = read('tests_summary');
const practice = read('practice_summary');
const exams = new Map();
const topics = new Map();
const vocabulary = new Set();

function index(items, kind, part = null, slug = null) {
  for (const t of items || []) {
    exams.set(t.id, { kind, part, slug, duration: t.duration, name: t.name });
  }
}

index(tests.full_tests, 'full');
index(tests.mini_tests, 'mini');
function brief(topic) {
  topics.set(topic.id, topic);
  const { description, descriptionVi, descriptionEn, ...summary } = topic;
  return { ...summary, hasTheory: !!(description || descriptionVi || descriptionEn) };
}

const summary = practice.map(({ subTopics, lessons, topics, ...p }) => {
  if (p.partNumber) {
    p.tests ||= subTopics;
    index(p.tests, 'part', p.partNumber, p.slug);
    p.lessons = (lessons || []).map(brief);
  } else if (p.slug === 'grammar') {
    p.topics = (topics || subTopics).map(t => {
      index(t.tests, 'grammar');
      for (const test of t.tests || []) exams.get(test.id).topic = t.name;
      return brief(t);
    });
  } else if (p.slug === 'vocabulary') {
    for (const t of [...p.byTopic, ...p.byPart]) vocabulary.add(t.id);
  }
  return p;
});

// The Python import tools run separately. Restart the server after replacing catalogs.
module.exports = { contentDir, exams, vocabulary, topics, summary,
  testsJSON: JSON.stringify(tests), summaryJSON: JSON.stringify(summary) };
