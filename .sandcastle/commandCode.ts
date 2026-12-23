import type {
  AgentCommandOptions,
  AgentProvider,
  PrintCommand,
} from "@ai-hero/sandcastle";

type StreamEvent = ReturnType<AgentProvider["parseStreamLine"]>[number];

export interface CommandCodeOptions {
  /** Reasoning effort passed to `--effort`. */
  readonly effort?: string;
  /** Environment variables injected by this agent provider. */
  readonly env?: Record<string, string>;
  /** Maximum conversation turns in print mode, passed to `--max-turns`. */
  readonly maxTurns?: number;
  /** When false, session capture is disabled. Default: false. */
  readonly captureSessions?: boolean;
  /** More arguments for the print command, for flags not covered by an option. */
  readonly extraArgs?: readonly string[] | (() => readonly string[]);
}

const shellEscape = (value: string): string =>
  `'${value.replaceAll("'", "'\\''")}'`;

const renderExtraArgs = (
  extraArgs: readonly string[] | (() => readonly string[]) | undefined,
): string => {
  const args = typeof extraArgs === "function" ? extraArgs() : extraArgs;
  return (args ?? []).map((arg) => ` ${shellEscape(arg)}`).join("");
};

const num = (value: unknown): number | undefined =>
  typeof value === "number" && Number.isFinite(value) ? value : undefined;

const sessionIdEvent = (id: unknown): StreamEvent[] =>
  typeof id === "string" && id !== ""
    ? [{ type: "session_id", sessionId: id }]
    : [];

/**
 * Command Code reports usage as total input tokens plus cache buckets. Map it
 * onto Sandcastle's Claude-shaped IterationUsage, where inputTokens is the
 * uncached input.
 */
const usageEvent = (raw: unknown): StreamEvent[] => {
  if (typeof raw !== "object" || raw === null) return [];
  const usage = raw as Record<string, unknown>;
  const totalInput = num(usage.inputTokens);
  const outputTokens = num(usage.outputTokens);
  if (totalInput === undefined || outputTokens === undefined) return [];
  const cacheRead = num(usage.cacheReadTokens) ?? 0;
  const cacheWrite = num(usage.cacheWriteTokens) ?? 0;
  return [
    {
      type: "usage",
      usage: {
        inputTokens: Math.max(0, totalInput - cacheRead - cacheWrite),
        cacheCreationInputTokens: cacheWrite,
        cacheReadInputTokens: cacheRead,
        outputTokens,
      },
    },
  ];
};

/** `inputTokens` is the total input of one model call, cached and uncached. */
const contextWindowEvent = (raw: unknown): StreamEvent[] => {
  if (typeof raw !== "object" || raw === null) return [];
  const tokens = num((raw as Record<string, unknown>).inputTokens);
  return tokens !== undefined && tokens > 0
    ? [{ type: "context_window", contextWindow: { tokens } }]
    : [];
};

const parseEvent = (event: Record<string, unknown>): StreamEvent[] => {
  switch (event.type) {
    case "run_start":
      return sessionIdEvent(event.sessionId);
    case "text_delta":
      return typeof event.delta === "string"
        ? [{ type: "text", text: event.delta }]
        : [];
    case "tool_running":
      return typeof event.toolName === "string"
        ? [
            {
              type: "tool_call",
              name: event.toolName,
              args:
                typeof event.description === "string" ? event.description : "",
            },
          ]
        : [];
    case "model_request_end":
      return [
        ...contextWindowEvent(event.usage),
        ...usageEvent(event.usage),
      ];
    case "run_error": {
      const error = event.error;
      const message =
        typeof error === "object" && error !== null
          ? (Reflect.get(error, "message") ?? JSON.stringify(error))
          : (error ?? "Command Code reported an error");
      return [{ type: "error", message: String(message) }];
    }
    default:
      return [];
  }
};

const parseResult = (obj: Record<string, unknown>): StreamEvent[] => {
  const events: StreamEvent[] = [];
  events.push(...sessionIdEvent(obj.sessionId));
  const finalText = typeof obj.finalText === "string" ? obj.finalText : "";
  if (finalText !== "") {
    events.push({ type: "result", result: finalText });
  }
  events.push(...usageEvent(obj.usage));
  if (obj.subtype === "error") {
    const error = typeof obj.error === "string" ? obj.error : "";
    events.push({
      type: "error",
      message:
        error !== ""
          ? error
          : finalText !== ""
            ? finalText
            : "Command Code reported an error",
    });
  } else if (obj.subtype === "max_turns") {
    events.push({
      type: "limit_stop",
      reason: "max-turns",
      message:
        finalText !== ""
          ? finalText
          : "Command Code reached its turn limit",
    });
  }
  return events;
};

const parseStreamLine = (line: string): StreamEvent[] => {
  if (!line.startsWith("{")) return [];
  let obj: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(line);
    if (typeof parsed !== "object" || parsed === null) return [];
    obj = parsed as Record<string, unknown>;
  } catch {
    return [];
  }
  if (
    obj.type === "event" &&
    typeof obj.event === "object" &&
    obj.event !== null
  ) {
    return parseEvent(obj.event as Record<string, unknown>);
  }
  if (obj.type === "result") {
    return parseResult(obj);
  }
  return [];
};

/**
 * The agent provider for Command Code, running the given model.
 *
 * Each iteration pipes the prompt to `cmd -p` on stdin and reads its NDJSON
 * stream. The sandbox hides `~/.commandcode/auth.json`, so set
 * `COMMAND_CODE_API_KEY` in `.sandcastle/.env`.
 */
export const commandCode = (
  model: string,
  options?: CommandCodeOptions,
): AgentProvider => ({
  name: "command-code",
  env: options?.env ?? {},
  captureSessions: options?.captureSessions ?? false,
  buildPrintCommand({
    prompt,
    dangerouslySkipPermissions,
    resumeSession,
    forkSession,
  }: AgentCommandOptions): PrintCommand {
    const args = ["-p", "--output-format", "json", "--skip-onboarding"];
    if (dangerouslySkipPermissions) args.push("--yolo");
    args.push("--model", shellEscape(model));
    if (options?.effort) args.push("--effort", shellEscape(options.effort));
    if (options?.maxTurns !== undefined) {
      args.push("--max-turns", String(options.maxTurns));
    }
    if (resumeSession) {
      args.push("--resume", shellEscape(resumeSession));
      if (forkSession) args.push("--fork-session");
    }
    return {
      command: `cmd ${args.join(" ")}${renderExtraArgs(options?.extraArgs)}`,
      stdin: prompt,
    };
  },
  buildInteractiveArgs({
    prompt,
    dangerouslySkipPermissions,
    resumeSession,
    forkSession,
  }: AgentCommandOptions): string[] {
    const args = ["cmd"];
    if (dangerouslySkipPermissions) args.push("--yolo");
    args.push("--model", model);
    if (options?.effort) args.push("--effort", options.effort);
    if (resumeSession) {
      args.push("--resume", resumeSession);
      if (forkSession) args.push("--fork-session");
    }
    if (prompt) args.push(prompt);
    return args;
  },
  parseStreamLine,
});
