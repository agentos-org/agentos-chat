import {
  AgentMessageHandler,
  ContentType,
  ModelTask,
  type AccessToken,
  type AgentMessage,
  type AgentMessageChunk,
  type AgentOSSDK,
  type Completions,
  type Content,
  type ModelInfo,
  type Session,
  type ToolDto,
  type ToolReturn,
} from 'agentos-sdk-ts'
import { maxChatImages, type ChatImage } from '../chat-attachments'
import { getSystemInfo, systemInfoFunction } from './system-info'

const webSearchServer = { ref: 'websearch', name: 'opentool-server-websearch' }
const toolStatusNames = [
  webSearchServer.name,
  'opentool-server-crawler',
  'opentool-server-markitdown',
]

export interface GenerateOptions {
  prompt: string
  question: string
  modelId: string
  supportsToolCall?: boolean
  signal: AbortSignal
  sessionKey?: string
  previousConversation?: string
  images?: readonly ChatImage[]
  onText?: (text: string) => void
  onReasoning?: (text: string) => void
  onCompletions?: (completions: Completions) => void
}

interface CachedSession {
  session: Session
  modelId: string
  prompt: string
  toolsEnabled: boolean
  webSearch?: WebSearchTool
}

type WebSearchTool = { id: string; definition: Record<string, unknown>; schemas?: unknown }
type FunctionCall = Parameters<AgentMessageHandler['onFunctionCall']>[1]

export class ChatGateway {
  private registration?: Promise<AccessToken>
  private webSearch?: WebSearchTool
  private readonly sessions = new Map<string, CachedSession>()
  private readonly sdk: AgentOSSDK
  private readonly bundleId: string

  constructor(sdk: AgentOSSDK, bundleId: string) {
    this.sdk = sdk
    this.bundleId = bundleId
  }

  async models(): Promise<ModelInfo[]> {
    const models = await this.sdk.modelkit.listModelsByTask(ModelTask.chat)
    return models.filter(model =>
      model.capabilities.stream && model.modelEndpoints?.includes('/v1/chat/completions'),
    )
  }

  async checkConnection(): Promise<void> {
    const result = await this.sdk.agentos.getVersion()
    if (typeof result?.version !== 'string' || !result.version.trim()) {
      throw new Error('The AgentOS gateway did not return a version.')
    }
  }

  async tools(): Promise<ToolDto[]> {
    await this.register()
    const tools = await this.sdk.toolkit.listTool('1')
    return toolStatusNames.flatMap(name => {
      const matches = tools.filter(tool => tool.server?.name === name)
      const selected = matches.find(tool => tool.status?.toLowerCase() === 'running') ?? matches[0]
      return selected ? [selected] : []
    })
  }

  resetSession(sessionKey: string) {
    this.sessions.delete(sessionKey)
  }

  private register(): Promise<AccessToken> {
    this.registration ??= this.sdk.agentos.registerBundle({
      bundleId: this.bundleId,
      opentoolServers: [webSearchServer],
    }).catch(error => {
      this.registration = undefined
      throw error
    })
    return this.registration
  }

  private async getWebSearch(registration: AccessToken): Promise<WebSearchTool | undefined> {
    if (this.webSearch) return this.webSearch

    const registered = registration.opentoolServers?.find(tool => tool.ref === webSearchServer.ref &&
      tool.status === 'running' && tool.server?.name === webSearchServer.name)
    if (registered?.id) this.webSearch = await this.loadWebSearch(registered.id)
    if (this.webSearch) return this.webSearch

    const tools = await this.sdk.toolkit.listTool('1').catch(() => [])
    const running = tools.find(tool => tool.id !== registered?.id && tool.server?.name === webSearchServer.name &&
      tool.status?.toLowerCase() === 'running')
    if (running?.id) this.webSearch = await this.loadWebSearch(running.id)
    return this.webSearch
  }

  private async loadWebSearch(id: string): Promise<WebSearchTool | undefined> {
    const tool = await this.sdk.toolkit.loadTool(id).catch(() => null)
    const spec = tool?.toJson()
    if (!spec || !Array.isArray(spec.functions)) return

    const search = spec.functions.find(fn => isObject(fn) && fn.name === webSearchServer.ref)
    if (!search) return

    return {
      id,
      schemas: spec.schemas,
      definition: {
        name: webSearchServer.ref,
        description: 'Search the public web and return matching source URLs and snippets.',
        parameters: [{
          name: 'query', description: 'A focused search query.', schema: { type: 'string' }, required: true,
        }],
        return: search.return,
      },
    }
  }

