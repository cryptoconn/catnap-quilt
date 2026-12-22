// Checks names that players type themselves. Children read this leaderboard, so when in doubt a name is refused.
// Add words here if something slips through. Lower case, umlauts as a, o, u and ß as ss.

// refused anywhere inside a name
const PARTS = ['fuck', 'fick', 'fotze', 'wichs', 'hurens', 'arschl', 'schlampe', 'scheiss', 'scheis', 'missgeburt', 'schwuchtel', 'nigger', 'nigga', 'neger', 'kanake',
  'hitler', 'heilh', 'siegheil', 'himmler', 'bitch', 'cunt', 'whore', 'faggot', 'retard', 'pussy', 'porn', 'penis', 'vagina', 'muschi', 'titten', 'blowjob', 'dildo',
  'vergewalt', 'rapist', 'motherf', 'asshole', 'bastard', 'spasti', 'kackba', 'pimmel', 'schwanzlut', 'nutte', 'wanker', 'slut', 'shit', 'kinderf'];
// refused only as a whole word, because harmless words contain them (Marsch, Kanal, Peacock)
const WORDS = ['arsch', 'hure', 'huren', 'ass', 'arse', 'anal', 'anus', 'sex', 'sexy', 'nazi', 'nazis', 'cock', 'dick', 'tits', 'tit', 'cum', 'rape', 'fag', 'sau', 'drecksau', 'kacke', 'kack', 'piss', 'pisser',
  'idiot', 'depp', 'trottel', 'opfer', 'behindert', 'schwanz', 'nackt', 'nude', 'kkk', 'ss', 'sa', 'kill', 'suizid', 'adolf', 'mongo', 'pedo', 'isis'];

const LEET = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', 8: 'b', '!': 'i' };
const single = s => s.replace(/(.)\1+/g, '$1');
const SINGLE_PARTS = PARTS.map(single), WORDSET = new Set(WORDS);
const PLAIN_WORDS = new Set(WORDS.filter(w => single(w) === w));

// Returns the tidied name, or null if it is not allowed.
export function cleanName(raw) {
  if (typeof raw !== 'string') return null;
  const name = raw.normalize('NFKC').replace(/\s+/g, ' ').trim();
  if ([...name].length < 2 || [...name].length > 16) return null;
  if (!/^[\p{Script=Latin}0-9 ._!-]+$/u.test(name)) return null;      // one alphabet, so look-alike letters don't get past the list
  if ((name.match(/\p{L}/gu) || []).length < 2) return null;
  if ((name.match(/\d/g) || []).length > 4) return null;              // no phone numbers
  if (/www|http|\.(de|com|net|org|tv|io|me|gg)\b/i.test(name)) return null;
  const flat = name.toLowerCase().replace(/ß/g, 'ss').normalize('NFD').replace(/\p{M}/gu, '');
  for (const v of [flat, flat.replace(/[0134578!]/g, c => LEET[c])]) {
    const joined = v.replace(/[^\p{L}]/gu, '');
    if (PARTS.some(p => joined.includes(p)) || SINGLE_PARTS.some(p => p.length > 3 && single(joined).includes(p))) return null;
    for (const w of [joined, ...v.split(/[^\p{L}]+/u)]) if (WORDSET.has(w) || PLAIN_WORDS.has(single(w))) return null;
  }
  return name;
}
