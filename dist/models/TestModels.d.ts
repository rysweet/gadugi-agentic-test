/**
 * Core test models and interfaces for the Agentic Testing System
 */
/**
 * Test execution status enumeration
 */
export declare enum TestStatus {
    PASSED = "PASSED",
    FAILED = "FAILED",
    SKIPPED = "SKIPPED",
    ERROR = "ERROR",
    RUNNING = "RUNNING",
    PENDING = "PENDING"
}
/**
 * Test priority levels
 */
export declare enum Priority {
    CRITICAL = "CRITICAL",
    HIGH = "HIGH",
    MEDIUM = "MEDIUM",
    LOW = "LOW"
}
/**
 * Test interface types
 */
export declare enum TestInterface {
    CLI = "CLI",
    GUI = "GUI",
    TUI = "TUI",
    MIXED = "MIXED",
    API = "API"
}
/**
 * Individual test step within a scenario
 */
/** Internal orchestrator step format - use scenarios/OrchestratorStep for public API */
export interface OrchestratorStep {
    /** Action to perform (e.g., 'click', 'type', 'wait', 'execute') */
    action: string;
    /** Target element or command to interact with */
    target: string;
    /** Optional value to input or parameter to pass */
    value?: string;
    /** Optional condition to wait for */
    waitFor?: string;
    /** Optional timeout in milliseconds */
    timeout?: number;
    /** Human-readable description of the step */
    description?: string;
    /** Expected outcome or result */
    expected?: string;
}
/**
 * Verification step for validating test results
 */
export interface VerificationStep {
    /** Type of verification (e.g., 'text', 'element', 'attribute', 'count') */
    type: string;
    /** Target to verify */
    target: string;
    /** Expected value */
    expected: string;
    /** Comparison operator (e.g., 'equals', 'contains', 'greater_than') */
    operator: string;
    /** Description of what is being verified */
    description?: string;
}
/**
 * Agent configuration preserved from scenario definitions for orchestrator use.
 */
export interface OrchestratorScenarioAgentConfig {
    /** Canonical CLI-agent working directory */
    workingDirectory?: string;
    /** Scenario-compatible alias for workingDirectory */
    cwd?: string;
    /** Additional agent-specific configuration */
    [key: string]: unknown;
}
/**
 * Agent declaration preserved from scenario definitions.
 */
export interface OrchestratorScenarioAgent {
    /** Unique identifier from scenario YAML, when present */
    id?: string;
    /** Scenario agent name */
    name?: string;
    /** Agent type, such as cli, system, tui, or web */
    type: string;
    /** Agent-specific configuration */
    config?: OrchestratorScenarioAgentConfig;
}
/**
 * Complete test scenario definition
 */
/** Internal orchestrator scenario format - use scenarios/OrchestratorScenario for public API */
export interface OrchestratorScenario {
    /** Unique identifier for the scenario */
    id: string;
    /** Human-readable name */
    name: string;
    /** Detailed description */
    description: string;
    /** Test priority level */
    priority: Priority;
    /** Interface type being tested */
    interface: TestInterface;
    /** Prerequisites or setup requirements */
    prerequisites: string[];
    /** Test execution steps */
    steps: OrchestratorStep[];
    /** Verification steps to validate results */
    verifications: VerificationStep[];
    /** Expected final outcome */
    expectedOutcome: string;
    /** Estimated execution time in seconds */
    estimatedDuration: number;
    /** Tags for categorization and filtering */
    tags: string[];
    /** Whether this test is currently enabled */
    enabled: boolean;
    /** Scenario agent declarations preserved for execution-time config */
    agents?: OrchestratorScenarioAgent[];
    /** Environment variables or configuration needed */
    environment?: Record<string, string>;
    /** Cleanup steps to run after test completion */
    cleanup?: OrchestratorStep[];
    /** Retries after a failed attempt, from the scenario's `config.retries`; 0 means one attempt */
    retries?: number;
    /**
     * false (from execution.continueOnFailure) means that after a failed step
     * only later validate_* checks run. Otherwise a failed validate_* check lets
     * every later step run, and any other failed step lets only the checks run.
     */
    continueOnFailure?: boolean;
}
/**
 * Result of executing a test scenario
 */
export interface TestResult {
    /** ID of the scenario that was executed */
    scenarioId: string;
    /** Final execution status */
    status: TestStatus;
    /** Execution duration in milliseconds */
    duration: number;
    /** Start timestamp */
    startTime: Date;
    /** End timestamp */
    endTime: Date;
    /** Error message if test failed or errored */
    error?: string;
    /** Stack trace if applicable */
    stackTrace?: string;
    /** Paths to captured screenshots */
    screenshots?: string[];
    /** Captured log messages */
    logs?: string[];
    /** Step-by-step execution results */
    stepResults?: StepResult[];
    /** Additional metadata */
    metadata?: Record<string, any>;
}
/**
 * Result of executing an individual test step
 */
