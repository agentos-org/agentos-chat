export const systemInfoFunction = {
  name: 'get_system_info',
  description: 'Get basic information about the user’s local system, including the current date, time and time zone.',
  parameters: [],
  return: {
    name: 'SystemInfoResult',
    description: 'Local system and time information. Native-only fields may be absent in the browser.',
    schema: {
      type: 'object',
      properties: {
        platform: { type: 'string' },
        osVersion: { type: 'string' },
        hostname: { type: 'string' },
        locale: { type: 'string' },
        numberOfProcessors: { type: 'integer' },
        pathSeparator: { type: 'string' },
        currentTime: { type: 'string', description: 'Local ISO 8601 timestamp with the UTC offset.' },
        timeZoneName: { type: 'string', description: 'IANA time zone, such as Asia/Singapore.' },
        timeZoneOffset: { type: 'string', description: 'Current UTC offset in ±HH:MM format.' },
      },
    },
  },
}

interface DesktopSystemInfo {
  platform: string
  osVersion?: string
  hostname?: string
  numberOfProcessors?: number
  pathSeparator: string
}

export async function getSystemInfo() {
  const tauri = (window as Window & {
    __TAURI_INTERNALS__?: { invoke: (command: string, args: object) => Promise<DesktopSystemInfo> }
  }).__TAURI_INTERNALS__
  const desktop = await tauri?.invoke('get_system_info', {}).catch(() => undefined)

  const now = new Date()
  const offsetMinutes = -now.getTimezoneOffset()
  const absoluteMinutes = Math.abs(offsetMinutes)
  const hours = String(Math.floor(absoluteMinutes / 60)).padStart(2, '0')
  const minutes = String(absoluteMinutes % 60).padStart(2, '0')
  const timeZoneOffset = `${offsetMinutes < 0 ? '-' : '+'}${hours}:${minutes}`
  const localTime = new Date(now.getTime() + offsetMinutes * 60_000).toISOString().slice(0, -1)
  const { locale, timeZone } = new Intl.DateTimeFormat().resolvedOptions()
  const platform = desktop?.platform ?? browserPlatform()

  return {
    platform,
    osVersion: desktop?.osVersion,
    hostname: desktop?.hostname,
    locale,
    numberOfProcessors: desktop?.numberOfProcessors ?? navigator.hardwareConcurrency,
    pathSeparator: desktop?.pathSeparator ?? (platform === 'windows' ? '\\' : platform === 'unknown' ? undefined : '/'),
    currentTime: `${localTime}${timeZoneOffset}`,
    timeZoneName: timeZone,
    timeZoneOffset,
  }
}

function browserPlatform() {
  const { platform, userAgent, maxTouchPoints } = navigator
  if (/iPad|iPhone|iPod/i.test(userAgent) || (platform === 'MacIntel' && maxTouchPoints > 1)) return 'ios'
  if (/Android/i.test(userAgent)) return 'android'
  if (/CrOS/i.test(userAgent)) return 'chromeos'
  if (/^Win/i.test(platform)) return 'windows'
  if (/^Mac/i.test(platform)) return 'macos'
  if (/^Linux/i.test(platform)) return 'linux'
  return 'unknown'
}
