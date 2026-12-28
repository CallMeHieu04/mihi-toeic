const test = require('node:test');
const assert = require('node:assert/strict');
const { mailer } = require('../lib/recovery');

test('Resend sandbox only sends reset links to the configured owner', async t => {
  const env = process.env;
  t.after(() => { process.env = env; });
  process.env = {
    ...env, RESEND_API_KEY: 'local-test-only',
    MIHI_MAIL_FROM: 'MiHi TOEIC <onboarding@resend.dev>',
    MIHI_PUBLIC_URL: 'http://localhost:3000',
    MIHI_RESEND_TEST_EMAIL: 'Owner@example.invalid'
  };
  const calls = [];
  t.mock.method(global, 'fetch', async (url, { body }) => {
    calls.push(JSON.parse(body));
    return { ok: true };
  });
  const send = mailer();
  await send('other@example.invalid', '123456');
  assert.equal(calls.length, 0);
  await send('owner@example.invalid', '123456');
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].to, ['owner@example.invalid']);
  assert.ok(calls[0].text.includes('123456'));
  assert.ok(!calls[0].text.includes('#reset='));
  assert.ok(calls[0].html.includes('http://localhost:3000/logo.jpg'));
  assert.ok(calls[0].html.includes('123456'));
  await assert.rejects(send('owner@example.invalid','<script>'));
  delete process.env.MIHI_RESEND_TEST_EMAIL;
  assert.equal(mailer(), null);
});
