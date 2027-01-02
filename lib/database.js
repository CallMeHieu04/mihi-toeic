const path = require('node:path');
const { readJson } = require('./storage');

const schema = `
CREATE TABLE IF NOT EXISTS mihi_users (id text PRIMARY KEY, profile jsonb NOT NULL, progress jsonb NOT NULL DEFAULT '{}');
CREATE UNIQUE INDEX IF NOT EXISTS mihi_username ON mihi_users(lower(profile->>'username'));
CREATE UNIQUE INDEX IF NOT EXISTS mihi_email ON mihi_users(lower(profile->>'email')) WHERE profile->>'email' <> '';
CREATE TABLE IF NOT EXISTS mihi_push_config (id int PRIMARY KEY CHECK (id=1), keys jsonb NOT NULL);
CREATE TABLE IF NOT EXISTS mihi_telegram (
 user_id text PRIMARY KEY REFERENCES mihi_users(id) ON DELETE CASCADE,
 chat_id text UNIQUE, settings jsonb NOT NULL DEFAULT '{}', delivery jsonb NOT NULL DEFAULT '{}');
CREATE TABLE IF NOT EXISTS mihi_telegram_updates (
 id bigint PRIMARY KEY, expires bigint NOT NULL);
CREATE TABLE IF NOT EXISTS mihi_telegram_quiz (
 user_id text PRIMARY KEY REFERENCES mihi_users(id) ON DELETE CASCADE,
 token text NOT NULL, expires bigint NOT NULL, payload jsonb NOT NULL);
CREATE TABLE IF NOT EXISTS mihi_telegram_links (
 user_id text PRIMARY KEY REFERENCES mihi_users(id) ON DELETE CASCADE,
 digest text UNIQUE NOT NULL, expires bigint NOT NULL, pending_chat text,
 code_hash text, attempts int NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS mihi_devices (
 endpoint text PRIMARY KEY, user_id text NOT NULL REFERENCES mihi_users(id) ON DELETE CASCADE,
 subscription jsonb NOT NULL);
CREATE TABLE IF NOT EXISTS mihi_content (
  id text PRIMARY KEY, title text, part integer, duration integer, questions jsonb NOT NULL,
  published boolean NOT NULL DEFAULT true, version integer NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS mihi_question_edits (
  exam text, num integer, changes jsonb NOT NULL, version integer NOT NULL DEFAULT 1, PRIMARY KEY(exam,num)
);
CREATE TABLE IF NOT EXISTS mihi_reports (
  id text PRIMARY KEY, user_id text REFERENCES mihi_users ON DELETE CASCADE,
  exam text NOT NULL, num integer NOT NULL, category text NOT NULL, message text NOT NULL,
  status text NOT NULL DEFAULT 'open', created timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS mihi_open_report ON mihi_reports(user_id,exam,num) WHERE status='open';
CREATE TABLE IF NOT EXISTS mihi_ai_usage (
  user_id text REFERENCES mihi_users ON DELETE CASCADE, day text, requests integer NOT NULL,
  PRIMARY KEY(user_id,day)
);
CREATE TABLE IF NOT EXISTS mihi_sessions (
  token text PRIMARY KEY, user_id text NOT NULL REFERENCES mihi_users ON DELETE CASCADE, created_at text NOT NULL
);
CREATE TABLE IF NOT EXISTS mihi_resets (
  user_id text PRIMARY KEY REFERENCES mihi_users ON DELETE CASCADE,
  digest text UNIQUE NOT NULL, issued timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS mihi_reset_codes (
  user_id text PRIMARY KEY REFERENCES mihi_users ON DELETE CASCADE,
  challenge text UNIQUE NOT NULL, digest text NOT NULL,
  attempts integer NOT NULL DEFAULT 0, issued timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS mihi_backup_codes (
  user_id text PRIMARY KEY REFERENCES mihi_users ON DELETE CASCADE,
  digest text UNIQUE NOT NULL
);
CREATE TABLE IF NOT EXISTS mihi_daily_actions (
  user_id text REFERENCES mihi_users ON DELETE CASCADE, day text, kind text, item text,
  PRIMARY KEY(user_id,day,kind,item)
);
CREATE TABLE IF NOT EXISTS mihi_social (
  user_id text PRIMARY KEY REFERENCES mihi_users ON DELETE CASCADE, code text UNIQUE NOT NULL,
  alias text NOT NULL DEFAULT '', channel text NOT NULL DEFAULT 'off',
  subscribed text, last_sent text, retry_at timestamptz
);
CREATE TABLE IF NOT EXISTS mihi_friends (
  sender text REFERENCES mihi_users ON DELETE CASCADE, recipient text REFERENCES mihi_users ON DELETE CASCADE,
  accepted boolean NOT NULL DEFAULT false, PRIMARY KEY(sender,recipient), CHECK(sender<>recipient)
);
CREATE UNIQUE INDEX IF NOT EXISTS mihi_pair ON mihi_friends(least(sender,recipient),greatest(sender,recipient));
CREATE TABLE IF NOT EXISTS mihi_sets (
  user_id text REFERENCES mihi_users ON DELETE CASCADE, id text, recipe jsonb NOT NULL, PRIMARY KEY(user_id,id)
);
CREATE TABLE IF NOT EXISTS mihi_book (
  user_id text REFERENCES mihi_users ON DELETE CASCADE, kind text, label text, content text NOT NULL,
  updated timestamptz DEFAULT now(), PRIMARY KEY(user_id,kind,label)
);
CREATE TABLE IF NOT EXISTS mihi_drafts (
  user_id text REFERENCES mihi_users ON DELETE CASCADE, attempt text,
  revision bigint NOT NULL, state jsonb, updated timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(user_id,attempt)
);
CREATE TABLE IF NOT EXISTS mihi_imports (source text PRIMARY KEY, imported_at timestamptz DEFAULT now());
CREATE TABLE IF NOT EXISTS mihi_errors (
  user_id text REFERENCES mihi_users ON DELETE CASCADE, test_id text, num integer, attempt text,
  answer text NOT NULL, part int, prompt text, happened timestamptz NOT NULL,
  PRIMARY KEY(user_id,test_id,num,attempt)
);
CREATE INDEX IF NOT EXISTS mihi_attempt_lookup ON mihi_errors(user_id,attempt);
CREATE INDEX IF NOT EXISTS mihi_attempt ON mihi_errors(user_id, test_id, attempt);
CREATE TABLE IF NOT EXISTS mihi_reviews (
  user_id text REFERENCES mihi_users ON DELETE CASCADE, test_id text, num integer,
  stage int NOT NULL, due text NOT NULL, mastered boolean NOT NULL, reviewed timestamptz NOT NULL,
  PRIMARY KEY(user_id,test_id,num)
);`;

