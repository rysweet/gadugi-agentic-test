/**
 * Issue #210: scenarios run through the `run` command.
 *
 * - A validate_* step whose check is false fails its step, and the run exits
 *   non-zero.
 * - `retries: 0` in a scenario runs a failing command once.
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
import { StepResult, TestStatus } from '../../models/TestModels';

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
});
