/**
 * Issue #210: scenarios run through the `run` command.
 *
 * - A validate_* step whose check is false fails its step, and the run exits
 *   non-zero.
 * - `retries: 0` in a scenario runs a failing command once.
 * - Review round 1 ruling: `maxRetries` in the config file, every attempt of a
 *   retried command in its step result, `file_exists` and `directory_exists`,
 *   numeric expected values, and `continueOnFailure: false`.
 *
 * The run path is real: scenario loading, the orchestrator, the CLI agent and
 * the commands it starts. Only chalk (ESM-only, colours) and process.exit
 * (to record the exit code) are replaced. Each test works in its own
 * temporary directory, which also receives the session file and logs.
 */

jest.mock('chalk', () => {
  const identity = (s: string) => s;
  const proxy: Record<string, unknown> = {};
  ['green', 'red', 'yellow', 'blue', 'gray', 'cyan', 'bold'].forEach((c) => {
    proxy[c] = identity;
  });
  proxy.level = 0;
  return { default: Object.assign(identity, proxy), __esModule: true };
});

import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { Command } from 'commander';
import { registerRunCommand } from '../../cli/commands/run';
import { CommandResult, StepResult, TestStatus } from '../../models/TestModels';

// The minimal scenario from issue #210, unchanged.
const FAILED_VALIDATIONS_SCENARIO = `
name: A failed validation cannot pass
version: 1.0.0
config:
  timeout: 0
  retries: 0
  parallel: false
agents:
  - name: cli-agent
    type: system
    config:
      cwd: .
steps:
  - name: Print seven
    agent: cli-agent
    action: execute_command
    params:
      command: node -e 'console.log(7)'
  - name: Output must be eight
    agent: cli-agent
    action: validate_output
    expected: "8"
  - name: Exit code must be five
    agent: cli-agent
    action: validate_exit_code
    expected: "5"
`;

// A command that records each attempt in attempts.txt, then exits 7.
const FAILING_COMMAND_SCENARIO = `
name: A failing command runs once
version: 1.0.0
config:
  timeout: 0
  retries: 0
  parallel: false
agents:
  - name: cli-agent
    type: system
    config:
      cwd: .
steps:
  - name: Record an attempt and fail
    agent: cli-agent
    action: execute_command
    params:
      command: node -e "require('fs').appendFileSync('attempts.txt','x');process.exit(7)"
`;

let workDir: string;

function writeScenario(yaml: string): void {
  fs.mkdirSync(path.join(workDir, 'scenarios'));
  fs.writeFileSync(path.join(workDir, 'scenarios', 'scenario.yaml'), yaml);
}

/** A config file the run command finds in its working directory. */
function writeConfig(yaml: string): void {
  fs.writeFileSync(path.join(workDir, 'agentic-test.config.yaml'), yaml);
}

/** A one-agent scenario; `config` is extra scenario config, and `steps` its YAML steps. */
function scenarioWith(config: string, steps: string): string {
  return `
name: Ruling scenario
version: 1.0.0
config:
  timeout: 0
  parallel: false
${config}
agents:
  - name: cli-agent
    type: system
    config:
      cwd: .
steps:
${steps}
`;
}

// Appends "x" to attempts.txt on each run, then exits 7.
const RECORD_AND_FAIL_STEP = `
  - name: Record an attempt and fail
    agent: cli-agent
    action: execute_command
    params:
      command: node -e "require('fs').appendFileSync('attempts.txt','x');process.exit(7)"
`;

function attemptsRecorded(): string {
  return fs.readFileSync(path.join(workDir, 'attempts.txt'), 'utf8');
}

/** The scenario result from the session file the run wrote. */
function readScenarioResult(): { stepResults: StepResult[]; commandHistory: CommandResult[] } {
  const sessionsDir = path.join(workDir, 'outputs', 'sessions');
  const files = fs.readdirSync(sessionsDir);
  expect(files).toHaveLength(1);
  return JSON.parse(fs.readFileSync(path.join(sessionsDir, files[0]), 'utf8')).results[0];
}

/** Run `gadugi-test run -d scenarios` in workDir and return its exit code. */
async function runCli(): Promise<number> {
  let exitCode: number | undefined;
  const exitSpy = jest.spyOn(process, 'exit').mockImplementation(((code?: number) => {
    exitCode ??= code ?? 0;
  }) as never);
  const originalCwd = process.cwd();
  process.chdir(workDir);
  try {
    const program = new Command();
    program.exitOverride();
    registerRunCommand(program);
    await program.parseAsync(['node', 'gadugi-test', 'run', '-d', 'scenarios']);
  } finally {
    process.chdir(originalCwd);
    exitSpy.mockRestore();
  }
  return exitCode ?? 0;
}

