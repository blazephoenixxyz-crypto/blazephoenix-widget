// USD line under each amount: shown only when measured, never "$0".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fmtUsd } from '../src/widget.js';

test('usd: not measured shows nothing', () => {
  for (const v of [null, undefined, '', 'not measured', '0', '0.000']) assert.equal(fmtUsd(v), '');
});

test('usd: dollars with two decimals and thousands separators', () => {
  assert.equal(fmtUsd('16.638243'), '≈ $16.64');
  assert.equal(fmtUsd('1234.5'), '≈ $1,234.50');
  assert.equal(fmtUsd('0.01'), '≈ $0.01');
});

test('usd: dust reads as below one cent, not $0.00', () => {
  assert.equal(fmtUsd('0.004'), '≈ < $0.01');
  assert.equal(fmtUsd('0.0099'), '≈ < $0.01');
});
