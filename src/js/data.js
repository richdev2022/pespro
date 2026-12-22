/* ============================================================
   PRO FOOTBALL 2026 — data.js
   Teams, kits, formations, squad generation. Pure JS, no deps.
   ============================================================ */
'use strict';

/* ---------- seeded RNG ---------- */
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ---------- formations (x: -1 own goal → +1 opponent goal, y: -1 left → +1 right) ---------- */
const FORMATIONS = {
  '4-3-3': [[-0.92, 0], [-0.62, -0.72], [-0.70, -0.26], [-0.70, 0.26], [-0.62, 0.72],
            [-0.28, 0], [-0.16, -0.42], [-0.16, 0.42],
            [0.36, -0.76], [0.48, 0], [0.36, 0.76]],
  '4-4-2': [[-0.92, 0], [-0.62, -0.72], [-0.70, -0.26], [-0.70, 0.26], [-0.62, 0.72],
            [-0.12, -0.74], [-0.22, -0.24], [-0.22, 0.24], [-0.12, 0.74],
            [0.44, -0.22], [0.44, 0.22]],
  '3-5-2': [[-0.92, 0], [-0.70, -0.40], [-0.74, 0], [-0.70, 0.40],
            [-0.24, -0.85], [-0.16, -0.30], [-0.34, 0], [-0.16, 0.30], [-0.24, 0.85],
            [0.44, -0.22], [0.44, 0.22]],
  '4-2-3-1': [[-0.92, 0], [-0.62, -0.72], [-0.70, -0.26], [-0.70, 0.26], [-0.62, 0.72],
            [-0.34, -0.22], [-0.34, 0.22],
            [0.04, -0.66], [0.04, 0], [0.04, 0.66], [0.48, 0]],
};
const FORMATION_NAMES = Object.keys(FORMATIONS);

