const paths = {
  add: 'M12 5v14M5 12h14',
  appearance: 'M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.4 1.4m11.2 11.2L19 19M5 19l1.4-1.4M17.6 6.4 19 5M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z',
  back: 'M19 12H5m7-7-7 7 7 7',
  chat: 'M20 11.5a7.5 7.5 0 0 1-7.5 7.5H5l1.5-3A7.5 7.5 0 1 1 20 11.5Z',
  chatFilled: 'M20 11.5a7.5 7.5 0 0 1-7.5 7.5H5l1.5-3A7.5 7.5 0 1 1 20 11.5Z',
  check: 'm5 12 4 4L19 6',
  close: 'm6 6 12 12M18 6 6 18',
  copy: 'M8 8h12v12H8zM4 16V4h12',
  dropdown: 'm6 9 6 6 6-6',
  edit: 'm13 6 5 5M4 20l5-1L20 8a2.1 2.1 0 0 0-3-3L6 16z',
  info: 'M12 11v5m0-8v.02M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z',
  image: 'M4 4h16v16H4zM4 16l5-5 4 4 3-3 4 4M15 8h.01',
  menu: 'M4 6h16M4 12h16M4 18h16',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  modelText: 'M6 3h8l4 4v14H6zM14 3v5h4M9 12h6m-6 4h6',
  refresh: 'M20 11a8 8 0 1 0-2 6m2-11v5h-5',
  search: 'm16 16 4 4M18 11a7 7 0 1 1-14 0 7 7 0 0 1 14 0Z',
  send: 'M12 19V5m-6 6 6-6 6 6',
  settings: 'M12 9a3 3 0 1 0 .01 0ZM19 13l2-1-2-1a7 7 0 0 0-.8-2l.6-2.1-2.1.6a7 7 0 0 0-2-.8L13 4h-2l-1 2.7a7 7 0 0 0-2 .8l-2.1-.6.6 2.1a7 7 0 0 0-.8 2L3 12l2.7 1a7 7 0 0 0 .8 2l-.6 2.1 2.1-.6a7 7 0 0 0 2 .8l1 2.7h2l1.7-2.7a7 7 0 0 0 2-.8l2.1.6-.6-2.1a7 7 0 0 0 .8-2Z',
  sidebar: 'M4 5h16v14H4zM9 5v14',
  sparkles: 'M11 3c0 4.4 2.6 7 7 7-4.4 0-7 2.6-7 7 0-4.4-2.6-7-7-7 4.4 0 7-2.6 7-7Zm7 12c0 1.7 1.3 3 3 3-1.7 0-3 1.3-3 3 0-1.7-1.3-3-3-3 1.7 0 3-1.3 3-3Z',
  stop: 'M7 7h10v10H7z',
  tool: 'M14.8 6.4l-2.1 2.1 2.8 2.8 2.1-2.1 2.7-1.5a6 6 0 0 1-7.8 7.8L6 22l-4-4 6.5-6.5a6 6 0 0 1 7.8-7.8Z',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5m4-5v5',
}

export function Icon({ name, className }: { name: keyof typeof paths; className?: string }) {
  const filled = name === 'stop' || name === 'chatFilled'
  return <svg className={className ? `icon ${className}` : 'icon'} aria-hidden="true" focusable="false"
    width="1em" height="1em" viewBox="0 0 24 24" fill={filled ? 'currentColor' : 'none'}
    stroke="currentColor" strokeWidth={name === 'more' ? 3 : 1.7} strokeLinecap="round" strokeLinejoin="round">
    <path d={paths[name]} />
  </svg>
}
