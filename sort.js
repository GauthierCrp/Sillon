'use strict';
/**
 * Tri « bibliothécaire » des albums.
 * - Ignore UNIQUEMENT l'article initial (The Beatles -> Beatles, Les Rita Mitsouko -> Rita Mitsouko, L'Impératrice -> Imperatrice).
 * - Les mots internes ne sont jamais touchés (Echo & the Bunnymen reste à E).
 * - Accents, casse et ponctuation ignorés ; nombres triés naturellement (2Pac < 10cc).
 * - Si le nom ne contient QUE l'article (The The), il est conservé.
 * - Un champ artist_sort (saisi manuellement, ex. "Bowie, David") est prioritaire sur le calcul automatique.
 */
const ARTICLES = [
  'the', 'a', 'an',              // anglais
  'le', 'la', 'les', "l'",       // français
  'el', 'los', 'las',            // espagnol
  'il', 'lo', 'gli', 'i',        // italien (« I » seulement suivi d'un espace)
  'die', 'der', 'das',           // allemand
  'de', 'het'                    // néerlandais (« De Dijk ») — « De La Soul » reste à D, voir EXCEPTIONS
];
// Noms où le premier mot n'est PAS un article à retirer.
const EXCEPTIONS = new Set(['de la soul', 'de palmas', 'die antwoord', 'a-ha', 'a ha', 'la roux', 'las ketchup', 'los del rio', 'i am', 'i muvrini']);

const ARTICLE_RE = new RegExp('^(?:' + ARTICLES.map(a => a.replace("'", "'\\s*")).map(a => a.endsWith("\\s*") ? a : a + '\\s+').join('|') + ')');

function normalize(value) {
  return String(value ?? '')
    .normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[’‘`´]/g, "'")
    .replace(/&/g, ' and ')
    .toLowerCase().trim();
}

function sortKey(value, override) {
  if (override && String(override).trim()) return cleanup(normalize(override));
  const text = normalize(value).replace(/^[^\p{L}\p{N}]+/u, '');      // "'Til Tuesday", "...And You Will Know Us"
  if (!text) return '';
  const plain = cleanup(text);
  if ([...EXCEPTIONS].some(e => plain === e || plain.startsWith(e + ' '))) return plain;
  const stripped = text.replace(ARTICLE_RE, '');
  const result = cleanup(stripped);
  if (!result || ARTICLES.includes(result)) return plain;              // "The The" -> "the the"
  return result;
}

function cleanup(text) { return text.replace(/[^\p{L}\p{N}]+/gu, ' ').trim(); }

/** Lettre d'index (A-Z) ou « # » pour chiffres et symboles. */
function indexLetter(value, override) {
  const c = sortKey(value, override).charAt(0).toUpperCase();
  return /[A-Z]/.test(c) ? c : '#';
}

const collator = new Intl.Collator('fr', { numeric: true, sensitivity: 'base' });
const byText = (a, b) => collator.compare(a, b);

/**
 * Trie une copie de la liste.
 * field : artist | title | year | added ; direction : asc | desc
 * Artiste : clé d'artiste, puis discographie chronologique (année), puis titre.
 * Année   : années inconnues toujours en fin de liste, quel que soit le sens.
 */
function sortAlbums(albums, field = 'artist', direction = 'asc') {
  const key = ['artist', 'title', 'year', 'added'].includes(field) ? field : 'artist';
  const sign = direction === 'desc' ? -1 : 1;
  const rows = albums.map(a => ({ a, ak: sortKey(a.artist, a.artist_sort), tk: sortKey(a.title), y: Number(a.year) || 0 }));
  const tie = (x, y) => byText(x.ak, y.ak) || ((x.y || 9999) - (y.y || 9999)) || byText(x.tk, y.tk) || (x.a.id - y.a.id);
  rows.sort((x, y) => {
    if (key === 'year') {
      if (!x.y !== !y.y) return x.y ? -1 : 1;
      return sign * (x.y - y.y) || tie(x, y);
    }
    if (key === 'added') return sign * ((x.a.id || 0) - (y.a.id || 0));
    if (key === 'title') return sign * byText(x.tk, y.tk) || tie(x, y);
    return sign * byText(x.ak, y.ak) || ((x.y || 9999) - (y.y || 9999)) || byText(x.tk, y.tk) || (x.a.id - y.a.id);
  });
  return rows.map(r => r.a);
}

module.exports = { sortKey, sortAlbums, indexLetter, ARTICLES };
