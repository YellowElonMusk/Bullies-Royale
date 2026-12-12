// Bullies Royale — roster data shared by character models (characters/bullies.js), the fight director
// and the menu UI. Original characters; no real people, brands, teams or gang/clan emblems.
// qb and bosozoku follow the user's design sheets (refs/user/, local only); jock and yakuza are our own designs.
// Never copy third-party game branding from the sheets (logos, school names, mascots, character names).
export const ROSTER = {
  qb: {
    id: 'qb', team: 'USA', country: 'United States', flag: '🇺🇸',
    name: 'Chad "Blindside" Maverick', short: 'BLINDSIDE', archetype: 'Varsity Quarterback',
    height: 1.9, build: 'athletic',
    look: 'USER DESIGN SHEET (refs/user/qb-sheet.jpg): navy wool varsity jacket with cream leather sleeves, navy/cream striped rib collar, cuffs and hem, chenille cream "H" patch on the left chest, arched "HELLHOUNDS" lettering + a snarling hellhound head on the back; navy football jersey with a big cream "12" underneath; dirty cream football pants ending just below the knee with thigh and knee pad bulges, dark belt; white crew socks with two navy bands; chunky white trainers; swept-back wavy dirty-blond hair, square jaw, freckles, a scuff on the cheekbone, chin up, smug half-lidded stare. Props: navy helmet with a cream "H", a football.',
    colors: { primary: 0x1b2a4a, secondary: 0xe6dcc2, accent: 0xf2efe6, skin: 0xe2ad8c, hair: 0xc99a52 },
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
    look: 'USER DESIGN SHEET (refs/user/bosozoku-sheet.jpg): black satin sukajan-style varsity jacket with cream sleeves and red/black/cream striped rib trim, gold embroidered dragons climbing both front panels; on the back big gold kanji 暴走族 above a red sun disc over gold waves (NO rising-sun rays — that flag is offensive to many players); white ribbed tank top; black belt with a silver wallet chain; very wide black trousers (bontan cut) breaking over chunky white sneakers; messy spiky bleached-blond hair (dark roots), black sunglasses pushed up on the head, small hoop earrings, a plaster on the cheek, a cigarette at the corner of the mouth with a faint ember, chin raised, bored-dangerous stare.',
    colors: { primary: 0x121216, secondary: 0xe4d8bf, accent: 0xd4a24c, red: 0xb3121e, skin: 0xe6bb93, hair: 0xe6c47e },
    tagline: 'Revs an invisible motorcycle before every punch.',
    signatures: ['Engine-Rev Taunt', 'Peroxide Headbutt', 'Midnight Dropkick', 'Wheelie Slam'],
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