/** Step results from the session file the run wrote. */
function readStepResults(): StepResult[] {
  const sessionsDir = path.join(workDir, 'outputs', 'sessions');
  const files = fs.readdirSync(sessionsDir);
  expect(files).toHaveLength(1);
  const session = JSON.parse(fs.readFileSync(path.join(sessionsDir, files[0]), 'utf8'));
  expect(session.results).toHaveLength(1);
  return session.results[0].stepResults;
}

describe('gadugi-test run: failed checks and retries (issue #210)', () => {
  beforeEach(() => {
    workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gadugi-run-'));
  });

  afterEach(() => {
    fs.rmSync(workDir, { recursive: true, force: true });
  });

  it('fails both false validations in the issue scenario and exits non-zero', async () => {
    writeScenario(FAILED_VALIDATIONS_SCENARIO);

    const exitCode = await runCli();

    expect(exitCode).not.toBe(0);
    expect(readStepResults().map((s) => s.status)).toEqual([
      TestStatus.PASSED,
      TestStatus.FAILED,
      TestStatus.FAILED,
    ]);
  });

  it('runs a failing command once when the scenario sets retries: 0', async () => {
    writeScenario(FAILING_COMMAND_SCENARIO);

    const exitCode = await runCli();

    expect(exitCode).not.toBe(0);
    expect(fs.readFileSync(path.join(workDir, 'attempts.txt'), 'utf8')).toBe('x');
  });

  // Ruling point 1: precedence is the scenario's retries, then cli.maxRetries,
  // then execution.maxRetries, then the default of 2.
  it.each([
    ['no config file: the default', null, '', 'xxx'],
    ['execution.maxRetries: 0', 'execution:\n  maxRetries: 0\n', '', 'x'],
    ['cli.maxRetries: 0', 'cli:\n  maxRetries: 0\n', '', 'x'],
    ['execution.maxRetries: 1', 'execution:\n  maxRetries: 1\n', '', 'xx'],
    ['cli.maxRetries: 1 over execution.maxRetries: 0', 'execution:\n  maxRetries: 0\ncli:\n  maxRetries: 1\n', '', 'xx'],
    ['cli.maxRetries: 0 over execution.maxRetries: 1', 'execution:\n  maxRetries: 1\ncli:\n  maxRetries: 0\n', '', 'x'],
    ['scenario retries: 0 over cli.maxRetries: 1', 'cli:\n  maxRetries: 1\n', '  retries: 0', 'x'],
  ])('runs a failing command as often as %s says', async (_name, config, scenarioConfig, expected) => {
    if (config !== null) writeConfig(config);
    writeScenario(scenarioWith(scenarioConfig, RECORD_AND_FAIL_STEP));

    const exitCode = await runCli();

    expect(exitCode).not.toBe(0);
    expect(attemptsRecorded()).toBe(expected);
  }, 15000);

  // Ruling point 2.
  it('keeps the failed first attempt of a step that passes on retry', async () => {
    writeScenario(scenarioWith('  retries: 1', `
  - name: Fail once, then pass
    agent: cli-agent
    action: execute_command
    params:
      command: node -e "const fs=require('fs');fs.appendFileSync('attempts.txt','x');if(fs.readFileSync('attempts.txt','utf8').length<2){console.log('out one');console.error('err one');process.exit(3)}console.log('out two')"
`));

    const exitCode = await runCli();

    expect(exitCode).toBe(0);
    const [step] = readScenarioResult().stepResults;
    expect(step.status).toBe(TestStatus.PASSED);
    expect(step.attempts).toEqual([
      { exitCode: 3, stdout: 'out one\n', stderr: 'err one\n' },
      { exitCode: 0, stdout: 'out two\n', stderr: '' },
    ]);
  });

  it('records the real last attempt of a command that fails every time', async () => {
    writeScenario(scenarioWith('  retries: 1', `
  - name: Fail every time
    agent: cli-agent
    action: execute_command
    params:
      command: node -e "console.log('tried');console.error('no luck');process.exit(7)"
  - name: Exit code must be seven
    agent: cli-agent
    action: validate_exit_code
    expected: "7"
`));

    const exitCode = await runCli();

    expect(exitCode).not.toBe(0);
    const { stepResults, commandHistory } = readScenarioResult();
    const attempt = { exitCode: 7, stdout: 'tried\n', stderr: 'no luck\n' };
    expect(stepResults[0].status).toBe(TestStatus.FAILED);
    expect(stepResults[0].attempts).toEqual([attempt, attempt]);
    expect(commandHistory).toHaveLength(1);
    expect(commandHistory[0]).toMatchObject(attempt);
    expect(stepResults[1].status).toBe(TestStatus.PASSED);
  });

  // Ruling point 3.
  it('passes file_exists and directory_exists for present paths and fails file_exists for an absent one', async () => {
    fs.writeFileSync(path.join(workDir, 'present.txt'), '');
    fs.mkdirSync(path.join(workDir, 'present-dir'));
    writeScenario(scenarioWith('', `
  - name: File present
    agent: cli-agent
    action: file_exists
    params:
      path: present.txt
  - name: Directory present
    agent: cli-agent
    action: directory_exists
    params:
      path: present-dir
  - name: File absent
    agent: cli-agent
    action: file_exists
    params:
      path: absent.txt
`));

    const exitCode = await runCli();

    expect(exitCode).not.toBe(0);
    const { stepResults } = readScenarioResult();
    expect(stepResults.map((s) => s.status)).toEqual([TestStatus.PASSED, TestStatus.PASSED, TestStatus.FAILED]);
    expect(stepResults[2].error).toContain('absent.txt');
  });

  it('fails directory_exists for an absent directory', async () => {
    writeScenario(scenarioWith('', `
  - name: Directory absent
    agent: cli-agent
    action: directory_exists
    params:
      path: absent-dir
`));

    const exitCode = await runCli();

    expect(exitCode).not.toBe(0);
    const { stepResults } = readScenarioResult();
    expect(stepResults.map((s) => s.status)).toEqual([TestStatus.FAILED]);
    expect(stepResults[0].error).toContain('absent-dir');
  });

  // Ruling point 4.
  const PRINT_EIGHT_STEP = `
  - name: Print eight
    agent: cli-agent
    action: execute_command
    params:
      command: node -e 'console.log(8)'
`;

  it('compares a numeric expected value on validate_output as text', async () => {
    writeScenario(scenarioWith('', `${PRINT_EIGHT_STEP}
  - name: Output must be eight
    agent: cli-agent
    action: validate_output
    expected: 8
`));

    const exitCode = await runCli();

    expect(exitCode).toBe(0);
    expect(readScenarioResult().stepResults.map((s) => s.status)).toEqual([TestStatus.PASSED, TestStatus.PASSED]);
  });

  it('fails validate_exit_code with a non-numeric expected value and names the value', async () => {
    writeScenario(scenarioWith('', `${PRINT_EIGHT_STEP}
  - name: Exit code must be abc
    agent: cli-agent
    action: validate_exit_code
    expected: abc
`));

    const exitCode = await runCli();

    expect(exitCode).not.toBe(0);
    const { stepResults } = readScenarioResult();
    expect(stepResults.map((s) => s.status)).toEqual([TestStatus.PASSED, TestStatus.FAILED]);
    expect(stepResults[1].error).toContain('"abc"');
  });

  // Ruling point 5: a touch after a failed check.
  const TOUCH_AFTER_FAILED_CHECK_STEPS = `
  - name: Print seven
    agent: cli-agent
    action: execute_command
    params:
      command: node -e 'console.log(7)'
  - name: Output must be eight
    agent: cli-agent
    action: validate_output
    expected: "8"
  - name: Touch a file
    agent: cli-agent
    action: execute_command
    params:
      command: touch touched.txt
  - name: Exit code must be five
    agent: cli-agent
    action: validate_exit_code
    expected: "5"
`;

  function statusesByStep(): Array<[number, TestStatus]> {
    return readScenarioResult().stepResults.map((s) => [s.stepIndex, s.status]);
  }

  it('with continueOnFailure: false, skips the touch after a failed check but still runs the later check', async () => {
    writeConfig('execution:\n  continueOnFailure: false\n');
    writeScenario(scenarioWith('', TOUCH_AFTER_FAILED_CHECK_STEPS));

    const exitCode = await runCli();

    expect(exitCode).not.toBe(0);
    expect(fs.existsSync(path.join(workDir, 'touched.txt'))).toBe(false);
    expect(statusesByStep()).toEqual([
      [0, TestStatus.PASSED],
      [1, TestStatus.FAILED],
      [3, TestStatus.FAILED],
    ]);
  });

  it('without continueOnFailure: false, runs the touch after a failed check', async () => {
    writeScenario(scenarioWith('', TOUCH_AFTER_FAILED_CHECK_STEPS));

    const exitCode = await runCli();

    expect(exitCode).not.toBe(0);
    expect(fs.existsSync(path.join(workDir, 'touched.txt'))).toBe(true);
    expect(statusesByStep()).toEqual([
      [0, TestStatus.PASSED],
      [1, TestStatus.FAILED],
      [2, TestStatus.PASSED],
      [3, TestStatus.FAILED],
    ]);
  });
});