  async generate(options: GenerateOptions): Promise<string> {
    const { signal, sessionKey, modelId, prompt, question, images = [] } = options
    signal.throwIfAborted()
    if (images.length > maxChatImages) throw new Error(`Attach no more than ${maxChatImages} images per message.`)
    const content: Content[] = question.trim() ? [{ type: ContentType.text, message: question }] : []
    for (const image of images) content.push({ type: ContentType.imageUrl, message: image.dataUrl })
    if (!content.length) throw new Error('A message must contain text or an image.')
    const registration = await this.register()
    signal.throwIfAborted()
    const toolsEnabled = options.supportsToolCall !== false
    const webSearch = toolsEnabled ? await this.getWebSearch(registration) : undefined
    signal.throwIfAborted()

    const cached = sessionKey ? this.sessions.get(sessionKey) : undefined
    let entry = cached?.modelId === modelId && cached.prompt === prompt &&
      cached.toolsEnabled === toolsEnabled && cached.webSearch === webSearch ? cached : undefined
    const newSession = !entry
    if (!entry) {
      const systemPrompt = [
        prompt,
        toolsEnabled ? 'Use get_system_info when asked for the user’s local date, time, time zone, or system details.' : '',
        webSearch
          ? 'Use websearch when asked to search online or find current public information. Cite source URLs returned by the tool.'
          : 'Online search is unavailable in this session. Say so if asked to search online.',
      ].filter(Boolean).join('\n')
      const callbackOpenTool = toolsEnabled ? { opentool: JSON.stringify({
        opentool: '1.0.0',
        info: { title: 'AgentOS Chat Tools', version: '1.0.0' },
        schemas: webSearch?.schemas,
        functions: webSearch ? [systemInfoFunction, webSearch.definition] : [systemInfoFunction],
      }) } : undefined
      const result = await this.sdk.agentkit.initSession({
        capability: {
          systemPrompt,
          openSpecList: [],
          ...(callbackOpenTool && { callbackOpenTool }),
          ...(modelId && { llmConfig: { modelId } }),
        },
      })
      signal.throwIfAborted()
      if (typeof result.sessionId !== 'string' || !result.sessionId) {
        throw new Error('AgentKit did not return a session ID.')
      }
      entry = { session: { sessionId: result.sessionId }, modelId, prompt, toolsEnabled, webSearch }
      if (sessionKey) this.sessions.set(sessionKey, entry)
    }

    try {
      return await this.stream(entry, options, newSession, content)
    } catch (error) {
      if (sessionKey && this.sessions.get(sessionKey) === entry) this.resetSession(sessionKey)
      throw error
    }
  }

