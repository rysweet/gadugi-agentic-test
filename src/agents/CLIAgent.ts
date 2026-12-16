/**
 * CLIAgent - Thin facade over focused CLI sub-modules
 *
 * Delegates command execution to CLICommandRunner and output parsing to
 * CLIOutputParser. Preserves the full public API of the original implementation.
 *
 * Extends BaseAgent (issue #117) to eliminate the duplicated execute() loop.
 * Uses shared validateDirectory() (issue #118) instead of a private copy.
 */

import * as path from 'path';
import * as fs from 'fs/promises';
import { AgentType } from './index';
import {
  OrchestratorScenario,
  OrchestratorScenarioAgent,
  TestStep,
  TestStatus,
  StepResult,
  CommandResult,
  CommandAttempt
} from '../models/TestModels';
import { createLogger } from '../utils/logger';
import { delay } from '../utils/async';
import { hasWorkingDirectoryConfig, resolveWorkingDirectoryConfig } from '../utils/agentUtils';
import { validateDirectory } from '../utils/fileUtils';
import { CLIAgentConfig, CLIProcessInfo, ExecutionContext, StreamData, DEFAULT_CLI_CONFIG } from './cli/types';
import { CLICommandRunner } from './cli/CLICommandRunner';
import { CLIOutputParser } from './cli/CLIOutputParser';
import { BaseAgent, ExecutionContext as AgentExecutionContext } from './BaseAgent';
import { requireValidation, numberAsText, exitCodeFrom } from './validationStep';

export type { CLIAgentConfig, CLIProcessInfo, ExecutionContext, StreamData };

const COMMAND_ACTIONS = new Set(['execute', 'run', 'command', 'execute_command']);
const COMMAND_CAPABLE_AGENT_TYPES = new Set(['cli', 'system']);

export class CLIAgent extends BaseAgent {
  public readonly name = 'CLIAgent';
  public readonly type = AgentType.CLI;

  private config: Required<CLIAgentConfig>;
  private runner: CLICommandRunner;
  private parser: CLIOutputParser;

  constructor(config: CLIAgentConfig = {}) {
    super();
    this.config = { ...DEFAULT_CLI_CONFIG, ...config };
    const logger = createLogger({ level: this.config.logConfig.logLevel, logDir: './logs/cli-agent' });
    this.runner = new CLICommandRunner(this.config, logger);
    this.parser = new CLIOutputParser(this.config.defaultTimeout);
    this.on('error', (_e) => { /* surfaced via execute return values */ });
  }

