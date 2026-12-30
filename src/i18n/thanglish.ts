/**
 * Thanglish → Tamil, on the phone (no internet, no cost). "kuzhai" → "குழாய்", "vanakkam" → "வணக்கம்".
 * Phonetic rules like the common Tamil phonetic keyboards; ambiguous letters (ன / ண / ந, ல / ள / ழ, ர / ற)
 * are offered as suggestions so the person can tap the right one.
 *
 * Capitals pick the other letter: N = ண, L = ள, R = ற, E = ஏ, O = ஓ, A = ஆ, I = ஈ, U = ஊ, S = ஸ.
 */

const INDEPENDENT: Record<string, string> = {
  a: "அ", aa: "ஆ", A: "ஆ", i: "இ", ii: "ஈ", ee: "ஈ", I: "ஈ", u: "உ", uu: "ஊ", oo: "ஊ", U: "ஊ",
  e: "எ", E: "ஏ", ae: "ஏ", ai: "ஐ", o: "ஒ", O: "ஓ", oa: "ஓ", au: "ஔ", ou: "ஔ"
};
const SIGN: Record<string, string> = {
  a: "", aa: "ா", A: "ா", i: "ி", ii: "ீ", ee: "ீ", I: "ீ", u: "ு", uu: "ூ", oo: "ூ", U: "ூ",
  e: "ெ", E: "ே", ae: "ே", ai: "ை", o: "ொ", O: "ோ", oa: "ோ", au: "ௌ", ou: "ௌ"
};
const VOWELS = ["aa", "ii", "ee", "uu", "oo", "ai", "au", "ae", "oa", "ou", "a", "A", "i", "I", "u", "U", "e", "E", "o", "O"];

/** Consonant units, longest first. A unit can stand for two Tamil consonants (ng before a vowel = ங்க). */
const CONS: [string, string[]][] = [
  ["ndr", ["ன", "ற"]], ["ntr", ["ன", "ற"]], ["ndh", ["ந", "த"]], ["nth", ["ந", "த"]], ["zh", ["ழ"]], ["sh", ["ஷ"]], ["ch", ["ச"]], ["th", ["த"]], ["dh", ["த"]],
  ["nj", ["ஞ"]], ["gn", ["ஞ"]], ["ng", ["ங"]], ["rr", ["ற", "ற"]], ["tr", ["ற", "ற"]], ["ks", ["க", "ஷ"]],
  ["k", ["க"]], ["g", ["க"]], ["c", ["ச"]], ["s", ["ச"]], ["S", ["ஸ"]], ["j", ["ஜ"]], ["t", ["ட"]], ["d", ["ட"]], ["T", ["ட"]], ["D", ["ட"]],
  ["N", ["ண"]], ["n", ["ன"]], ["p", ["ப"]], ["b", ["ப"]], ["m", ["ம"]], ["y", ["ய"]], ["r", ["ர"]], ["R", ["ற"]],
  ["l", ["ல"]], ["L", ["ள"]], ["v", ["வ"]], ["w", ["வ"]], ["h", ["ஹ"]], ["f", ["ஃப"]], ["z", ["ழ"]], ["x", ["க", "ஸ"]], ["q", ["க"]]
];

const PULLI = "்";

/** Common English words that Tamil speakers type as they are (loanwords). */
const WORDS: Record<string, string> = {
  current: "கரண்ட்", light: "லைட்", fan: "ஃபேன்", motor: "மோட்டார்", pipe: "பைப்", tap: "டேப்", tank: "டேங்க்",
  switch: "ஸ்விட்ச்", board: "போர்டு", wire: "வயர்", ac: "ஏசி", tv: "டிவி", fridge: "ஃப்ரிட்ஜ்", plumber: "பிளம்பர்",
  electrician: "எலக்ட்ரீஷியன்", carpenter: "கார்பெண்டர்", leak: "லீக்", bathroom: "பாத்ரூம்", kitchen: "கிச்சன்",
  ok: "ஓகே", please: "ப்ளீஸ்", sir: "சார்", madam: "மேடம்", today: "டுடே", time: "டைம்", heater: "ஹீட்டர்"
};

const isLatinWord = (w: string) => /^[A-Za-z]+$/.test(w);

