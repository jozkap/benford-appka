'use strict';
// SPEC, časť 9: návrhy nesmú vkladať HTML z textu ani spúšťať kód z reťazca.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { ROOT } = require('../helpers/bf');

const FORBIDDEN = [
  /\binnerHTML\b/, /\bouterHTML\b/, /\binsertAdjacentHTML\b/,
  /\bdocument\s*\.\s*write(?:ln)?\b/, /\beval\b/, /\bnew\s+Function\b/,
];
const INLINE_HANDLER = /<[^>]*\son\w+\s*=/i;

function violations(text, file) {
  const rules = file.endsWith('.html') ? [...FORBIDDEN, INLINE_HANDLER] : FORBIDDEN;
  return rules.filter((re) => re.test(text)).map((re) => `${file}: ${re}`);
}

test('kontrola zakázané zápisy naozaj nájde', () => {
  for (const code of ['a.innerHTML = b', 'a["outerHTML"]', 'a.insertAdjacentHTML("x", b)', 'document.write(a)',
    'document .writeln(a)', 'eval(a)', 'window.eval(a)', 'new Function(a)']) {
    assert.equal(violations(code, 'x.js').length, 1, code);
  }
  assert.equal(violations('<button type="button" onclick="x()">', 'x.html').length, 1);
  assert.deepEqual(violations('el.textContent = medieval; evaluate();', 'x.js'), []);
});

test('zdroje návrhov neobsahujú zakázané zápisy', () => {
  const dir = path.join(ROOT, 'src/navrhy');
  const files = fs.readdirSync(dir, { recursive: true }).filter((f) => /\.(?:js|html)$/.test(f));
  assert.ok(files.length >= 15, `nájdených len ${files.length} súborov`);
  assert.deepEqual(files.flatMap((f) => violations(fs.readFileSync(path.join(dir, f), 'utf8'), f)), []);
  const own = path.join(ROOT, 'tests/kontrolna');
  assert.deepEqual(fs.readdirSync(own).filter((f) => /\.(?:js|html)$/.test(f))
    .flatMap((f) => violations(fs.readFileSync(path.join(own, f), 'utf8'), f)), []);
});
