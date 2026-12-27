const path = require('node:path');
const fs = require('node:fs');

// Keep existing installations working. Mount only the state directory on persistent storage.
const stateDir = path.resolve(process.env.MIHI_STATE_DIR || path.join(__dirname, '..', 'data'));
fs.mkdirSync(stateDir, { recursive: true });

function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (err) {
    // Never overwrite malformed progress with an empty default.
    if (err.code === 'ENOENT') return fallback;
    throw err;
  }
}

function writeJson(file, value) {
  const next = file + '.' + process.pid + '.tmp';
  fs.writeFileSync(next, JSON.stringify(value, null, 2), { encoding: 'utf8', mode: 0o600 });
  fs.renameSync(next, file);
}

module.exports = { stateDir, readJson, writeJson };