  async initialize(): Promise<void> {
    try {
      await validateDirectory(this.config.workingDirectory);
      this.runner.setupInteractiveResponses();
      this.isInitialized = true;
      this.emit('initialized');
    } catch (error: unknown) {
      throw new Error(`Failed to initialize CLIAgent: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  // -- BaseAgent template-method hooks --

  protected applyEnvironment(scenario: OrchestratorScenario): void {
    if (scenario.environment) {
      this.runner.setEnvironmentVariables(scenario.environment);
    }
  }

  protected buildResult(ctx: AgentExecutionContext): unknown {
    return {
      ...ctx,
      logs: this.parser.getScenarioLogs(this.runner.getOutputBuffer()),
      commandHistory: this.runner.getCommandHistory(),
      outputBuffer: this.runner.getOutputBuffer(),
    };
  }

  protected async onAfterExecute(): Promise<void> {
    await this.runner.killAllProcesses();
  }

  // -- Public CLI-specific API --

  async executeCommand(command: string, args: string[] = [], options: Partial<ExecutionContext> = {}): Promise<CommandResult> {
    return this.runner.executeCommand(command, args, options);
  }

  async executeStep(step: TestStep, stepIndex: number, scenario?: OrchestratorScenario): Promise<StepResult> {
    const startTime = Date.now();
    // Filled by command actions; kept in the step result when a command was retried.
    const attempts: CommandAttempt[] = [];
    const retried = (): Pick<StepResult, 'attempts'> => (attempts.length > 1 ? { attempts } : {});
    try {
      let result: unknown;
      const action = step.action.toLowerCase();
      if (COMMAND_ACTIONS.has(action)) {
        result = await this.handleExecuteAction(step, scenario, attempts);
      } else if (action === 'execute_with_input') {
        const parts = step.target.split(' ');
        result = await this.runner.executeCommand(parts[0], parts.slice(1), this.withScenarioOptions({ input: step.value || '', ...(step.timeout !== undefined ? { timeout: step.timeout } : {}) }, scenario), attempts);
      } else if (action === 'wait_for_output') {
        result = await this.parser.waitForOutput(step.target, () => this.getAllOutput(), step.timeout || this.config.defaultTimeout);
      } else if (action === 'validate_output') {
        const expected = numberAsText(step.expected) || step.value;
        const output = this.parser.getLatestOutput(this.runner.getCommandHistory(), this.runner.getOutputBuffer());
        result = requireValidation(step.action, await this.parser.validateOutput(output, expected), expected, output);
      } else if (action === 'validate_exit_code') {
        const history = this.runner.getCommandHistory();
        const expected = exitCodeFrom(step.action, step.expected || step.value || '0');
        result = requireValidation(step.action, this.parser.validateExitCode(history, expected), expected,
          history[history.length - 1]?.exitCode);
      } else if (action === 'capture_output') {
        result = this.parser.captureOutput(this.runner.getOutputBuffer());
      } else if (action === 'kill' || action === 'kill_process') {
        await this.kill(step.target);
      } else if (action === 'wait') {
        await delay(parseInt(step.value || '1000'));
      } else if (action === 'set_environment') {
        this.runner.setEnvironmentVariable(step.target, step.value || '');
      } else if (action === 'change_directory') {
        this.config.workingDirectory = path.resolve(step.target);
      } else if (action === 'file_exists') {
        result = requireValidation(step.action, await this.fileExists(step.target), step.target, 'no such file');
      } else if (action === 'directory_exists') {
        result = requireValidation(step.action, await this.directoryExists(step.target), step.target, 'no such directory');
      } else {
        throw new Error(`Unsupported CLI action: ${step.action}`);
      }
      return { stepIndex, status: TestStatus.PASSED, duration: Date.now() - startTime,
        actualResult: typeof result === 'string' ? result : JSON.stringify(result), ...retried() };
    } catch (error: unknown) {
      return { stepIndex, status: TestStatus.FAILED, duration: Date.now() - startTime,
        error: error instanceof Error ? error.message : String(error), ...retried() };
    }
  }

  async validateOutput(output: string, expected: unknown): Promise<boolean> {
    return this.parser.validateOutput(output, expected);
  }

  async waitForOutput(pattern: string, timeout: number = this.config.defaultTimeout): Promise<string> {
    return this.parser.waitForOutput(pattern, () => this.getAllOutput(), timeout);
  }

  captureOutput(): { stdout: string; stderr: string; combined: string } {
    return this.parser.captureOutput(this.runner.getOutputBuffer());
  }

  async kill(processId?: string): Promise<void> {
    if (processId) await this.runner.killProcess(processId);
    else await this.runner.killAllProcesses();
  }

  async cleanup(): Promise<void> {
    try { await this.runner.killAllProcesses(); this.runner.reset(); this.emit('cleanup'); }
    catch (_e) { /* best-effort */ }
  }

  private getAllOutput(): string {
    return [...this.runner.getOutputBuffer()]
      .sort((a, b) => a.timestamp.getTime() - b.timestamp.getTime())
      .map(e => e.data).join('');
  }

  private async handleExecuteAction(step: TestStep, scenario: OrchestratorScenario | undefined,
    attempts: CommandAttempt[]): Promise<CommandResult> {
    const parts = step.target.split(' ');
    const options: Partial<ExecutionContext> = {};
    if (step.timeout) options.timeout = step.timeout;
    if (step.value) { try { options.env = JSON.parse(step.value); } catch { options.input = step.value; } }
    return this.runner.executeCommand(parts[0], parts.slice(1), this.withScenarioOptions(options, scenario), attempts);
  }

  /** Add the scenario's working directory and retries to a command's options. */
  private withScenarioOptions(
    options: Partial<ExecutionContext>,
    scenario?: OrchestratorScenario
  ): Partial<ExecutionContext> {
    if (scenario === undefined) {
      return options;
    }

    const scenarioOptions: Partial<ExecutionContext> = { ...options };
    if (scenario.retries !== undefined) {
      scenarioOptions.retries = scenario.retries;
    }
    if (options.cwd === undefined) {
      const scenarioWorkingDirectory = this.resolveScenarioWorkingDirectory(scenario);
      if (scenarioWorkingDirectory !== undefined) {
        scenarioOptions.cwd = scenarioWorkingDirectory;
      }
    }
    return scenarioOptions;
  }

  private resolveScenarioWorkingDirectory(scenario: OrchestratorScenario): string | undefined {
    if (!scenario.agents || scenario.agents.length === 0) {
      return undefined;
    }

    let fallbackAgent: OrchestratorScenarioAgent | undefined;
    for (const agent of scenario.agents) {
      if (!this.isCommandCapableScenarioAgent(agent)) {
        if (fallbackAgent === undefined && hasWorkingDirectoryConfig(agent.config)) {
          fallbackAgent = agent;
        }
        continue;
      }

      if (hasWorkingDirectoryConfig(agent.config)) {
        const workingDirectory = resolveWorkingDirectoryConfig(agent.config, this.getAgentLabel(agent));
        if (workingDirectory !== undefined) {
          return workingDirectory;
        }
      }
    }

    return fallbackAgent !== undefined
      ? resolveWorkingDirectoryConfig(fallbackAgent.config, this.getAgentLabel(fallbackAgent))
      : undefined;
  }

  private isCommandCapableScenarioAgent(agent: OrchestratorScenarioAgent): boolean {
    return COMMAND_CAPABLE_AGENT_TYPES.has(agent.type.toLowerCase());
  }

  private getAgentLabel(agent: OrchestratorScenarioAgent): string {
    return agent.id || agent.name || agent.type;
  }

  private async fileExists(filePath: string): Promise<boolean> {
    try { await fs.access(path.resolve(this.config.workingDirectory, filePath)); return true; }
    catch { return false; }
  }

  private async directoryExists(dirPath: string): Promise<boolean> {
    try { const s = await fs.stat(path.resolve(this.config.workingDirectory, dirPath)); return s.isDirectory(); }
    catch { return false; }
  }
}

export function createCLIAgent(config?: CLIAgentConfig): CLIAgent {
  return new CLIAgent(config);
}
