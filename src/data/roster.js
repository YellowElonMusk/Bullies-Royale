// Bullies Royale — roster data shared by character models (characters/bullies.js), the fight director
// and the menu UI. Original characters; no real people, brands, teams or gang/clan emblems.
export const ROSTER = {
  qb: {
    id: 'qb', team: 'USA', country: 'United States', flag: '🇺🇸',
    name: 'Chad "Blindside" Maverick', short: 'BLINDSIDE', archetype: 'Varsity Quarterback',
    height: 1.9, build: 'athletic',
    look: 'Royal-blue varsity football jersey #1 over exaggerated shoulder pads, white football pants, knee pads, cleats, eye-black stripes, frosted-tip swoop hair, smug grin, chin up.',
    colors: { primary: 0x1f4fd6, secondary: 0xffffff, accent: 0xff2a3d, skin: 0xe8b796, hair: 0xf3d27a },
    tagline: 'Peaked in high school. Plans to stay there forever.',
    signatures: ['Trip & Point', 'Locker Stuffer', 'Atomic Wedgie', 'Spike-the-Ball Taunt'],
    stats: { power: 3, speed: 5, dirty: 4, taunt: 5 },
  },
  jock: {
    id: 'jock', team: 'USA', country: 'United States', flag: '🇺🇸',
    name: 'Brick "Tank" Kowalski', short: 'TANK', archetype: 'Linebacker Meathead',
    height: 1.96, build: 'heavy',
    look: 'Crimson letterman jacket with cream leather sleeves and a chenille "H" patch (Hell High Hellhounds), white tank top, backwards cap, buzz cut, thick neck, gym shorts, tube socks, high-top sneakers, chewing gum.',
    colors: { primary: 0xb0101e, secondary: 0xf1e6cf, accent: 0x1f4fd6, skin: 0xd99a78, hair: 0x5a3a22 },
    tagline: 'Has never lost a staring contest. Or read a book.',
    signatures: ['Noogie Lock', 'Wet Willie', 'Locker Slam', 'Swirly Suplex'],
    stats: { power: 5, speed: 2, dirty: 3, taunt: 4 },
  },
  bosozoku: {
    id: 'bosozoku', team: 'JPN', country: 'Japan', flag: '🇯🇵',
    name: 'Ryuji "Yoroshiku" Kuroda', short: 'YOROSHIKU', archetype: 'Bōsōzoku Gang Leader (暴走族)',
    height: 1.78, build: 'lean',
    look: 'Ankle-length white tokkōfuku (特攻服) coat worn open, purple lining, gold kanji embroidery down sleeves and back (天上天下唯我独尊, 喧嘩上等, 夜露死苦), sarashi belly wrap, baggy bontan trousers, giant glossy black regent pompadour, red-and-white hachimaki headband, surgical mask pulled down to the chin, white boots.',
    colors: { primary: 0xf4f1ea, secondary: 0x5a1a8c, accent: 0xd4a24c, skin: 0xe9c09a, hair: 0x0c0c10 },
    tagline: 'Revs an invisible motorcycle before every punch.',
    signatures: ['Engine-Rev Taunt', 'Pompadour Headbutt', 'Midnight Dropkick', 'Wheelie Slam'],
    stats: { power: 3, speed: 4, dirty: 4, taunt: 5 },
  },
  yakuza: {
    id: 'yakuza', team: 'JPN', country: 'Japan', flag: '🇯🇵',
    name: 'Kenji "The Intern" Sato', short: 'THE INTERN', archetype: 'Yakuza Intern (チンピラ)',
    height: 1.8, build: 'athletic',
    look: 'Loud red aloha shirt with gold koi and dragon print worn open over irezumi chest/arm tattoos, white suit trousers, gold chain, tinted aviator sunglasses, punch-perm hair, pointed white loafers, a lanyard ID badge that says INTERN.',
    colors: { primary: 0xc4141f, secondary: 0xf5f2ea, accent: 0xe8b84a, skin: 0xe6bd97, hair: 0x15110f },
    tagline: 'Fetches coffee for the boss. Fetches teeth for everyone else.',
    signatures: ['Bow & Sucker Punch', 'Shakedown (upside-down shake)', 'Pinky Promise Lock', 'Coffee Run Clothesline'],
    stats: { power: 4, speed: 4, dirty: 5, taunt: 3 },
  },
};

export const TEAMS = {
  USA: { name: 'Team USA', short: 'USA', colors: [0x1f4fd6, 0xff2a3d] },
  JPN: { name: 'Team Japan', short: 'JPN', colors: [0xf2f2f2, 0xd0102a] },
};
