// Rebuilds Dori's official-data records from Moonton's hero page and patch note.
// Cross-check: MLBBCore links its base-stat table to the Fandom catalogue;
// all values below match Moonton's live Dori page.
// Sources: https://www.mobilelegends.com/en/hero/42
//          https://www.mobilelegends.com/news/patch-notes (2.2.38, 2026-12-16)
// Cross-check: https://mlbbcore.com/heroes/dori/
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const officialDir = resolve(root, 'docs/data/official');
const placeholder = '/assets/skin-placeholder.svg';
const cast = 'https://akmweb.youngjoygame.com/web/admin/image/1bf58f494b3e8f0faa5a54bf6d38884e.jpg?w=240-390-583a3a';
const skills = [
  {
    id: 'dori-passive', name: 'Merry Mark', is_passive: true,
    description: "Dori's skill damage marks targets for 4.5s. Hitting a marked target with another skill detonates the mark for 215 (+15 per hero level) (+110% Total Magic Power) extra Magic Damage. Each skill cast grants 30% Movement Speed for 1s.",
    icon: placeholder, video: null, cd: null, cost: null, tags: [],
    numbers: { mark_seconds: 4.5, detonation_damage: 215, damage_per_level: 15, magic_power_ratio: 1.1, movement_speed_percent: 30, movement_speed_seconds: 1 },
  },
  {
    id: 'dori-skill-1', name: 'Timid Courage', is_passive: false,
    description: 'Dori gains a 300 (+150% Total Magic Power) shield for 3s, knocks back nearby enemies, and deals 250 (+80% Total Magic Power) Magic Damage.',
    icon: placeholder, video: null, cd: 14, cost: 75, tags: [],
    numbers: { shield: 300, shield_magic_power_ratio: 1.5, shield_seconds: 3, damage: 250, damage_magic_power_ratio: 0.8, cooldown_seconds: 14, mana: 75 },
  },
  {
    id: 'dori-skill-2', name: 'Banner Twirl', is_passive: false,
    description: 'After a short delay, Dori deals 300 (+120% Total Magic Power) Magic Damage to enemies in a ring around her, slowing them by 15% for 1.5s.',
    icon: placeholder, video: null, cd: 3.5, cost: 50, tags: [],
    numbers: { damage: 300, damage_magic_power_ratio: 1.2, slow_percent: 15, slow_seconds: 1.5, cooldown_seconds: 3.5, mana: 50 },
  },
  {
    id: 'dori-skill-3', name: 'Starlit Parade', is_passive: false,
    description: 'After a short delay, Dori deals 360 (+150% Total Magic Power) Magic Damage to enemies in a large ring area, stunning them for 1s.',
    icon: placeholder, video: null, cd: null, cost: null, tags: [],
    numbers: { damage: 360, damage_magic_power_ratio: 1.5, stun_seconds: 1 },
  },
];
const dori = {
  v: 1,
  source: 'Moonton official patch notes, 2.2.38 (2026-12-16): https://www.mobilelegends.com/news/patch-notes; official hero directory: https://play.mobilelegends.com/lore/hero/Dori',
  patch: '2.2.38',
  updated: '2026-12-16',
  released: '2026-12-16',
  store: { available_from: '2026-12-30', battle_points: 32000, diamonds: 599 },
  hero: {
    name: 'Dori', head: cast, head_big: cast, square: cast,
    squarebig: cast, smallmap: placeholder, wallpaper: placeholder,
    hero_id: 134, wallpaper_source: null,
  },
  base_stats: {
    level_1: { hp: 2360, hp_regen: 7.6, mana: 500, mana_regen: 4, physical_attack: 112, physical_defense: 17, magic_defense: 15, attack_speed: 1.00 },
    level_15: { hp: 4460, hp_regen: 11.8, mana: 1900, mana_regen: 6.8, physical_attack: 193, physical_defense: 75, magic_defense: 50, attack_speed: 1.14 },
    fixed: { movement_speed: 245, basic_attack_range: 4.8, attack_speed_ratio: 1.00 },
  },
  stats: { win: null, pick: null, ban: null },
  compat: { metric: 'pp', best: [], worst: [] },
  lore: { short: 'Shepherd of Smiles', long: null },
  meta: {
    offense: 90, durability: 20, ability_effects: 50, difficulty: 10,
    speciality: ['Poke', 'Control'], roadsort: ['Mid Lane'], sort: ['Mage'],
    recommend: null, sorticon: placeholder, roadicon: placeholder,
  },
  skills,
  counters: { assist: { desc: null, heroes: [] }, strong: { desc: null, heroes: [] }, weak: { desc: null, heroes: [] } },
  official_url: 'https://www.mobilelegends.com/news/patch-notes',
  skins: [
    { name: 'Original', name_slug: 'Original', image: placeholder, image_filename: null, released: '2026-12-16', is_original: true },
    { name: 'Seabreeze Whimsy', name_slug: 'Seabreeze-Whimsy', image: placeholder, image_filename: null, released: '2026-12-16', price: 269, launch_price: 51, is_original: false },
  ],
};
const translations = {
  skills: {
    'dori-passive': { description: 'O dano das habilidades de Dori marca os alvos por 4,5 s. Acertar um alvo marcado com outra habilidade detona a marca, causando 215 (+15 por nível de herói) (+110% do Poder Mágico Total) de Dano Mágico extra. Cada conjuração concede 30% de Velocidade de Movimento por 1 s.' },
    'dori-skill-1': { description: 'Dori recebe um escudo de 300 (+150% do Poder Mágico Total) por 3 s, empurra inimigos próximos e causa 250 (+80% do Poder Mágico Total) de Dano Mágico.' },
    'dori-skill-2': { description: 'Após um breve atraso, Dori causa 300 (+120% do Poder Mágico Total) de Dano Mágico em um anel ao redor e reduz a Velocidade de Movimento dos inimigos em 15% por 1,5 s.' },
    'dori-skill-3': { description: 'Após um breve atraso, Dori causa 360 (+150% do Poder Mágico Total) de Dano Mágico em uma grande área circular e atordoa os inimigos por 1 s.' },
  },
  counters: {},
  lore: { short: 'Shepherd of Smiles', long: null },
};

const indexPath = resolve(officialDir, 'index.json');
const index = JSON.parse(await readFile(indexPath, 'utf8'));
index.heroes = (index.heroes || []).filter((hero) => hero.slug !== 'dori');
index.heroes.push({
  slug: 'dori', name: 'Dori', hero_id: 134, head: cast,
  square: cast, wallpaper: placeholder, roles: ['Mage'], lanes: ['Mid Lane'],
  speciality: ['Poke', 'Control'], num_skills: skills.length, num_skins: dori.skins.length,
});
index.heroes.sort((a, b) => a.name.localeCompare(b.name, 'en'));
index.total = index.heroes.length;
index.updated = '2026-12-16';
index.hero_stats_updated = '2026-10-08';

await writeFile(resolve(officialDir, 'dori.json'), `${JSON.stringify(dori)}\n`);
await writeFile(resolve(officialDir, 'pt', 'dori.json'), `${JSON.stringify(translations)}\n`);
await writeFile(indexPath, `${JSON.stringify(index)}\n`);
console.log('Exportados Dori, dori.pt e índice. Fonte: notas oficiais 2.2.38.');
