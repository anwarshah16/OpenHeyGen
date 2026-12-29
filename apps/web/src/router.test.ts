import { expect, test } from 'vitest';
import { parseRoute } from './router.ts';

test('decodes valid route ids and keeps malformed percent-encoding safe', () => {
  expect(parseRoute('#/studio/my%20video?tab=1').id).toBe('my video');
  expect(parseRoute('#/studio/%E0%A4%A').id).toBe('%E0%A4%A');
  expect(parseRoute('#/').page).toBe('landing');
});
