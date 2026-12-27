/**
 * Minimal, consistent inline SVG icon set (24x24 viewBox, 1.75px stroke).
 * Zero emojis as UI icons; every decorative icon sets aria-hidden="true".
 */

function svg(body: string, size = 18, extraClass = ""): string {
  const cls = extraClass ? ` class="ico ${extraClass}"` : ` class="ico"`;
  return `<svg${cls} width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
}

export const icons = {
  brand: (size = 22) =>
    `<svg class="brand-mark" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="2.5" y="2.5" width="19" height="19" rx="5.5" stroke="currentColor" stroke-width="1.75"/><path d="M7.5 9.5h9M7.5 14.5h5.5" stroke="currentColor" stroke-width="1.85" stroke-linecap="round"/><circle cx="16.25" cy="14.5" r="1.35" fill="currentColor"/></svg>`,
  calendar: (size = 18) =>
    svg(
      `<rect x="3" y="4.5" width="18" height="16.5" rx="2.5"/><path d="M16 2.5v4M8 2.5v4M3 9.5h18"/>`,
      size,
    ),
  checkSquare: (size = 18) =>
    svg(
      `<rect x="3.5" y="3.5" width="17" height="17" rx="3"/><path d="m8.5 12.2 2.4 2.4 4.8-5.2"/>`,
      size,
    ),
  bookOpen: (size = 18) =>
    svg(
      `<path d="M2.5 5.5A2.5 2.5 0 0 1 5 3h5.5A2.5 2.5 0 0 1 13 5.5V20a2 2 0 0 0-2-2H5a2.5 2.5 0 0 0-2.5 2.5z"/><path d="M21.5 5.5A2.5 2.5 0 0 0 19 3h-5.5A2.5 2.5 0 0 0 11 5.5V20a2 2 0 0 1 2-2h6a2.5 2.5 0 0 1 2.5 2.5z"/>`,
      size,
    ),
  inbox: (size = 18) =>
    svg(
      `<path d="M3.5 13h4.2l1.6 2.5h5.4l1.6-2.5h4.2"/><path d="M5.4 5.2 3.5 13v5.5a2 2 0 0 0 2 2h13a2 2 0 0 0 2-2V13l-1.9-7.8A2 2 0 0 0 16.7 3.7H7.3a2 2 0 0 0-1.9 1.5z"/>`,
      size,
    ),
  plus: (size = 16) => svg(`<path d="M12 5v14M5 12h14"/>`, size),
  check: (size = 15) => svg(`<path d="m5 12.5 4.5 4.5L19 7.5"/>`, size),
  x: (size = 16) => svg(`<path d="M18 6 6 18M6 6l12 12"/>`, size),
  trash: (size = 15) =>
    svg(
      `<path d="M3.5 6h17M8.5 6V4.5a1.5 1.5 0 0 1 1.5-1.5h4a1.5 1.5 0 0 1 1.5 1.5V6M6.5 6l.9 13.2a1.8 1.8 0 0 0 1.8 1.8h5.6a1.8 1.8 0 0 0 1.8-1.8L17.5 6"/>`,
      size,
    ),
  edit: (size = 15) =>
    svg(
      `<path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7.5 18.5l-4 1 1-4z"/>`,
      size,
    ),
  chevronLeft: (size = 16) => svg(`<path d="m14.5 6-6 6 6 6"/>`, size),
  chevronRight: (size = 16) => svg(`<path d="m9.5 6 6 6-6 6"/>`, size),
  chevronDown: (size = 15) => svg(`<path d="m6 9.5 6 6 6-6"/>`, size),
  search: (size = 16) =>
    svg(`<circle cx="11" cy="11" r="7"/><path d="m20 20-3.8-3.8"/>`, size),
  refresh: (size = 16) =>
    svg(
      `<path d="M20 11a8 8 0 0 0-14.9-3M4 4v4h4"/><path d="M4 13a8 8 0 0 0 14.9 3M20 20v-4h-4"/>`,
      size,
    ),
  cloud: (size = 16) =>
    svg(
      `<path d="M17.5 19H7a4.5 4.5 0 0 1-.4-9A6 6 0 0 1 18.2 8.2 4 4 0 0 1 17.5 19z"/>`,
      size,
    ),
  bell: (size = 16) =>
    svg(
      `<path d="M18 8.5a6 6 0 1 0-12 0c0 6-2.5 7.5-2.5 7.5h17S18 14.5 18 8.5"/><path d="M10.3 20a2 2 0 0 0 3.4 0"/>`,
      size,
    ),
  clock: (size = 14) =>
    svg(`<circle cx="12" cy="12" r="9"/><path d="M12 7.5v5l3 1.8"/>`, size),
  externalLink: (size = 14) =>
    svg(
      `<path d="M14 4h6v6M10 14 20 4"/><path d="M18 13v6a1.5 1.5 0 0 1-1.5 1.5H5.5A1.5 1.5 0 0 1 4 19.5V8.5A1.5 1.5 0 0 1 5.5 7H11"/>`,
      size,
    ),
  sun: (size = 16) =>
    svg(
      `<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2.5 12h2M19.5 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>`,
      size,
    ),
  moon: (size = 16) =>
    svg(`<path d="M20.5 14.5A8.5 8.5 0 1 1 9.5 3.5a6.8 6.8 0 0 0 11 11z"/>`, size),
  logOut: (size = 16) =>
    svg(
      `<path d="M9 20H5.5A1.5 1.5 0 0 1 4 18.5v-13A1.5 1.5 0 0 1 5.5 4H9"/><path d="M16 16.5 20.5 12 16 7.5M20.5 12H9"/>`,
      size,
    ),
  folder: (size = 16) =>
    svg(
      `<path d="M3.5 6.5A2 2 0 0 1 5.5 4.5h4l2 2h7a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"/>`,
      size,
    ),
  link: (size = 15) =>
    svg(
      `<path d="M10 13.5a4.5 4.5 0 0 0 6.4 0l2.1-2.1a4.5 4.5 0 0 0-6.4-6.4L10.8 6.3"/><path d="M14 10.5a4.5 4.5 0 0 0-6.4 0l-2.1 2.1a4.5 4.5 0 0 0 6.4 6.4l1.3-1.3"/>`,
      size,
    ),
  alert: (size = 16) =>
    svg(
      `<path d="M10.3 3.9 2.4 17.6A1.8 1.8 0 0 0 4 20.3h16a1.8 1.8 0 0 0 1.6-2.7L13.7 3.9a1.9 1.9 0 0 0-3.4 0z"/><path d="M12 9.5v4.5M12 17h.01"/>`,
      size,
    ),
  sliders: (size = 16) =>
    svg(
      `<path d="M4 6h16M4 12h16M4 18h16"/><circle cx="9" cy="6" r="2" fill="var(--surface)"/><circle cx="15" cy="12" r="2" fill="var(--surface)"/><circle cx="10" cy="18" r="2" fill="var(--surface)"/>`,
      size,
    ),
} as const;
