import { test } from 'node:test';
import assert from 'node:assert/strict';
import { simulatedValues } from './simulator-readings.mjs';

test('alert profile repeats healthy, sustained breach, and recovery', () => {
  assert.deepEqual(simulatedValues('alerts', 0), { battery: 80, temperature: 25, status: 'ok' });
  for (const step of [3, 4, 5, 6, 7, 8]) {
    assert.deepEqual(simulatedValues('alerts', step), { battery: 10, temperature: 45, status: 'warning' });
  }
  assert.deepEqual(simulatedValues('alerts', 9), simulatedValues('alerts', 0));
  assert.deepEqual(simulatedValues('alerts', 12), simulatedValues('alerts', 0));
  assert.throws(() => simulatedValues('invalid', 0));
});
