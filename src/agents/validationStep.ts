/**
 * Shared handling for validate_* step actions (issue #210).
 *
 * A validate_* action checks the system under test and gets true or false.
 * Each agent passes that result to `requireValidation`, which throws when the
 * check is false. The agent's executeStep turns the error into a FAILED step,
 * so the error gives the expected and actual values.
 *
 * A failed validation changes nothing, so BaseAgent.execute keeps running the
 * scenario's later steps after one (see `isValidationAction`).
 */

/** True for any validate_* action, such as validate_output or validate_exit_code. */
export function isValidationAction(action: string): boolean {
  // typeof: a step loaded from YAML may have no action at all.
  return typeof action === 'string' && action.toLowerCase().startsWith('validate_');
}

/**
 * Return true when the check passed; otherwise throw an error that gives the
 * expected and actual values.
 */
export function requireValidation(
  action: string,
  passed: boolean,
  expected: unknown,
  actual: unknown
): true {
  if (passed) {
    return true;
  }
  throw new Error(`${action} failed: expected ${formatValue(expected)}, actual ${formatValue(actual)}`);
}

function formatValue(value: unknown): string {
  try {
    return JSON.stringify(value) ?? String(value);
  } catch {
    return String(value);
  }
}
