// Données du jeu — personnages, arènes, équilibrage.
// Histoire et légende se mélangent : c'est un jeu, pas un livre d'histoire.
export const CHARACTERS = [
  { id:'soundiata', name:'SOUNDIATA', full:'Soundiata Keïta', empire:'EMPIRE DU MALI', color:0xf5c542,
    special:'FLÈCHE DU LION DE KIRINA', hp:100, speed:3.4, power:1.0, desc:"Fondateur de l'Empire du Mali, le roi-chasseur qui a vaincu Soumaoro à Kirina. Équilibré, son spécial traverse tout l'écran." },
  { id:'fakoli', name:'FAKOLI', full:'Fakoli', empire:'CHASSEUR DU KOMO', color:0xff9d2e,
    special:"SERRES DE L'AIGLE DU KOMO", hp:92, speed:4.1, power:0.92, desc:"Chasseur du Komo aux plumes d'aigle, général de Soundiata. Le plus rapide, il plonge sur l'adversaire." },
  { id:'nana-triban', name:'NANA TRIBAN', full:'Nana Triban', empire:'PRINCESSE DU MANDÉ', color:0x6f7bff,
    special:"DANSE DES LAMES D'INDIGO", hp:90, speed:4.3, power:0.9, desc:"Princesse du Mandé, elle aurait soutiré à Soumaoro le secret de sa puissance. Tourbillon de dagues, très mobile." },
  { id:'soumaoro', name:'SOUMAORO', full:'Soumaoro Kanté', empire:'ROI DE SOSSO', color:0xb45cff,
    special:'BALAFON MAUDIT', hp:104, speed:3.0, power:1.12, desc:"Roi-sorcier de Sosso, maître du balafon magique. Lent mais dévastateur, son onde sonore repousse tout." },
  { id:'sonni-ali', name:'SONNI ALI', full:'Sonni Ali Ber', empire:'EMPIRE SONGHAÏ', color:0x2ec4b6,
    special:'COLÈRE DU NIGER', hp:102, speed:3.3, power:1.05, desc:"Maître du fleuve Niger, conquérant de Tombouctou et Djenné. Sa vague en hippopotame balaie l'arène." },
  { id:'askia-mohammed', name:'ASKIA MOHAMMED', full:'Askia Mohammed', empire:'EMPIRE SONGHAÏ', color:0xffdf8a,
    special:'SABRE DE GAO', hp:100, speed:3.5, power:1.02, desc:"Empereur du Songhaï de 1493 à 1528, fondateur de la dynastie des Askia. Sabre de lumière dorée, très complet." },
  { id:'samory', name:'SAMORY', full:'Samory Touré', empire:'WASSOULOU', color:0xff6b35,
    special:'FEU DU WASSOULOU', hp:98, speed:3.7, power:1.08, desc:"Résistant du Wassoulou, il a tenu tête à la colonisation pendant près de vingt ans. Charge en buffle de flammes." },
  { id:'momo-traore', name:'MOMO TRAORÉ', full:'Momo Traoré', empire:'SIKASSO', color:0xff5a4e,
    special:'LANCE DE SIKASSO', hp:94, speed:3.9, power:0.98, desc:"Guerrière de Sikasso, défenseuse du tata. Sa lance part comme un éclair rouge, rapide et précise." },
];

export const ARENAS = [
  { id:'kirina', name:'KIRINA', sub:'Le Mandé de Soundiata' },
  { id:'gao', name:'GAO', sub:'Capitale des Askias' },
  { id:'sikasso', name:'TATA DE SIKASSO', sub:'Les remparts en banco' },
  { id:'koumbi-saleh', name:'KOUMBI SALEH', sub:'Wagadou légendaire' },
  { id:'tombouctou', name:'TOMBOUCTOU', sub:'La cité des 333 saints' },
  { id:'segou', name:'SÉGOU', sub:'Royaume bambara' },
  { id:'niani', name:'NIANI', sub:'Capitale de Soundiata' },
  { id:'djenne', name:'DJENNÉ', sub:'La grande mosquée en banco' },
];

export const POSES = ['idle','walk','punch','kick','jump','block','hurt','ko'];

const cache = new Map();
export async function loadCharacter(id) {
  if (!cache.has(id)) cache.set(id, (await import(`../assets-data/char-${id}.js`)).default);
  return cache.get(id);
}
export async function loadArena(id) {
  const key = 'arena-' + id;
  if (!cache.has(key)) cache.set(key, (await import(`../assets-data/arena-${id}.js`)).default);
  return cache.get(key);
}
export async function loadPortraits() {
  if (!cache.has('portraits')) cache.set('portraits', (await import('../assets-data/portraits.js')).default);
  return cache.get('portraits');
}
export async function loadArenaThumbs() {
  if (!cache.has('arena-thumbs')) cache.set('arena-thumbs', (await import('../assets-data/arena-thumbs.js')).default);
  return cache.get('arena-thumbs');
}
export async function loadLogo() {
  if (!cache.has('logo')) cache.set('logo', (await import('../assets-data/logo.js')).default);
  return cache.get('logo');
}
