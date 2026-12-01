// Puffin — instant timing / value detection.
//
// Runs on every keystroke, with no model call, so the "Timing" and "Value"
// check marks react immediately. The interpreter's answer, when it arrives
// for the same text, is authoritative and replaces this guess.

const MONTHS = [
  // English
  'january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december',
  'jan', 'feb', 'mar', 'apr', 'jun', 'jul', 'aug', 'sep', 'sept', 'oct', 'nov', 'dec',
  // French
  'janvier', 'février', 'fevrier', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'aout', 'septembre', 'octobre', 'novembre', 'décembre', 'decembre',
  // Spanish
  'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre',
];

const DAYS = [
  'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday',
  'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche',
  'lunes', 'martes', 'miércoles', 'miercoles', 'jueves', 'viernes', 'sábado', 'sabado', 'domingo',
];

const TIMING_WORDS = [
  // frequency
  'daily', 'weekly', 'monthly', 'quarterly', 'yearly', 'annually', 'annual', 'biweekly', 'fortnightly', 'semiannually',
  'every', 'each', 'per', 'once', 'twice', 'a day', 'a week', 'a month', 'a year', 'a quarter',
  'quotidien', 'hebdomadaire', 'mensuel', 'mensuelle', 'mensuellement', 'trimestriel', 'trimestrielle', 'annuel', 'annuelle',
  'chaque', 'tous les', 'toutes les', 'par mois', 'par an', 'par semaine', 'par jour', 'une fois',
  'diario', 'semanal', 'mensual', 'trimestral', 'anual', 'cada', 'al mes', 'al año', 'a la semana', 'una vez',
  // relative dates
  'today', 'tomorrow', 'next week', 'next month', 'next year', 'end of', 'beginning of', 'start of',
  "aujourd'hui", 'demain', 'prochain', 'prochaine', 'fin du mois', 'début', 'hoy', 'mañana', 'próximo', 'proximo', 'fin de mes',
];

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const wordRe = (list) => new RegExp(`(^|[^\\p{L}])(${list.map(escape).join('|')})(?=$|[^\\p{L}])`, 'iu');

const MONTH_RE = wordRe(MONTHS.filter((m) => m !== 'may' && m !== 'mar' && m !== 'mai')); // ambiguous words handled below
const DAY_RE = wordRe(DAYS);
const TIMING_RE = wordRe(TIMING_WORDS);
const ORDINAL_RE = /\b\d{1,2}(st|nd|rd|th|er|e|ème|eme|º|°)\b/i; // 15th, 1er, 2e
const MONTH_ALT = MONTHS.map(escape).join('|');
// A year counts only in a date context ("in 2027", "January 2027", "until 2030"), so "$2000" stays a value.
const YEAR_RE = new RegExp(`(\\b(in|en|from|until|till|through|since|before|after|desde|hasta|dès|depuis|jusqu'en)\\s+|\\b(${MONTH_ALT})\\.?\\s+(\\d{1,2},?\\s+)?)(19|20)\\d{2}\\b`, 'i');
const PERIOD_COUNT_RE = /\b\d+\s*(days?|weeks?|months?|years?|quarters?|jours?|semaines?|mois|ans?|années?|días?|semanas?|meses|años?)\b/i;
const NUMERIC_DATE_RE = /\b\d{1,4}[/.-]\d{1,2}([/.-]\d{1,4})?\b/;
// "may", "mar", "mai" count as months only next to a day number or year.
const AMBIGUOUS_MONTH_RE = /(\b\d{1,2}(st|nd|rd|th|er)?\s+(may|mai|mar)\b)|(\b(may|mai|mar)\s+\d{1,4}\b)/i;

const NUMBER_WORDS = wordRe([
  'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'twenty', 'thirty', 'forty',
  'fifty', 'sixty', 'seventy', 'eighty', 'ninety', 'hundred', 'thousand', 'million', 'billion', 'dozen', 'half',
  'un', 'une', 'deux', 'trois', 'quatre', 'cinq', 'dix', 'vingt', 'cent', 'cents', 'mille', 'million', 'milliard',
  'uno', 'dos', 'tres', 'cuatro', 'cinco', 'diez', 'veinte', 'cien', 'mil', 'millón', 'millon',
].filter((w) => !['un', 'une', 'uno', 'half'].includes(w)));

/**
 * @param {string} text
 * @returns {{ timing: boolean, value: boolean }}
 */
export function detectIndicators(text) {
  const t = String(text ?? '');
  const timing =
    TIMING_RE.test(t) || MONTH_RE.test(t) || AMBIGUOUS_MONTH_RE.test(t) || DAY_RE.test(t) ||
    ORDINAL_RE.test(t) || YEAR_RE.test(t) || NUMERIC_DATE_RE.test(t) || PERIOD_COUNT_RE.test(t);

  // Remove everything that is a date or a timing number, then look for a quantity.
  const rest = t
    .replace(new RegExp(NUMERIC_DATE_RE.source, 'g'), ' ')
    .replace(new RegExp(ORDINAL_RE.source, 'gi'), ' ')
    .replace(new RegExp(YEAR_RE.source, 'gi'), ' ')
    // "every 2 weeks", "for 12 months", "36 payments" style counts are timing, not value
    .replace(/\b\d+\s*(days?|weeks?|months?|years?|quarters?|times|payments?|installments?|jours?|semaines?|mois|ans?|années?|días?|semanas?|meses|años?)\b/gi, ' ')
    // a day number right after a month or "on the" ("July 4", "on the 15")
    .replace(new RegExp(`(${MONTHS.map(escape).join('|')})\\s+\\d{1,2}\\b`, 'gi'), ' ')
    .replace(/\b(on the|le|el)\s+\d{1,2}\b/gi, ' ');
  const value = /\d/.test(rest) || NUMBER_WORDS.test(rest);

  return { timing, value };
}
