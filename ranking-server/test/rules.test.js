import test from 'node:test';
import assert from 'node:assert/strict';
import { better, checkName, checkResult, isPlayer, today } from '../src/rules.js';

const serving = { good: 221, raw: 5, burnt: 4, lost: 0, total: 230, tosses: 28 };
test('scores a serving in hundredths of a percent', () => {
  assert.deepEqual(checkResult(serving), { score: 9608, tosses: 28 });
  assert.equal(checkResult({ ...serving, good: 230, raw: 0, burnt: 0 }).score, 10000);
});
test('refuses results that cannot happen', () => {
  for (const bad of [null, {}, { ...serving, good: 230 }, { ...serving, tosses: 500 }, { ...serving, tosses: -1 }, { ...serving, good: '221' }, { ...serving, total: 10, good: 10, raw: 0, burnt: 0 }]) assert.equal(checkResult(bad), null);
});
test('checks names', () => {
  assert.equal(checkName('  鍋\u200b 太郎 ').name, '鍋 太郎');
  assert.equal(checkName('Ｔｏｒａ').name, 'Tora');
  for (const bad of ['', '   ', '12345678901', 'シ・ネ', 'F U C K', null]) assert.ok(checkName(bad).error, String(bad));
});
test('the day changes at midnight in Japan', () => {
  assert.equal(today(Date.UTC(2026, 11, 23, 14, 59)), '2026-12-23');
  assert.equal(today(Date.UTC(2026, 11, 23, 15, 0)), '2026-12-24');
});
test('ties go to the player with more tosses', () => {
  assert.ok(better({ score: 9608, tosses: 29 }, { score: 9608, tosses: 28 }));
  assert.ok(!better({ score: 9608, tosses: 28 }, { score: 9608, tosses: 28 }));
  assert.ok(isPlayer('123e4567-e89b-42d3-a456-426614174000') && !isPlayer('x'));
});
