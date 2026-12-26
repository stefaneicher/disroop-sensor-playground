/** Invented clubs and players. */
export type Role = 'G' | 'D' | 'M' | 'S';
export interface PlayerInfo {
  num: number;
  name: string;
  role: Role;
  /** Place in the formation: -1 own goal .. 1 other goal, -1 .. 1 across. */
  u: number;
  v: number;
  skin: number;
  hair: number;
  /** 0 short, 1 very short, 2 tied back, 3 curly, 4 bald */
  cut: number;
}
export interface Club {
  id: string;
  name: string;
  short: string;
  shirt: string;
  trim: string;
  shorts: string;
  socks: string;
  number: string;
  keeper: string;
  /** 0.8 .. 1.15 */
  skill: number;
  stripes?: boolean;
  squad: PlayerInfo[];
}

const PLACES: [Role, number, number][] = [['G', -0.95, 0], ['D', -0.62, -0.4], ['D', -0.62, 0.4], ['M', -0.2, -0.65], ['M', -0.3, 0], ['M', -0.2, 0.65], ['S', 0.22, 0]];
const NUMS = [1, 4, 5, 7, 8, 11, 9];
const SKINS = [0xf1c9a5, 0xe0b48a, 0xc68863, 0x8d5a3b, 0xf1c9a5, 0xe0b48a, 0x5b3a26];
const HAIR = [0x2a1a10, 0x6b4423, 0x14100d, 0x14100d, 0xb98a4a, 0x3a2414, 0x14100d];
const squad = (names: string, shift: number): PlayerInfo[] =>
  names.split(' ').map((name, i) => {
    const k = (i * 3 + shift) % 7;
    const [role, u, v] = PLACES[i]!;
    return { num: NUMS[i]!, name, role, u, v, skin: SKINS[k]!, hair: HAIR[(k + shift) % 7]!, cut: (i * 2 + shift) % 5 };
  });

export const CLUBS: Club[] = [
  { id: 'bergsee', name: 'FC Bergsee', short: 'BER', shirt: '#c81e2b', trim: '#ffffff', shorts: '#f4f4f5', socks: '#c81e2b', number: '#ffffff', keeper: '#e7c21a', skill: 1, squad: squad('Zgraggen Amrein Lüthi Okafor Brunner Demir Kälin', 0) },
  { id: 'gletscher', name: 'SC Gletscher', short: 'GLE', shirt: '#7cc4ee', trim: '#0d2340', shorts: '#16305a', socks: '#7cc4ee', number: '#0d2340', keeper: '#2f9e62', skill: 0.86, squad: squad('Furrer Bieri Nsala Wyss Rossi Aebi Kunz', 2) },
  { id: 'tannwald', name: 'FC Tannwald', short: 'TAN', shirt: '#1c6b38', trim: '#f4f4f5', shorts: '#111827', socks: '#1c6b38', number: '#ffffff', keeper: '#ee7f1b', skill: 0.98, stripes: true, squad: squad('Hofer Schmid Traoré Gerber Petrović Moser Baumann', 4) },
  { id: 'blitz', name: 'Blitz United', short: 'BLI', shirt: '#f2c80f', trim: '#111827', shorts: '#111827', socks: '#111827', number: '#111827', keeper: '#7e3fa8', skill: 1.1, squad: squad('Steiner Camara Vogt Silva Marti Egli Diallo', 5) },
];
export const club = (id: string): Club => CLUBS.find((c) => c.id === id)!;