export interface StepResult {
    /** Index of the step in the scenario */
    stepIndex: number;
    /** Execution status */
    status: TestStatus;
    /** Execution duration in milliseconds */
    duration: number;
    /** Error message if step failed */
    error?: string;
    /** Actual result or output */
    actualResult?: string;
    /** Screenshot taken during this step */
    screenshot?: string;
    /** Each attempt of a command that was retried, in order; present only when it ran more than once */
    attempts?: CommandAttempt[];
}
/**
 * One attempt of a command. stdout and stderr are cut at the CLI agent's maxBufferSize.
 */
export interface CommandAttempt {
    /** Exit code, or -1 when the command did not exit (a timeout or a failure to start) */
    exitCode: number;
    /** Standard output */
    stdout: string;
    /** Standard error */
    stderr: string;
}
/**
 * Detailed test failure information
 */
export interface TestFailure {
    /** ID of the failed scenario */
    scenarioId: string;
    /** Failure timestamp */
    timestamp: Date;
    /** Failure message */
    message: string;
    /** Stack trace */
    stackTrace?: string;
    /** Step where failure occurred */
    failedStep?: number;
    /** Screenshots at time of failure */
    screenshots?: string[];
    /** Relevant log entries */
    logs?: string[];
    /** Failure category */
    category?: string;
    /** Whether this is a known issue */
    isKnownIssue?: boolean;
}
/**
 * Test execution error information
 */
export interface TestError {
    /** Error type */
    type: string;
    /** Error message */
    message: string;
    /** Stack trace */
    stackTrace?: string;
    /** Timestamp when error occurred */
    timestamp: Date;
    /** Additional context */
    context?: Record<string, any>;
}
/**
 * Result of executing a CLI command
 */
export interface CommandResult {
    /** Command that was executed */
    command: string;
    /** Exit code */
    exitCode: number;
    /** Standard output */
    stdout: string;
    /** Standard error */
    stderr: string;
    /** Execution duration in milliseconds */
    duration: number;
    /** Working directory where command was executed */
    workingDirectory?: string;
    /** Environment variables used */
    environment?: Record<string, string>;
}
/**
 * Test execution summary statistics
 */
export interface TestSummary {
    /** Total number of scenarios */
    totalScenarios: number;
    /** Number of passed scenarios */
    passed: number;
    /** Number of failed scenarios */
    failed: number;
    /** Number of skipped scenarios */
    skipped: number;
    /** Number of error scenarios */
    errors: number;
    /** Total execution duration in milliseconds */
    totalDuration: number;
    /** Success rate as percentage */
    successRate: number;
    /** Test run timestamp */
    timestamp: Date;
}
/**
 * Test run configuration
 */
export interface TestRun {
    /** Unique run identifier */
    id: string;
    /** Run name or description */
    name: string;
    /** Timestamp when run started */
    startTime: Date;
    /** Timestamp when run completed */
    endTime?: Date;
    /** Overall run status */
    status: TestStatus;
    /** Scenarios included in this run */
    scenarios: string[];
    /** Run results */
    results: TestResult[];
    /** Run summary */
    summary?: TestSummary;
    /** Configuration used for this run */
    config?: Record<string, any>;
}
export interface TestSession {
    /** Unique session identifier */
    id: string;
    /** Session start time */
    startTime: Date;
    /** Session end time */
    endTime?: Date;
    /** Overall session status */
    status: TestStatus;
    /** Test results */
    results: TestResult[];
    /** Session summary */
    summary: {
        total: number;
        passed: number;
        failed: number;
        skipped: number;
    };
    /** Configuration used */
    config?: import('./Config').TestConfig;
    /** Number of scenarios executed */
    scenariosExecuted?: number;
    /** Number of issues created from failures */
    issuesCreated?: number;
    /** Failed test results */
    failures?: TestResult[];
    /** Performance metrics */
    metrics?: {
        /** Total execution duration in milliseconds */
        totalDuration: number;
        /** Average duration per test in milliseconds */
        averageDuration: number;
        /** Minimum test duration in milliseconds */
        minDuration: number;
        /** Maximum test duration in milliseconds */
        maxDuration: number;
        /** Test throughput (tests per second) */
        throughput: number;
    };
}
export interface TestSuite {
    /** Suite name */
    name: string;
    /** Suite description */
    description?: string;
    /** Test scenarios in this suite */
    scenarios: OrchestratorScenario[];
}
export declare enum AssertionType {
    EXISTS = "EXISTS",
    EQUALS = "EQUALS",
    CONTAINS = "CONTAINS",
    MATCHES = "MATCHES",
    GREATER_THAN = "GREATER_THAN",
    LESS_THAN = "LESS_THAN"
}
export interface TestAssertion {
    type: AssertionType;
    value: unknown;
    expected?: unknown;
    operator?: 'equals' | 'contains' | 'exists' | 'gt' | 'lt' | 'gte' | 'lte';
}
/** @deprecated Use OrchestratorStep instead - kept for backward compatibility with existing code. Will be removed in v2.0. */
export type TestStep = OrchestratorStep;
/** @deprecated Use OrchestratorScenario directly - this alias is removed to resolve naming conflict with scenarios/ScenarioDefinition. Will be removed in v2.0. */
//# sourceMappingURL=TestModels.d.ts.map