async function openDatabase(dir, url, memory = false) {
  const db = url ? new (require('pg').Pool)({connectionString: url,max:5,idleTimeoutMillis:10000}) :
    new (require('@electric-sql/pglite').PGlite)(memory ? 'memory://' : path.join(dir, 'postgres'));
  // Serverless Postgres may retire idle connections. The pool drops these clients.
  if(url) db.on('error',err=>console.warn('PostgreSQL idle connection closed',err.code||err.name));
  const close = () => url ? db.end() : db.close();
  async function transaction(work) {
    if (!url) return db.transaction(work);
    const client = await db.connect();
    try {
      await client.query('BEGIN');
      const result = await work(client);
      await client.query('COMMIT');
      return result;
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally { client.release(); }
  }
  async function addUser(profile, progress = {}, tx = db) {
    await tx.query('INSERT INTO mihi_users(id,profile,progress) VALUES($1,$2,$3)',
      [profile.id, JSON.stringify(profile), JSON.stringify(progress)]);
  }
  async function addSession(token, userId, created = new Date().toISOString(), tx = db) {
    await tx.query('INSERT INTO mihi_sessions VALUES($1,$2,$3)', [token,userId,created]);
  }
  try {
    if (url) await db.query(schema);
    else await db.exec(schema);
    if (!url || process.env.MIHI_IMPORT_JSON === '1') await transaction(async tx => {
      const mark = await tx.query("INSERT INTO mihi_imports(source) VALUES('json-v1') ON CONFLICT DO NOTHING RETURNING source");
      if (!mark.rows.length) return;
      const users = readJson(path.join(dir, 'users.json'), []);
      if (users.length && (await tx.query('SELECT id FROM mihi_users LIMIT 1')).rows.length)
        throw new Error('Database is not empty');
      const ids = new Set();
      for (const u of users) {
        if (!/^[a-z0-9_-]+$/i.test(u.id)) throw new Error('Invalid account ID');
        await addUser(u, readJson(path.join(dir, 'user_progress_' + u.id + '.json'), {}), tx);
        ids.add(u.id);
      }
      for (const [token, session] of Object.entries(readJson(path.join(dir, 'sessions.json'), {}))) {
        if (ids.has(session.userId)) await addSession(token, session.userId, session.createdAt, tx);
      }
    });
  } catch (error) { await close(); throw error; }
  const one = async (sql, params) => (await db.query(sql, params)).rows[0];
  return {
    close, transaction, addUser, addSession, query: db.query.bind(db),
    logout: token => db.query('DELETE FROM mihi_sessions WHERE token=$1', [token]),
    session: token => token && one(`SELECT id AS "userId", profile->>'username' AS username,
        profile->>'createdAt' AS "accountCreatedAt" FROM mihi_sessions JOIN mihi_users ON id=user_id
        WHERE token=$1 AND created_at > $2 AND coalesce(profile->>'suspended','false')<>'true'`,
        [token, new Date(Date.now() - 30 * 86400000).toISOString()]),
    user: async id => (await one('SELECT profile FROM mihi_users WHERE id=$1',[id]))?.profile,
    find: async (username, email, googleId = null) => (await one(`SELECT profile FROM mihi_users
      WHERE lower(profile->>'username')=lower($1) OR (profile->>'email' <> '' AND lower(profile->>'email')=lower($2))
      OR profile->>'googleId'=$3 LIMIT 1`,[username,email,googleId]))?.profile,
    update: (id, patch) => db.query('UPDATE mihi_users SET profile=profile || $2::jsonb WHERE id=$1',[id,JSON.stringify(patch)]),
    progress: async id => (await one('SELECT progress FROM mihi_users WHERE id=$1',[id])).progress,
    change: (id, work) => transaction(async tx => {
      const { rows } = await tx.query('SELECT progress FROM mihi_users WHERE id=$1 FOR UPDATE',[id]);
      const p = rows[0].progress;
      const result = await work(p, tx);
      await tx.query('UPDATE mihi_users SET progress=$2 WHERE id=$1',[id, JSON.stringify(p)]);
      return result;
    })
  };
}

module.exports = { openDatabase, schema };
