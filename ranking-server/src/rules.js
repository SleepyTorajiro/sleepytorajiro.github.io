export const MAX_AGE = 60 * 60 * 1000; // a result can be registered for an hour after its game began
const MAX_TOSSES = 90;                 // three a second for 30 seconds
const NAME_MAX = 10;
const NG = ['死ね', 'しね', '殺す', 'ころす', 'きちがい', 'ちんこ', 'まんこ', 'ちんぽ', 'せっくす', 'れいぷ', 'うんこ', 'fuck', 'shit', 'bitch', 'nigger', 'nigga', 'faggot', 'cunt', 'http', 'www', '.com'];

export const today = now => new Date(now + 9 * 3600 * 1000).toISOString().slice(0, 10); // the date in Japan

// Returns { name } or { error }.
export function checkName(input) {
  const name = String(input ?? '').normalize('NFKC').replace(/[\p{C}\p{Zl}\p{Zp}]/gu, '').replace(/\s+/g, ' ').trim();
  if (!name) return { error: '名前を入れてください。' };
  if ([...name].length > NAME_MAX) return { error: `名前は${NAME_MAX}文字までです。` };
  if (/\p{M}{3,}/u.test(name)) return { error: 'この名前は使えません。' };
  const flat = name.toLowerCase().replace(/[ァ-ヶ]/g, c => String.fromCharCode(c.charCodeAt(0) - 0x60)).replace(/[\s_\-・*]/g, '');
  if (NG.some(w => flat.includes(w))) return { error: 'この名前は使えません。' };
  return { name };
}

// The game sends grain counts. They must add up to one serving.
export function checkResult(r) {
  const { good, raw, burnt, lost, total, tosses } = r ?? {};
  const whole = v => Number.isInteger(v) && v >= 0;
  if (![good, raw, burnt, lost, total, tosses].every(whole)) return null;
  if (total < 100 || total > 3000 || good + raw + burnt + lost !== total || tosses > MAX_TOSSES) return null;
  return { score: Math.floor(good * 10000 / total), tosses };
}

export const isPlayer = id => typeof id === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(id);
export const better = (a, b) => !b || a.score > b.score || (a.score === b.score && a.tosses > b.tosses);
