import { AgentOSSDK } from 'agentos-sdk-ts'

export function createAgentOSClient(endpoint = ''): AgentOSSDK {
  const baseUrl = endpoint.trim() || import.meta.env.VITE_AGENTOS_GATEWAY_URL?.trim()
  return baseUrl ? new AgentOSSDK({ baseUrl }) : new AgentOSSDK()
}