/* ---------- 24 clubs (fully fictional names) ---------- */
const TEAMS = [
  { id: 0,  name: 'Thames United',      short: 'THA', country: 'ENG', kit: '#e02b2b', kit2: '#ffffff', shorts: '#ffffff', rating: 90, form: '4-3-3' },
  { id: 1,  name: 'Real Cielo',         short: 'CIE', country: 'ESP', kit: '#f4f4f4', kit2: '#c9a227', shorts: '#f4f4f4', rating: 91, form: '4-3-3' },
  { id: 2,  name: 'AC Vespro',          short: 'VES', country: 'ITA', kit: '#ffd23f', kit2: '#111111', shorts: '#111111', rating: 89, form: '3-5-2' },
  { id: 3,  name: 'FC Alpenland',       short: 'ALP', country: 'GER', kit: '#d3141e', kit2: '#ffffff', shorts: '#d3141e', rating: 88, form: '4-2-3-1' },
  { id: 4,  name: 'Paris Étoile',       short: 'ETO', country: 'FRA', kit: '#14245c', kit2: '#d3141e', shorts: '#14245c', rating: 88, form: '4-3-3' },
  { id: 5,  name: 'Atlético Costa',     short: 'ACO', country: 'ESP', kit: '#e02b2b', kit2: '#ffffff', shorts: '#14245c', rating: 85, form: '4-4-2' },
  { id: 6,  name: 'Rio Atlântico',      short: 'RAT', country: 'BRA', kit: '#ffd23f', kit2: '#1c6b3c', shorts: '#1c4f8f', rating: 85, form: '4-3-3' },
  { id: 7,  name: 'FC Noordzee',        short: 'NOO', country: 'NED', kit: '#f57c00', kit2: '#111111', shorts: '#111111', rating: 84, form: '3-5-2' },
  { id: 8,  name: 'Barrio Sur CA',      short: 'BSU', country: 'ARG', kit: '#14245c', kit2: '#c9a227', shorts: '#111111', rating: 84, form: '4-4-2' },
  { id: 9,  name: 'AC Lombardia',       short: 'LOM', country: 'ITA', kit: '#6caee3', kit2: '#111111', shorts: '#ffffff', rating: 83, form: '4-3-3' },
  { id: 10, name: 'Westfalen SV',       short: 'WES', country: 'GER', kit: '#ffd23f', kit2: '#111111', shorts: '#111111', rating: 83, form: '4-2-3-1' },
  { id: 11, name: 'São Paulo Aurora',   short: 'AUR', country: 'BRA', kit: '#f4f4f4', kit2: '#e02b2b', shorts: '#f4f4f4', rating: 81, form: '4-2-3-1' },
  { id: 12, name: 'FC Atlântico',       short: 'ATL', country: 'POR', kit: '#1c4f8f', kit2: '#ffffff', shorts: '#1c4f8f', rating: 82, form: '4-3-3' },
  { id: 13, name: 'Buenos Aires Plata', short: 'PLA', country: 'ARG', kit: '#7ec8e3', kit2: '#ffffff', shorts: '#14245c', rating: 82, form: '4-4-2' },
  { id: 14, name: 'Northgate FC',       short: 'NGT', country: 'ENG', kit: '#7a1f3d', kit2: '#9ecfe8', shorts: '#f4f4f4', rating: 80, form: '4-4-2' },
  { id: 15, name: 'SC Tagus',           short: 'TAG', country: 'POR', kit: '#1c6b3c', kit2: '#e02b2b', shorts: '#1c6b3c', rating: 80, form: '4-3-3' },
  { id: 16, name: 'FC Rotterdam Haven', short: 'HAV', country: 'NED', kit: '#e02b2b', kit2: '#ffffff', shorts: '#e02b2b', rating: 79, form: '4-3-3' },
  { id: 17, name: 'Bosphorus SK',       short: 'BOS', country: 'TUR', kit: '#e02b2b', kit2: '#f4f4f4', shorts: '#111111', rating: 79, form: '4-4-2' },
  { id: 18, name: 'Highland Glen FC',   short: 'GLE', country: 'SCO', kit: '#14245c', kit2: '#f4f4f4', shorts: '#14245c', rating: 78, form: '3-5-2' },
  { id: 19, name: 'Tokyo Sakura FC',    short: 'SAK', country: 'JPN', kit: '#f2a0c0', kit2: '#111111', shorts: '#f4f4f4', rating: 77, form: '4-2-3-1' },
  { id: 20, name: 'Ironside FC',        short: 'IRO', country: 'ENG', kit: '#1c4f8f', kit2: '#c9a227', shorts: '#f4f4f4', rating: 76, form: '4-3-3' },
  { id: 21, name: 'New York Metros',    short: 'MET', country: 'USA', kit: '#f57c00', kit2: '#14245c', shorts: '#f4f4f4', rating: 76, form: '4-3-3' },
  { id: 22, name: 'Andes United',       short: 'AND', country: 'CHI', kit: '#d3141e', kit2: '#1c4f8f', shorts: '#1c4f8f', rating: 75, form: '4-4-2' },
  { id: 23, name: 'Cape Storm FC',      short: 'CAP', country: 'RSA', kit: '#1c6b3c', kit2: '#ffd23f', shorts: '#111111', rating: 74, form: '4-4-2' },
];

