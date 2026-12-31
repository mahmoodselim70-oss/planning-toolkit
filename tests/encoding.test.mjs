import {test} from 'node:test';
import assert from 'node:assert/strict';
import {decodeXER, parseXER} from '../src/core.mjs';

function xer(name) {
  return [
    '%T\tPROJECT',
    '%F\tproj_id\tproj_short_name',
    '%R\t100\tTest project',
    '%T\tTASK',
    '%F\ttask_id\ttask_code\ttask_name',
    `%R\t1\tA100\t${name}`,
    '',
  ].join('\r\n');
}

test('Windows-1252 XER activity names decode with the fallback', () => {
  const raw = xer('Café');
  const bytes = new Uint8Array(Buffer.from(raw, 'latin1'));
  const decoded = decodeXER(bytes);
  assert.ok(decoded.includes('Café'));
  const data = parseXER(decoded);
  assert.equal(data.activities[0].task_code, 'A100');
  assert.equal(data.activities[0].task_name, 'Café');
});

test('UTF-8 XER keeps Arabic activity names unchanged', () => {
  const raw = xer('نشاط');
  const bytes = new Uint8Array(Buffer.from(raw, 'utf8'));
  const decoded = decodeXER(bytes);
  assert.ok(decoded.includes('نشاط'));
  const data = parseXER(decoded);
  assert.equal(data.activities[0].task_code, 'A100');
  assert.equal(data.activities[0].task_name, 'نشاط');
});
