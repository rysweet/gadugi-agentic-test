/**
 * TUIStepDispatcher: a validate_* step whose check is false fails (issue #210).
 */

import { dispatchStep, StepDispatcherDeps } from '../tui/TUIStepDispatcher';
import { TestStatus } from '../../models/TestModels';

function makeDeps(overrides: Partial<StepDispatcherDeps> = {}): StepDispatcherDeps {
  return {
    spawnTUI: jest.fn().mockResolvedValue('session-1'),
    sendInput: jest.fn().mockResolvedValue(undefined),
    navigateMenu: jest.fn(),
    validateOutput: jest.fn().mockResolvedValue(true),
    validateFormatting: jest.fn().mockResolvedValue(true),
    captureOutput: jest.fn().mockReturnValue(null),
    waitForOutputPattern: jest.fn().mockResolvedValue(undefined),
    resizeTerminal: jest.fn(),
    killSession: jest.fn().mockResolvedValue(undefined),
    getMostRecentSessionId: jest.fn().mockReturnValue('session-1'),
    defaultTimeout: 1000,
    ...overrides,
  };
}

const logger = { stepExecution: jest.fn(), stepComplete: jest.fn() } as any;

describe('TUIStepDispatcher validate_* steps (issue #210)', () => {
  it('fails a validate_output step whose check is false', async () => {
    const deps = makeDeps({ validateOutput: jest.fn().mockResolvedValue(false) });

    const result = await dispatchStep(
      { action: 'validate_output', target: '', expected: 'Menu loaded' },
      0,
      deps,
      logger
    );

    expect(result.status).toBe(TestStatus.FAILED);
  });

  it('fails a validate_formatting step whose check is false', async () => {
    const deps = makeDeps({ validateFormatting: jest.fn().mockResolvedValue(false) });

    const result = await dispatchStep(
      { action: 'validate_formatting', target: '', value: '[{"text":"OK","fg":"green","styles":[]}]' },
      0,
      deps,
      logger
    );

    expect(result.status).toBe(TestStatus.FAILED);
  });

  it('passes a numeric expected value on validate_output as text', async () => {
    const validateOutput = jest.fn().mockResolvedValue(true);
    const deps = makeDeps({ validateOutput });

    // A YAML scenario with `expected: 8` gives a number, whatever the type says.
    await dispatchStep(
      { action: 'validate_output', target: '', expected: 8 as unknown as string },
      0,
      deps,
      logger
    );

    expect(validateOutput).toHaveBeenCalledWith('session-1', '8');
  });
});