/* ---------- name pools per country ---------- */
const NAME_POOLS = {
  ENG: { f: ['Jack', 'Harry', 'Oliver', 'Charlie', 'George', 'Noah', 'Leo', 'Oscar', 'Archie', 'Theo', 'Dylan', 'Mason', 'Kyle', 'Ryan', 'Jordan', 'Marcus', 'Finlay', 'Cole'],
         l: ['Whitmore', 'Ashford', 'Bennett', 'Caldwell', 'Drayton', 'Ellison', 'Foxton', 'Granger', 'Hartley', 'Ingham', 'Jessop', 'Kingsley', 'Lockwood', 'Mercer', 'Norwood', 'Oakley', 'Prescott', 'Radcliffe', 'Shaw', 'Trenchard'] },
  ESP: { f: ['Álvaro', 'Sergio', 'Pablo', 'Iker', 'Mateo', 'Diego', 'Javier', 'Adrián', 'Rubén', 'Hugo', 'Marco', 'Nico', 'Raúl', 'Iñaki', 'Unai', 'Dani'],
         l: ['Ferrán', 'Vidal', 'Salazar', 'Molina', 'Rueda', 'Castaño', 'Delgado', 'Espinal', 'Fuentes', 'Guzmán', 'Herrera', 'Ibarra', 'Lozano', 'Márquez', 'Ovejero', 'Peralta', 'Quintero', 'Serrano'] },
  ITA: { f: ['Lorenzo', 'Francesco', 'Alessandro', 'Matteo', 'Andrea', 'Davide', 'Nicolo', 'Gabriele', 'Riccardo', 'Tommaso', 'Edoardo', 'Giacomo', 'Federico', 'Simone', 'Pietro', 'Luca'],
         l: ['Bruni', 'Carbone', 'D\’Amico', 'Esposito', 'Fabbri', 'Gentile', 'Iannone', 'Leone', 'Marchetti', 'Neri', 'Orsini', 'Palumbo', 'Quaglia', 'Ricci', 'Sabatini', 'Tosi', 'Venturi', 'Zanetti'] },
  GER: { f: ['Lukas', 'Jonas', 'Finn', 'Leon', 'Noah', 'Ben', 'Elias', 'Paul', 'Maximilian', 'Felix', 'Niklas', 'Tim', 'Jan', 'Moritz', 'Til', 'Erik'],
         l: ['Brandt', 'Dietrich', 'Ehlers', 'Fricke', 'Gerber', 'Hoffmann', 'Junker', 'Kessler', 'Lindner', 'Moser', 'Neumann', 'Ostermann', 'Pieper', 'Reuter', 'Schuster', 'Thiel', 'Vogel', 'Wenzel'] },
  FRA: { f: ['Lucas', 'Hugo', 'Léo', 'Enzo', 'Nathan', 'Théo', 'Mathis', 'Rayan', 'Aurélien', 'Baptiste', 'Corentin', 'Damien', 'Florian', 'Gaëtan', 'Jules', 'Maxime'],
         l: ['Beaufort', 'Charpentier', 'Delacroix', 'Fournier', 'Garnier', 'Herbin', 'Joubert', 'Lefèvre', 'Marchand', 'Noirot', 'Perrin', 'Rousseau', 'Schofield', 'Thibault', 'Vasseur', 'Aubert'] },
  POR: { f: ['João', 'Tiago', 'Rodrigo', 'Afonso', 'Duarte', 'Gonçalo', 'Martim', 'Rafael', 'Francisco', 'Tomás', 'Vasco', 'Nuno', 'Pedro', 'Diogo', 'Rui', 'Henrique'],
         l: ['Almeida', 'Barros', 'Carvalho', 'Dutra', 'Esteves', 'Figueira', 'Guimarães', 'Lourenço', 'Macedo', 'Neves', 'Oliveira', 'Pacheco', 'Rebelo', 'Sousa', 'Teixeira', 'Valente'] },
  BRA: { f: ['Gabriel', 'Lucas', 'Matheus', 'Pedro', 'Rafael', 'Bruno', 'Caio', 'Diego', 'Éder', 'Felipe', 'Igor', 'Jonas', 'Leandro', 'Murilo', 'Otávio', 'Vinícius'],
         l: ['Andrade', 'Barbosa', 'Cardoso', 'Duarte', 'Fonseca', 'Guimarães', 'Lacerda', 'Moraes', 'Nogueira', 'Oliveira', 'Peixoto', 'Queiroz', 'Ribeiro', 'Sampaio', 'Teixeira', 'Vasconcelos'] },
  ARG: { f: ['Tomás', 'Santiago', 'Joaquín', 'Facundo', 'Nicolás', 'Lautaro', 'Agustín', 'Franco', 'Thiago', 'Valentín', 'Bruno', 'Emiliano', 'Gonzalo', 'Matías', 'Ramiro', 'Cristian'],
         l: ['Acosta', 'Bustos', 'Cáceres', 'Domínguez', 'Ferreyra', 'Gauna', 'Ibarra', 'Juárez', 'Ledesma', 'Mansilla', 'Ortega', 'Paredes', 'Quinteros', 'Rojas', 'Sosa', 'Villalba'] },
  NED: { f: ['Daan', 'Sem', 'Luuk', 'Bram', 'Jesse', 'Ruben', 'Timo', 'Niels', 'Sven', 'Joris', 'Wouter', 'Koen', 'Thijs', 'Rens', 'Milan', 'Finn'],
         l: ['Bakker', 'Brouwer', 'Dekker', 'Dijkstra', 'Groen', 'Hendriks', 'Jansen', 'Kuiper', 'Meijer', 'Mulder', 'Post', 'Rietveld', 'Smits', 'Timmermans', 'Vos', 'de Groot'] },
  SCO: { f: ['Callum', 'Ewan', 'Fraser', 'Harris', 'Innes', 'Lachlan', 'Murray', 'Rory', 'Struan', 'Angus', 'Duncan', 'Iain', 'Keir', 'Blair', 'Cammy', 'Fergus'],
         l: ['Buchanan', 'Chisholm', 'Drummond', 'Erskine', 'Fleming', 'Grierson', 'Hay', 'Kinnaird', 'Livingstone', 'MacAulay', 'Napier', 'Ogilvie', 'Preston', 'Rennie', 'Soutar', 'Wemyss'] },
  TUR: { f: ['Emre', 'Burak', 'Arda', 'Kerem', 'Yusuf', 'Onur', 'Serkan', 'Hakan', 'Berat', 'Cengiz', 'Dogukan', 'Efe', 'Furkan', 'Ilkay', 'Mert', 'Tarik'],
         l: ['Aydın', 'Çelik', 'Demir', 'Erdem', 'Güneş', 'Kaya', 'Koç', 'Öztürk', 'Şahin', 'Yıldırım', 'Aksu', 'Bozkurt', 'Doğan', 'Eren', 'Kurt', 'Polat'] },
  JPN: { f: ['Haruto', 'Yuto', 'Sota', 'Ren', 'Kaito', 'Riku', 'Sora', 'Daiki', 'Kenta', 'Yamato', 'Ryo', 'Takumi', 'Kazuki', 'Shun', 'Aoi', 'Hayato'],
         l: ['Tanaka', 'Watanabe', 'Kobayashi', 'Yamamoto', 'Nakamura', 'Ito', 'Hayashi', 'Okada', 'Shimizu', 'Fujita', 'Morita', 'Ono', 'Sakai', 'Kudo', 'Hasegawa', 'Maeda'] },
  USA: { f: ['Tyler', 'Brandon', 'Justin', 'Austin', 'Cody', 'Devin', 'Ethan', 'Jared', 'Logan', 'Miles', 'Parker', 'Reid', 'Shane', 'Trevor', 'Chase', 'Grant'],
         l: ['Ackerman', 'Bishop', 'Calloway', 'Dawson', 'Ellison', 'Freeman', 'Griffin', 'Holloway', 'Jefferson', 'Keller', 'Lawson', 'McAllister', 'Nixon', 'Osborne', 'Pruitt', 'Sutton'] },
  RSA: { f: ['Sipho', 'Thabo', 'Lerato', 'Kagiso', 'Bongani', 'Tebogo', 'Sibusiso', 'Themba', 'Lindiwe', 'Musa', 'Neo', 'Pieter', 'Riaan', 'Tumelo', 'Sanele', 'Anele'],
         l: ['Nkosi', 'Mahlangu', 'Dlamini', 'Zulu', 'Molefe', 'Botha', 'Van Wyk', 'Ndlovu', 'Mokoena', 'Pretorius', 'Khumalo', 'Naidoo', 'Adams', 'Jacobs', 'Mabaso', 'Sithole'] },
  CHI: { f: ['Matías', 'Cristóbal', 'Benjamín', 'Vicente', 'Sebastián', 'Antonio', 'Diego', 'Felipe', 'Ignacio', 'Joaquín', 'Maximiliano', 'Nicolás', 'Tomás', 'Agustín', 'Esteban', 'Rodrigo'],
         l: ['Aravena', 'Bastidas', 'Carrasco', 'Díaz', 'Fuentes', 'Gajardo', 'Henríquez', 'Jiménez', 'Labbé', 'Mendoza', 'Navarro', 'Orellana', 'Pizarro', 'Riquelme', 'Tapia', 'Valenzuela'] },
};

