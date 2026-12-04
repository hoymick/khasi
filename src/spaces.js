// Khasi's official communities about TapeOut and X Layer. Shared by the browser app and the API.
export const SPACES = Object.freeze([
  { slug: 'builders', emoji: '🛠', name: 'TapeOut Builders', hue: 84, about: 'Design circuits, launch processors and get help building on TapeOut. Share your designs and what you learned.' },
  { slug: 'xlayer', emoji: '⚡', name: 'X Layer Hub', hue: 262, about: 'News, apps and chat about X Layer, OKX’s Layer 2 where TapeOut lives. New launches, tools and tips.' },
  { slug: 'sites', emoji: '🌐', name: '.tape Sites', hue: 190, about: 'Show off your onchain website and discover others. Drop your .tape name, e.g. 5.2.12.tape, and Khasi shows a live card.' },
  { slug: 'collectors', emoji: '💎', name: 'Circuit Collectors', hue: 320, about: 'Show the circuits you hold, favourite processors and rare collections. Holders get a verified ⛓ badge.' },
  { slug: 'devs', emoji: '🧩', name: 'DeWEB & TapeSend Devs', hue: 30, about: 'The technical side: TAP specs, TapeKit, the DeWEB hub, onchain messaging and building apps on TapeOut.' },
  { slug: 'newcomers', emoji: '👋', name: 'New to TapeOut', hue: 140, about: 'Ask anything. What is a circuit? How do I get one? What is X Layer? Friendly answers, no question too small.' },
].map(Object.freeze));
export const spaceBySlug = (slug) => SPACES.find((s) => s.slug === slug) || null;
