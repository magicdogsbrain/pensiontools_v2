/**
 * The adapter (V7 build brief 4.10) — the ONLY test file that knows real paths for question C.
 * Every other test under tests/v7/ imports the answer and the input list from here.
 */
import { SCHEMA_C } from '../../../src/answers/c/schema.js';

import { answerC as answerOnEnv } from '../../../src/answers/c/answer.js';
import * as planPath from '../../../src/answers/keep/planPath.js';

/**
 * C as every caller asks it (src/answers/index.js answerFor): one person from now runs on the kept plan, handed in as
 * env.planPath — here the module itself, as the worker hands it after its lazy import.
 */
export const withPlanPath = (env) => (env && env.planPath ? env : { ...(env || {}), planPath });
export const answerC = (inputs, env) => answerOnEnv(inputs, withPlanPath(env));
// whether C takes "now" as the day a pension opens (someone still paying in, nothing open): M5's swap reads it
export { movedToAccess } from '../../../src/answers/c/onLives.js';
export { SCHEMA_C };
export const TEST_ENV = { today: '2026-09-30', futures: 40, seed: 0, trace: false };
export const get = (answer, key) => key.split('.').reduce((o, k) => (o == null ? undefined : o[k]), answer);