/* ---------- squad generation ---------- */
function genSquad(team) {
  const rng = mulberry32(team.id * 7919 + 41);
  const pool = NAME_POOLS[team.country] || NAME_POOLS.ENG;
  const firsts = pool.f.slice(), lasts = pool.l.slice();
  const r = () => rng();
  const pick = (arr) => arr.splice(Math.floor(r() * arr.length), 1)[0];
  const slots = ['GK', 'GK', 'DF', 'DF', 'DF', 'DF', 'DF', 'DF', 'MF', 'MF', 'MF', 'MF', 'MF', 'MF', 'FW', 'FW', 'FW', 'FW'];
  const base = team.rating;
  const squad = [];
  for (let i = 0; i < slots.length; i++) {
    const pos = slots[i];
    const fname = pick(firsts), lname = pick(lasts);
    let rating = Math.round(base + (r() * 8 - 4));
    if (pos === 'GK') rating = Math.round(base - 2 + (r() * 6 - 3));
    if (r() < 0.12) rating = Math.min(97, rating + 5); // star player
    const roleBias = (p) => (p === pos ? 4 : 0);
    const squadPos = {
      GK: { pace: 44 + r() * 10, drib: 40 + r() * 8, pass: 58 + r() * 10, shoot: 35 + r() * 8, tackle: 40 + r() * 8, keep: rating - 1 + r() * 4 },
      DF: { pace: rating - 14 + r() * 14, drib: rating - 18 + r() * 10, pass: rating - 12 + r() * 12, shoot: rating - 26 + r() * 10, tackle: rating - 4 + roleBias('DF') + r() * 6, keep: 30 + r() * 8 },
      MF: { pace: rating - 10 + r() * 14, drib: rating - 8 + r() * 10, pass: rating - 4 + roleBias('MF') + r() * 6, shoot: rating - 14 + r() * 12, tackle: rating - 14 + r() * 12, keep: 28 + r() * 8 },
      FW: { pace: rating - 6 + roleBias('FW') + r() * 8, drib: rating - 8 + roleBias('FW') + r() * 8, pass: rating - 14 + r() * 10, shoot: rating - 6 + roleBias('FW') + r() * 6, tackle: rating - 30 + r() * 10, keep: 26 + r() * 6 },
    }[pos];
    squad.push({
      name: fname + ' ' + lname, pos,
      rating: Math.max(48, Math.min(97, rating)),
      pace: Math.round(squadPos.pace), drib: Math.round(squadPos.drib), pass: Math.round(squadPos.pass),
      shoot: Math.round(squadPos.shoot), tackle: Math.round(squadPos.tackle), keep: Math.round(squadPos.keep),
      stamina: Math.round(84 + r() * 16), goals: 0, num: 2 + i,
    });
  }
  return squad;
}