function parse(word: string): string {
  // A capital first letter is usually just the start of a sentence.
  let w = word.length > 1 && word[0] === word[0].toUpperCase() && word.slice(1) === word.slice(1).toLowerCase()
    ? word[0].toLowerCase() + word.slice(1) : word;
  // A short o / e at the end is usually long in speech: appo → அப்போ, inge → இங்கே.
  if (/[^aeiou]o$/.test(w)) w = w.slice(0, -1) + "O";
  if (/[^aeiou]e$/.test(w) && w.length > 2) w = w.slice(0, -1) + "E";
  let out = "";
  let i = 0;
  let pending: string[] | null = null;   // consonants waiting for a vowel
  const flush = () => {
    if (!pending) return;
    out += pending.map((c) => c + PULLI).join("");
    pending = null;
  };
  while (i < w.length) {
    const v = VOWELS.find((x) => w.startsWith(x, i));
    if (v) {
      if (pending) {
        const last = pending[pending.length - 1];
        out += pending.slice(0, -1).map((c) => c + PULLI).join("") + last + SIGN[v];
        pending = null;
      } else {
        out += INDEPENDENT[v];
      }
      i += v.length;
      continue;
    }
    let unit = CONS.find(([k]) => w.startsWith(k, i));
    if (!unit) {
      flush();
      out += w[i];
      i += 1;
      continue;
    }
    // t / d at the start of a word are த (tamil → தமிழ், thanni); ட inside a word.
    if ((unit[0] === "t" || unit[0] === "d") && i === 0) unit = [unit[0], ["த"]];
    // ch between vowels is a doubled sound: odainjiruchu → …ச்சு.
    if (unit[0] === "ch" && i > 0 && VOWELS.some((x) => w.startsWith(x, i - x.length)) && VOWELS.some((x) => w.startsWith(x, i + 2))) unit = ["ch", ["ச", "ச"]];
    // n: ந at the start of a word and before t / d sounds, ன elsewhere.
    if (unit[0] === "n") {
      const next = w.slice(i + 1);
      if (i === 0 || /^(t|d|th|dh)/.test(next)) unit = ["n", ["ந"]];
    }
    // ng / nj before a vowel are two letters: ங்க, ஞ்ச.
    let letters = unit[1];
    const after = i + unit[0].length;
    const vowelNext = VOWELS.some((x) => w.startsWith(x, after));
    if (unit[0] === "ng" && vowelNext) letters = ["ங", "க"];
    if ((unit[0] === "nj" || unit[0] === "gn") && vowelNext && i > 0) letters = ["ஞ", "ச"];
    // t / d between vowels after a doubled sound stays ட; "tt" = ட்ட is handled by two units.
    if (pending) out += pending.map((c) => c + PULLI).join("");
    pending = [...letters];
    i = after;
  }
  flush();
  return out;
}

const SWAPS: [string, string][] = [["ன", "ண"], ["ண", "ன"], ["ல", "ள"], ["ல", "ழ"], ["ள", "ழ"], ["ர", "ற"], ["ற", "ர"], ["ட", "த"]];

/** The Tamil word and up to 2 other spellings (most likely first). */
export function thanglishOptions(word: string): string[] {
  if (!isLatinWord(word)) return [];
  const known = WORDS[word.toLowerCase()];
  const main = known ?? parse(word);
  const opts = [main];
  for (const [a, b] of SWAPS) {
    if (opts.length >= 3) break;
    if (main.includes(a)) {
      const alt = main.split(a).join(b);
      if (!opts.includes(alt)) opts.push(alt);
    }
  }
  if (known) return [known];
  // amma → அம்மா, appa → அப்பா: a final short a is often long.
  if (/[^a]a$/.test(word)) {
    const long = parse(word + "a");
    if (!opts.includes(long)) opts.splice(1, 0, long);
  }
  return opts.slice(0, 3);
}

export const thanglishToTamil = (word: string) => thanglishOptions(word)[0] ?? word;

/**
 * Typing helper: when the text ends with a space or punctuation after a Latin word, that word becomes Tamil.
 * Returns the new text and the converted word (for suggestion chips), or null when nothing changed.
 */
export function convertLastWord(text: string): { text: string; latin: string; start: number; end: number } | null {
  const m = text.match(/([A-Za-z]+)([\s.,!?;:]+)$/);
  if (!m) return null;
  const latin = m[1];
  const start = text.length - m[0].length;
  const tamil = thanglishToTamil(latin);
  return { text: text.slice(0, start) + tamil + m[2], latin, start, end: start + tamil.length };
}
