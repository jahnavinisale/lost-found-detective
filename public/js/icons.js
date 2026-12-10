const ICON_PATHS = {
  shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
  search: '<circle cx="11" cy="11" r="7"/><line x1="16.65" y1="16.65" x2="21" y2="21"/>',
  bell: '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/>',
  menu: '<line x1="4" y1="7" x2="20" y2="7"/><line x1="4" y1="12" x2="20" y2="12"/><line x1="4" y1="17" x2="20" y2="17"/>',
  close: '<line x1="6" y1="6" x2="18" y2="18"/><line x1="18" y1="6" x2="6" y2="18"/>',
  key: '<circle cx="7.5" cy="15.5" r="3.5"/><path d="M10.5 13L20 3.5"/><path d="M16 7.5l2.5 2.5"/><path d="M18.5 5l2 2"/>',
  wallet: '<rect x="3" y="6" width="18" height="13" rx="2"/><path d="M16 12h5"/><circle cx="17" cy="12" r="1"/>',
  phone: '<rect x="7" y="2" width="10" height="20" rx="2"/><line x1="11" y1="18" x2="13" y2="18"/>',
  bag: '<path d="M6 7h12l1 13H5L6 7z"/><path d="M9 7V5a3 3 0 0 1 6 0v2"/>',
  idCard: '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="8.5" cy="11.5" r="2"/><line x1="13" y1="10" x2="18" y2="10"/><line x1="13" y1="14" x2="17" y2="14"/>',
  pill: '<rect x="4" y="8" width="16" height="8" rx="4" transform="rotate(-35 12 12)"/><line x1="9.5" y1="9.5" x2="14.5" y2="14.5"/>',
  pin: '<path d="M12 21s-6-5.3-6-10a6 6 0 1 1 12 0c0 4.7-6 10-6 10z"/><circle cx="12" cy="11" r="2.2"/>',
  clock: '<circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15.5 14"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M5 20a7 7 0 0 1 14 0"/>',
  tag: '<path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"/><circle cx="7" cy="7" r="1.2"/>',
  lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  mic: '<rect x="9" y="2" width="6" height="11" rx="3"/><path d="M5 10a7 7 0 0 0 14 0"/><line x1="12" y1="17" x2="12" y2="21"/>',
  stop: '<rect x="6" y="6" width="12" height="12" rx="2"/>',
  alert: '<path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><circle cx="12" cy="17" r="0.8"/>',
  check: '<polyline points="20 6 9 17 4 12"/>',
  upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/>',
  clipboard: '<rect x="6" y="4" width="12" height="16" rx="2"/><path d="M9 4.5h6"/><line x1="9" y1="10" x2="15" y2="10"/><line x1="9" y1="14" x2="14" y2="14"/>',
  activity: '<polyline points="22 12 18 12 15 20 9 4 6 12 2 12"/>',
  sparkles: '<path d="M12 3l1.8 4.2L18 9l-4.2 1.8L12 15l-1.8-4.2L6 9l4.2-1.8L12 3z"/><path d="M19 16l.9 2.1L22 19l-2.1.9L19 22l-.9-2.1L16 19l2.1-.9L19 16z"/>',
  trophy: '<path d="M8 21h8"/><path d="M12 17v4"/><path d="M7 4h10v5a5 5 0 0 1-10 0V4z"/><path d="M7 6H4v2a3 3 0 0 0 3 3"/><path d="M17 6h3v2a3 3 0 0 1-3 3"/>',
};

/** Renders the original magnifying-glass-and-location-pin SVG logo. */
export function brandLogoSvg(className = 'brand-logo-svg') {
  return `<svg class="${className}" viewBox="0 0 64 64" fill="none" aria-hidden="true">
    <circle cx="27" cy="27" r="16" fill="#EFF6FF" stroke="#0F172A" stroke-width="4.2"/>
    <path d="M16.5 22a11.5 11.5 0 0 1 11-7.2" stroke="#93C5FD" stroke-width="2.2" stroke-linecap="round"/>
    <line x1="39" y1="39" x2="53" y2="53" stroke="#0F172A" stroke-width="5.2" stroke-linecap="round"/>
    <line x1="42" y1="42" x2="51" y2="51" stroke="#2563EB" stroke-width="2" stroke-linecap="round"/>
    <path d="M27 16.5c-4.2 0-7.5 3.2-7.5 7.3 0 5.3 7.5 12.7 7.5 12.7s7.5-7.4 7.5-12.7c0-4.1-3.3-7.3-7.5-7.3z" fill="#2563EB" stroke="#FFFFFF" stroke-width="1.3" stroke-linejoin="round"/>
    <circle cx="27" cy="23.8" r="2.6" fill="#FFFFFF"/>
  </svg>`;
}

/** Renders a named inline SVG icon from the unified icon set. */
export function iconSvg(name, className = 'icon') {
  if (name === 'brandLogo') return brandLogoSvg(className);
  const body = ICON_PATHS[name] || ICON_PATHS.clipboard;
  return `<svg class="${className}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
}

/** Hydrates all `[data-icon]` placeholder elements under a root node. */
export function hydrateSvgIcons(root = document) {
  root.querySelectorAll('[data-icon]').forEach((el) => {
    const name = el.dataset.icon;
    const cls = el.dataset.iconClass || 'icon';
    el.innerHTML = iconSvg(name, cls);
  });
}