  private stream(entry: CachedSession, options: GenerateOptions, newSession: boolean, content: Content[]): Promise<string> {
    const { session, toolsEnabled, webSearch } = entry
    const { signal, modelId, onText, onReasoning, onCompletions } = options
    const agentkit = this.sdk.agentkit
    const toolkit = this.sdk.toolkit
    const invalidateWebSearch = () => {
      if (this.webSearch === webSearch) this.webSearch = undefined
    }

    return new Promise((resolve, reject) => {
      let text = ''
      let reasoning = ''
      let taskId: string | undefined
      let settled = false
      let stopPending = false
      let stopTimer: ReturnType<typeof setTimeout> | undefined

      function finish(error?: unknown) {
        if (settled) return
        settled = true
        clearTimeout(stopTimer)
        signal.removeEventListener('abort', onAbort)
        if (error !== undefined) reject(error)
        else if (signal.aborted) reject(signal.reason)
        else resolve(text)
      }

      function stopTask() {
        if (settled || stopPending) return
        stopPending = true
        clearTimeout(stopTimer)
        void agentkit.stop({ sessionId: session.sessionId, taskId }).then(
          () => finish(),
          error => finish(new Error('AgentKit could not stop the task.', { cause: error })),
        )
      }

      function onAbort() {
        if (taskId) stopTask()
        else stopTimer = setTimeout(stopTask, 1500)
      }

      function acceptEvent(id: string, type: string, payload: unknown): boolean {
        if (settled) return false
        const status = type === 'taskStatus' && typeof payload === 'object' && payload !== null
          ? payload as { status?: string; taskId?: string; description?: unknown }
          : undefined
        const eventTaskId = status?.taskId || id
        if (eventTaskId) taskId ??= eventTaskId
        if (signal.aborted && taskId) stopTask()

        if (status?.status === 'exception') {
          const { description } = status
          const detail = description && typeof description === 'object' && 'error' in description
            ? description.error : description
          const reason = typeof detail === 'string' ? detail : JSON.stringify(detail)
          finish(new Error(reason || 'AgentKit reported a task error.'))
        } else if (status?.status === 'done' || status?.status === 'stop') {
          finish()
        }
        return !settled && !signal.aborted
      }

      class Handler extends AgentMessageHandler {
        async onFunctionCall(sessionId: string, call: FunctionCall) {
          if (!toolsEnabled || settled || signal.aborted || sessionId !== session.sessionId ||
              typeof call.id !== 'string' || !call.id.trim()) {
            return super.onFunctionCall(sessionId, call)
          }
          if (call.name === systemInfoFunction.name) {
            if (call.arguments != null && (!isObject(call.arguments) || Object.keys(call.arguments).length > 0)) {
              return toolResult(call.id, { error: 'get_system_info does not accept arguments.' })
            }
            const info = await getSystemInfo()
            if (settled || signal.aborted) return super.onFunctionCall(sessionId, call)
            return toolResult(call.id, info)
          }
          if (!webSearch || call.name !== webSearchServer.ref) {
            return super.onFunctionCall(sessionId, call)
          }
          const query = call.arguments?.query
          if (typeof query !== 'string' || !query.trim()) {
            return toolResult(call.id, { error: 'A search query is required.' })
          }
          try {
            return await toolkit.callTool({
              toolId: webSearch.id,
              functionCall: { id: call.id, name: webSearchServer.ref, arguments: { query: query.trim(), max_results: 5 } },
            })
          } catch {
            invalidateWebSearch()
            return toolResult(call.id, { error: 'Web search could not be completed.' })
          }
        }

        async onChunk(_sessionId: string, chunk: AgentMessageChunk) {
          if (!acceptEvent(chunk.taskId, chunk.type, chunk.part) || !isResponseRoute(chunk.role, chunk.to)) return
          const part = replyOutput(chunk.type, chunk.part)
          if (part.reasoning) {
            reasoning += part.reasoning
            onReasoning?.(reasoning)
          }
          if (part.text) {
            text += part.text
            onText?.(text)
          }
        }

        async onMessage(_sessionId: string, message: AgentMessage) {
          const response = isResponseRoute(message.role, message.to)
          if (!settled && !signal.aborted && response && message.completions) onCompletions?.(message.completions)
          if (!acceptEvent(message.originalTaskId || message.taskId, message.type, message.content) ||
              !response) return
          const output = replyOutput(message.type, message.content)
          const completeReasoning = message.reasoningContent || output.reasoning
          if (completeReasoning && completeReasoning !== reasoning) {
            reasoning = completeReasoning
            onReasoning?.(reasoning)
          }
          if (output.text && output.text !== text) {
            text = output.text
            onText?.(text)
          }
        }

        async onDone() { finish() }

        async onError(error: Error) { finish(error) }
      }

      signal.addEventListener('abort', onAbort, { once: true })
      const previous = newSession && options.previousConversation
      void agentkit.chat(session, {
        content,
        isChunk: true,
        ...(modelId && { llmConfig: { modelId } }),
        ...(previous && { extraSystemPrompt: `Previous conversation for context only:\n${previous}` }),
      }, new Handler()).catch(finish)
    })
  }
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function toolResult(id: string, result: Record<string, unknown>): ToolReturn {
  return { id, result, toJson: () => ({ id, result }) }
}

function isResponseRoute(role?: string, to?: string): boolean {
  const sender = role?.trim().toLowerCase()
  const destination = to?.trim().toLowerCase()
  // LiteAgent also broadcasts the prompt it sends as agent → assistant.
  if (sender && sender !== 'assistant' && sender !== 'agent') return false
  if (!destination || ['user', 'client', 'end_user'].includes(destination)) return true
  return sender === 'assistant' && destination === 'agent'
}

type OutputKind = 'text' | 'reasoning'
type ReplyOutput = Record<OutputKind, string>

function outputKind(type: string): OutputKind | undefined {
  const normalized = type.replace(/[_-]/g, '').toLowerCase()
  if (['reasoning', 'reasoningcontent', 'thinking'].includes(normalized)) return 'reasoning'
  if (['text', 'contentlist', 'message'].includes(normalized)) return 'text'
}

function replyOutput(type: string, value: unknown): ReplyOutput {
  const kind = outputKind(type)
  const output = { text: '', reasoning: '' }
  if (kind) appendOutput(output, kind, value)
  return output
}

function appendOutput(output: ReplyOutput, kind: OutputKind, value: unknown): void {
  if (typeof value === 'string') {
    output[kind] += value
    return
  }
  if (Array.isArray(value)) {
    value.forEach(part => appendOutput(output, kind, part))
    return
  }
  if (!value || typeof value !== 'object') return
  const part = value as Record<string, unknown>
  const partKind = typeof part.type === 'string' ? outputKind(part.type) : kind
  if (!partKind) return
  const contents = part.message ?? part.text ?? part.content ?? part.part
  if (contents !== undefined) appendOutput(output, partKind, contents)
  const reasoning = part.reasoningContent ?? part.reasoning_content ?? part.reasoning ?? part.thinking
  if (typeof reasoning === 'string' && (partKind !== 'reasoning' || contents === undefined)) {
    output.reasoning += reasoning
  }
}
