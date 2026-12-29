const test = require('node:test');
const assert = require('node:assert/strict');
const { sortKey, sortAlbums, indexLetter } = require('../sort');

test('articles initiaux ignorés', () => {
  const cases = [['The Beatles', 'beatles'], ['The Doors', 'doors'], ['Les Rita Mitsouko', 'rita mitsouko'],
    ["L'Impératrice", 'imperatrice'], ['L’Impératrice', 'imperatrice'], ['La Femme', 'femme'], ['Le Tigre', 'tigre'],
    ['A Tribe Called Quest', 'tribe called quest'], ['Los Lobos', 'lobos'], ['Die Ärzte', 'arzte'],
    ['Édith Piaf', 'edith piaf'], ['Daft Punk', 'daft punk']];
  for (const [name, key] of cases) assert.equal(sortKey(name), key, name);
});
test('mots internes et cas particuliers conservés', () => {
  assert.equal(sortKey('Echo & the Bunnymen'), 'echo and the bunnymen');
  assert.equal(sortKey('The The'), 'the the');
  assert.equal(sortKey('De La Soul'), 'de la soul');
  assert.equal(sortKey('a-ha'), 'a ha');
  assert.equal(sortKey('Lana Del Rey'), 'lana del rey');
  assert.equal(sortKey('Theodora'), 'theodora');
  assert.equal(sortKey('Anathema'), 'anathema');
  assert.equal(sortKey('Lescop'), 'lescop');
  assert.equal(sortKey("'Til Tuesday"), 'til tuesday');
});
test('override artist_sort prioritaire', () => assert.equal(sortKey('David Bowie', 'Bowie, David'), 'bowie david'));
test('lettres d’index', () => {
  assert.equal(indexLetter('The Beatles'), 'B'); assert.equal(indexLetter('Les Rita Mitsouko'), 'R');
  assert.equal(indexLetter('10cc'), '#'); assert.equal(indexLetter('Édith Piaf'), 'E');
});
test('tri artiste + discographie chronologique', () => {
  const a = [
    { id: 1, artist: 'The Doors', title: 'L.A. Woman', year: 1971 }, { id: 2, artist: 'The Beatles', title: 'Abbey Road', year: 1969 },
    { id: 3, artist: 'Les Rita Mitsouko', title: 'The No Comprendo', year: 1986 }, { id: 4, artist: 'The Doors', title: 'The Doors', year: 1967 },
    { id: 5, artist: 'Daft Punk', title: 'Discovery', year: 2001 }, { id: 6, artist: '10cc', title: 'Sheet Music', year: 1974 },
    { id: 7, artist: 'Bashung', title: 'Osez Joséphine', year: 1991 }];
  assert.deepEqual(sortAlbums(a, 'artist', 'asc').map(x => x.id), [6, 7, 2, 5, 4, 1, 3]);
  assert.deepEqual(sortAlbums(a, 'title', 'asc').map(x => x.title), ['Abbey Road', 'Discovery', 'The Doors', 'L.A. Woman', 'The No Comprendo', 'Osez Joséphine', 'Sheet Music']);
});
test('années inconnues en fin de liste', () => {
  const a = [{ id: 1, artist: 'X', title: 'a', year: null }, { id: 2, artist: 'Y', title: 'b', year: 1980 }, { id: 3, artist: 'Z', title: 'c', year: 1970 }];
  assert.deepEqual(sortAlbums(a, 'year', 'asc').map(x => x.id), [3, 2, 1]);
  assert.deepEqual(sortAlbums(a, 'year', 'desc').map(x => x.id), [2, 3, 1]);
});
