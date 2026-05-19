export type ProviderName = 'deepseek' | 'openai' | 'anthropic' | 'azureOpenAI';

export interface LocatorPolicy {
  testIdAttribute: string;
  preferredOrder: string[];
  allowXPathFallback: boolean;
  forbidBlindNth: boolean;
  requireUniqueLocator: boolean;
  requireAssertionsForNavigation: boolean;
}

export interface RepairConfig {
  workspaceRoot: string;
  seleniumProject: string;
  playwrightProject: string;
  baseUrl?: string;
  agentStateDir: string;
  locatorPolicy: LocatorPolicy;
  projectGlobs: {
    seleniumPages: string[];
    seleniumTests: string[];
    seleniumResources: string[];
    playwrightPages: string[];
    playwrightTests: string[];
    playwrightResources: string[];
  };
  llm: {
    providerOrder: ProviderName[];
    temperature: number;
    maxTokens: number;
    requestTimeoutMs: number;
    deepseek?: OpenAICompatibleProviderConfig;
    openai?: OpenAICompatibleProviderConfig;
    azureOpenAI?: AzureOpenAIProviderConfig;
    anthropic?: AnthropicProviderConfig;
  };
  scan: {
    browser: 'chromium' | 'firefox' | 'webkit';
    headless: boolean;
    storageState?: string;
    extraUrls: string[];
    maxElementsPerPage: number;
    waitAfterLoadMs: number;
    includeHidden: boolean;
  };
  validation: {
    commands: string[];
    maxRepairIterations: number;
    stopOnFirstPassingIteration: boolean;
  };
  repair: {
    dryRunByDefault: boolean;
    backupBeforePatch: boolean;
    neverModify: string[];
    preserveImports: boolean;
    preserveTestData: boolean;
    allowStructureEnhancement: boolean;
    allowedStructureEnhancements: string[];
  };
}

export interface OpenAICompatibleProviderConfig {
  baseUrl: string;
  apiKeyEnv: string;
  model: string;
}

export interface AzureOpenAIProviderConfig {
  baseUrl: string;
  apiKeyEnv: string;
  apiVersion: string;
  model: string;
}

export interface AnthropicProviderConfig {
  apiKeyEnv: string;
  model: string;
}

export interface CodeMethod {
  name: string;
  signature: string;
  startLine: number;
  endLine: number;
  body: string;
  isIncomplete?: boolean;
  incompleteReasons?: string[];
}

export interface CodeLocator {
  name: string;
  selector: string;
  strategy: string;
  line: number;
  raw: string;
}

export interface FileIndex {
  absPath: string;
  relPath: string;
  className?: string;
  packageName?: string;
  methods: CodeMethod[];
  locators: CodeLocator[];
  imports: string[];
  raw?: string;
}

export interface ProjectIndex {
  generatedAt: string;
  root: string;
  files: FileIndex[];
}

export interface LocatorCandidate {
  kind: string;
  expression: string;
  score: number;
  unique?: boolean;
  reason: string;
}

export interface DomElementEvidence {
  tag: string;
  role?: string;
  name?: string;
  text?: string;
  label?: string;
  placeholder?: string;
  title?: string;
  alt?: string;
  id?: string;
  testId?: string;
  css?: string;
  xpath?: string;
  visible: boolean;
  enabled?: boolean;
  elementType: string;
  candidates: LocatorCandidate[];
}

export interface DomScanResult {
  generatedAt: string;
  url: string;
  title: string;
  testIdAttribute: string;
  elements: DomElementEvidence[];
}

export interface RepairTarget {
  seleniumTest?: string;
  seleniumPage?: string;
  playwrightTest?: string;
  playwrightPage?: string;
  domNames: string[];
  codegenNames: string[];
}

export interface ValidationResult {
  ok: boolean;
  command: string;
  exitCode: number;
  stdout: string;
  stderr: string;
  durationMs: number;
}
