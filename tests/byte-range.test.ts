import assert from 'node:assert/strict';
import test from 'node:test';
import { parseByteRange } from '../src/lib/byte-range';

test('parses bounded and open-ended single byte ranges', () => {
  assert.deepEqual(parseByteRange('bytes=10-19', 100), {
    kind: 'range',
    start: 10,
    end: 19,
    header: 'bytes=10-19',
  });
  assert.deepEqual(parseByteRange('bytes=90-', 100), {
    kind: 'range',
    start: 90,
    end: 99,
    header: 'bytes=90-99',
  });
});

test('parses suffix ranges and clamps them to the object size', () => {
  assert.deepEqual(parseByteRange('bytes=-10', 100), {
    kind: 'range',
    start: 90,
    end: 99,
    header: 'bytes=90-99',
  });
  assert.deepEqual(parseByteRange('bytes=-200', 100), {
    kind: 'range',
    start: 0,
    end: 99,
    header: 'bytes=0-99',
  });
});

test('distinguishes no range from invalid or unsatisfiable ranges', () => {
  assert.deepEqual(parseByteRange(null, 100), { kind: 'none' });
  assert.deepEqual(parseByteRange('bytes=100-110', 100), {
    kind: 'invalid',
  });
  assert.deepEqual(parseByteRange('bytes=0-1,4-5', 100), {
    kind: 'invalid',
  });
});
