// A small icon pack for trying the Library in the playground, drawn for Devella (MIT, like the
// repository). Real packs come from `@iconify-json/*` or the user's own SVG folders.

const stroke = (d: string) =>
  `<path fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" d="${d}"/>`;

export const SAMPLE_ICONS = {
  prefix: 'devella-sample',
  info: {
    name: 'Devella sample',
    version: '1.0.0',
    author: { name: 'Devella' },
    license: { title: 'MIT License', spdx: 'MIT' },
  },
  width: 24,
  height: 24,
  icons: {
    house: { body: stroke('M4 11l8-6.5 8 6.5M6 9.5V19h12V9.5M10 19v-5h4v5') },
    star: { body: stroke('M12 4l2.4 5 5.4.6-4 3.7 1.1 5.4L12 16l-4.9 2.7 1.1-5.4-4-3.7 5.4-.6z') },
    heart: {
      body: stroke(
        'M12 19s-7-4.3-7-9.2A3.8 3.8 0 0 1 12 8a3.8 3.8 0 0 1 7 1.8C19 14.7 12 19 12 19z',
      ),
    },
    check: { body: stroke('M5 12.5l4.5 4.5L19 7.5') },
    'arrow-right': { body: stroke('M4.5 12h15M13.5 6l6 6-6 6') },
    user: { body: stroke('M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM5 20a7 7 0 0 1 14 0') },
    folder: {
      body: stroke(
        'M3.5 7.5a2 2 0 0 1 2-2h4l2 2h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z',
      ),
    },
    file: { body: stroke('M6.5 3.5h7l4 4v13h-11zM13.5 3.5v4h4') },
    database: {
      body: stroke(
        'M5 6c0-1.4 3.1-2.5 7-2.5s7 1.1 7 2.5-3.1 2.5-7 2.5S5 7.4 5 6zM5 6v12c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5V6M5 12c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5',
      ),
    },
    cloud: { body: stroke('M7 18.5a4 4 0 0 1-.6-8A5.5 5.5 0 0 1 17 9a4.8 4.8 0 0 1 .5 9.5z') },
    server: { body: stroke('M4.5 4.5h15v6h-15zM4.5 13.5h15v6h-15zM8 7.5h.01M8 16.5h.01') },
    mail: { body: stroke('M3.5 6.5h17v11h-17zM3.5 7l8.5 6.5L20.5 7') },
    lightbulb: {
      body: stroke('M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9V16h7v-2.1A6 6 0 0 0 12 3z'),
    },
    calendar: { body: stroke('M4 6.5h16v13.5H4zM4 10.5h16M8.5 4v4M15.5 4v4') },
    clock: { body: stroke('M12 20.5a8.5 8.5 0 1 0 0-17 8.5 8.5 0 0 0 0 17zM12 7.5V12l3 2') },
    pin: {
      body: stroke(
        'M12 21s6-5.6 6-11a6 6 0 0 0-12 0c0 5.4 6 11 6 11zM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
      ),
    },
  },
  aliases: {
    home: { parent: 'house' },
    favorite: { parent: 'star' },
    love: { parent: 'heart' },
    done: { parent: 'check' },
    'arrow-left': { parent: 'arrow-right', hFlip: true },
    person: { parent: 'user' },
    email: { parent: 'mail' },
    idea: { parent: 'lightbulb' },
    time: { parent: 'clock' },
    location: { parent: 'pin' },
  },
};
