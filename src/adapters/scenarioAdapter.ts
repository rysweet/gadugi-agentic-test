/**
 * Adapter to convert between scenarios/ScenarioDefinition and models/OrchestratorScenario formats
 */

import { ScenarioDefinition as SimpleScenario, TestStep as SimpleStep } from '../scenarios';
import {
  OrchestratorScenario as ComplexScenario,
  OrchestratorScenarioAgent,
  OrchestratorStep,
  Priority,
  TestInterface
} from '../models/TestModels';
import { hasWorkingDirectoryConfig, resolveWorkingDirectoryConfig } from '../utils/agentUtils';
import { v4 as uuidv4 } from 'uuid';

type ScenarioAgentInput = SimpleScenario['agents'][number] & {
  id?: unknown;
};

/**
 * Convert simple scenario format (from YAML) to complex format (for TestOrchestrator)
 */
export function adaptScenarioToComplex(simple: SimpleScenario): ComplexScenario {
  // Handle missing or empty arrays with defensive checks
  const steps = simple.steps && Array.isArray(simple.steps) && simple.steps.length > 0
    ? simple.steps.map(adaptStepToOrchestrator)
    : [];

  const verifications = simple.assertions && Array.isArray(simple.assertions)
    ? simple.assertions.map(a => ({
        type: a.type,
        target: typeof a.params?.['target'] === 'string' ? a.params['target'] : 'default',
        expected: String(a.params?.['expected'] ?? ''),
        operator: 'equals' as const,
        description: a.name
      }))
    : [];

  const cleanup = simple.cleanup && Array.isArray(simple.cleanup)
    ? simple.cleanup.map(adaptStepToOrchestrator)
    : undefined;

  const agents = simple.agents && Array.isArray(simple.agents)
    ? simple.agents.map(adaptAgentToOrchestrator)
    : undefined;

  // Build a deterministic ID from the scenario name so that repeated calls
  // with the same scenario produce the same ID (stable across test runs and
  // diffing). Fall back to a random UUID only when no name is provided.
  const id = simple.name
    ? `scenario-${simple.name.toLowerCase().replace(/[^a-z0-9-]/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '')}`
    : uuidv4();

  return {
    id,
    name: simple.name || 'Unnamed scenario',
    description: simple.description || `Test scenario: ${simple.name || 'unnamed'}`,
    priority: mapPriority(simple.metadata?.priority),
    interface: mapInterface(simple.metadata?.tags || []),
    prerequisites: simple.environment?.requires || [],
    steps,
    verifications,
    expectedOutcome: 'Test passes all assertions',
    estimatedDuration: simple.config?.timeout ? simple.config.timeout / 1000 : 60,
    tags: simple.metadata?.tags || [],
    enabled: true,
    ...(agents !== undefined ? { agents } : {}),
    ...(cleanup !== undefined ? { cleanup } : {}),
    ...(isRetryCount(simple.config?.retries) ? { retries: simple.config.retries } : {}),
  };
}

/** A retry count is a whole number, 0 or more. Any other value keeps the default. */
function isRetryCount(value: unknown): value is number {
  return Number.isInteger(value) && (value as number) >= 0;
}

function adaptAgentToOrchestrator(agent: SimpleScenario['agents'][number]): OrchestratorScenarioAgent {
  const source = agent as ScenarioAgentInput;
  const adapted: OrchestratorScenarioAgent = {
    type: agent.type,
    ...(typeof source.id === 'string' ? { id: source.id } : {}),
    ...(typeof agent.name === 'string' ? { name: agent.name } : {}),
  };

  if (agent.config !== undefined) {
    const workingDirectory = hasWorkingDirectoryConfig(agent.config)
      ? resolveWorkingDirectoryConfig(agent.config, getAgentLabel(adapted))
      : undefined;
    adapted.config = {
      ...agent.config,
      ...(workingDirectory !== undefined ? { workingDirectory } : {}),
    };
  }

  return adapted;
}

function getAgentLabel(agent: OrchestratorScenarioAgent): string {
  return agent.id || agent.name || agent.type;
}

/**
 * Convert scenarios/TestStep to models/OrchestratorStep
 */
function adaptStepToOrchestrator(simpleStep: SimpleStep, _stepIndex: number): OrchestratorStep {
  const params = simpleStep.params || {};

  // Prefer direct target/expected from step (set by legacy CLI conversion)
  let target = simpleStep.target || '';
  let value = '';

  if (!target) {
    if (params['command']) {
      // For spawn/spawn_tui actions: combine command and args into target
      if (Array.isArray(params['args'])) {
        target = `${params['command']} ${(params['args'] as unknown[]).join(' ')}`;
      } else {
        target = String(params['command']);
      }
    } else if (params['text'] !== undefined || params['duration'] !== undefined) {
      // For actions that operate on the spawned session
      value = params['text'] !== undefined ? String(params['text']) : String(params['duration'] ?? '');
      target = ''; // TUIAgent will use the active session
    } else {
      // Fallback: use first param value as target
      const firstValue = Object.values(params)[0];
      target = String(firstValue ?? '');
    }
  }

  return {
    action: simpleStep.action,
    target,
    value,
    ...(simpleStep.timeout !== undefined ? { timeout: simpleStep.timeout } : {}),
    ...(simpleStep.expected !== undefined ? { expected: simpleStep.expected } : {}),
  };
}

/**
 * Map priority from metadata to Priority enum
 */
function mapPriority(priority?: string): Priority {
  switch (priority?.toLowerCase()) {
    case 'critical': return Priority.CRITICAL;
    case 'high':     return Priority.HIGH;
    case 'medium':   return Priority.MEDIUM;
    case 'low':      return Priority.LOW;
    default:         return Priority.MEDIUM;
  }
}

/**
 * Map tags to TestInterface enum
 */
function mapInterface(tags: string[]): TestInterface {
  if (tags.includes('tui')) return TestInterface.TUI;
  if (tags.includes('cli')) return TestInterface.CLI;
  if (tags.includes('web') || tags.includes('ui')) return TestInterface.GUI;
  if (tags.includes('electron')) return TestInterface.GUI;
  return TestInterface.CLI; // Default
}
