/**
 * agentAdapters
 *
 * Config adaptation helpers that convert TestConfig sub-configs into
 * agent-specific config shapes. Extracted from TestOrchestrator to reduce
 * its LOC.
 */

import { UIConfig, PriorityConfig, TestConfig } from '../models/Config';
import { TUIConfig } from '../models/TUIModels';
import { TUIAgentConfig } from '../agents/TUIAgent';
import { ElectronUIAgentConfig } from '../agents/ElectronUIAgent';
import { PriorityAgentConfig } from '../agents/PriorityAgent';
import { CLIAgentConfig, DEFAULT_CLI_CONFIG } from '../agents/cli/types';

/**
 * The CLI agent's config, with its command retries from `cli.maxRetries`,
 * else `execution.maxRetries`, else the agent's default. A scenario's own
 * `retries` overrides all three. 0 means one attempt.
 */
export function adaptCLIConfig(config: TestConfig): CLIAgentConfig {
  const maxRetries = config.cli?.maxRetries ?? config.execution?.maxRetries;
  if (maxRetries === undefined) {
    return config.cli;
  }
  return { ...config.cli, retryConfig: { ...DEFAULT_CLI_CONFIG.retryConfig, maxRetries } };
}

export function adaptTUIConfig(config: TUIConfig): TUIAgentConfig {
  return {
    terminalType: config.terminal || 'xterm',
    terminalSize: {
      cols: config.defaultDimensions?.width || 80,
      rows: config.defaultDimensions?.height || 24
    },
    defaultTimeout: config.defaultTimeout || 30000,
    inputTiming: { keystrokeDelay: 10, responseDelay: 100, stabilizationTimeout: 1000 },
    outputCapture: { preserveColors: true, bufferSize: 10000, captureTiming: true }
  };
}

export function adaptPriorityConfig(_config: PriorityConfig): PriorityAgentConfig {
  return {
    historyRetentionDays: 30,
    flakyThreshold: 0.3,
    patternSensitivity: 0.7,
    minSamplesForTrends: 5
  };
}

export function adaptUIConfig(config: UIConfig): ElectronUIAgentConfig {
  return {
    executablePath: process.env.ELECTRON_APP_PATH || 'electron',
    launchTimeout: config.defaultTimeout || 30000,
    defaultTimeout: config.defaultTimeout || 30000,
    headless: config.headless || false,
    recordVideo: config.recordVideo || false,
    ...(config.videoDir !== undefined ? { videoDir: config.videoDir } : {}),
    ...(config.slowMo !== undefined ? { slowMo: config.slowMo } : {}),
    screenshotConfig: {
      mode: 'on',
      directory: config.screenshotDir || './screenshots',
      fullPage: true
    }
  };
}