/* cache squads so scorers persist across screens in a session */
const SQUAD_CACHE = {};
function getSquad(teamId) {
  if (!SQUAD_CACHE[teamId]) SQUAD_CACHE[teamId] = genSquad(TEAMS[teamId]);
  return SQUAD_CACHE[teamId];
}

function teamStars(rating) {
  return rating >= 88 ? 5 : rating >= 83 ? 4.5 : rating >= 80 ? 4 : rating >= 77 ? 3.5 : 3;
}

/* ---------- AI result simulation (season / cup matches not played) ---------- */
function simulateResult(homeId, awayId, seedExtra) {
  const rng = mulberry32((homeId * 131 + awayId * 977 + (seedExtra || 0) * 331) >>> 0);
  const H = TEAMS[homeId], A = TEAMS[awayId];
  const strength = (t) => (t.rating - 70) / 12;
  const hAdv = 0.35;
  const dh = strength(H) + hAdv - strength(A);
  const da = strength(A) - strength(H) - hAdv;
  const expH = Math.max(0.15, 1.45 + dh * 1.1);
  const expA = Math.max(0.15, 1.45 + da * 1.1);
  // small-sample poisson via inverse CDF
  const pois = (lambda) => {
    let L = Math.exp(-lambda), k = 0, p = 1;
    do { k++; p *= rng(); } while (p > L);
    return k - 1;
  };
  const gh = pois(expH), ga = pois(expA);
  const squadH = getSquad(homeId).filter(p => p.pos === 'FW' || p.pos === 'MF');
  const squadA = getSquad(awayId).filter(p => p.pos === 'FW' || p.pos === 'MF');
  const scorers = [];
  const addScorers = (squad, n, teamIdx) => {
    for (let i = 0; i < n; i++) {
      const w = squad.map(p => p.shoot + p.rating / 2);
      let total = w.reduce((a, b) => a + b, 0), roll = rng() * total, idx = 0;
      for (let j = 0; j < w.length; j++) { roll -= w[j]; if (roll <= 0) { idx = j; break; } }
      const pl = squad[idx];
      pl.goals++;
      scorers.push({ team: teamIdx, name: pl.name, minute: 5 + Math.floor(rng() * 88) });
    }
  };
  addScorers(squadH, gh, 0);
  addScorers(squadA, ga, 1);
  scorers.sort((a, b) => a.minute - b.minute);
  return { gh, ga, scorers };
}
