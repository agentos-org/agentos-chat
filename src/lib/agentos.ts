import { AgentOSSDK } from 'agentos-sdk-ts'

export function createAgentOSClient(endpoint = ''): AgentOSSDK {
  const baseUrl = endpoint.trim() || import.meta.env.VITE_AGENTOS_GATEWAY_URL?.trim() || webShellGateway()
  return baseUrl ? new AgentOSSDK({ baseUrl }) : new AgentOSSDK()
}

function webShellGateway(): string | undefined {
  const { origin, pathname, protocol } = window.location
  const appMount = '/apps/com.litevar.agentoschat'
  if (
    (protocol === 'http:' || protocol === 'https:') &&
    (pathname === appMount || pathname.startsWith(appMount + '/'))
  ) {
    return new URL('/api/agentos-gateway', origin).toString()
  }
}
