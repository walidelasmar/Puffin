// Unit Projection — instant timing / value detection.
//
// Runs on every keystroke with no model call. It finds the words that say
// WHEN (timing) and HOW MUCH (value), with their positions, so the editor can
// wrap them in capsules immediately. Claude's reading, when it arrives for the
// same text, is authoritative and replaces these guesses.
// English, French and Spanish.

const alt = (list) => list.slice().sort((a, b) => b.length - a.length).map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
const L = '(?<![\\p{L}\\p{N}])';   // left word boundary (Unicode)
const R = '(?![\\p{L}\\p{N}])';    // right word boundary

const MONTHS = [
  'january', 'february', 'march', 'april', 'june', 'july', 'august', 'september', 'october', 'november', 'december',
  'jan', 'feb', 'apr', 'jun', 'jul', 'aug', 'sep', 'sept', 'oct', 'nov', 'dec',
  'janvier', 'février', 'fevrier', 'mars', 'avril', 'juin', 'juillet', 'août', 'aout', 'septembre', 'octobre', 'novembre', 'décembre', 'decembre',
  'enero', 'febrero', 'marzo', 'abril', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre',
];
const AMBIGUOUS_MONTHS = ['may', 'mai', 'mayo', 'mar'];   // only with a day or a year next to them
const DAYS = [
  'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday', 'mondays', 'tuesdays', 'wednesdays', 'thursdays', 'fridays', 'saturdays', 'sundays',
  'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche',
  'lunes', 'martes', 'miércoles', 'miercoles', 'jueves', 'viernes', 'sábado', 'sabado', 'domingo',
];
const PERIODS_EN = 'days?|weeks?|fortnights?|months?|quarters?|years?|mornings?|evenings?|weekends?|semesters?';
const PERIODS_FR = 'jours?|semaines?|mois|trimestres?|ans|années?|semestres?';
const PERIODS_ES = 'días?|dias?|semanas?|mes|meses|trimestres?|años?|anos?|semestres?';
const SMALL_NUM = '\\d+|other|two|three|four|five|six|twelve|deux|trois|quatre|six|douze|dos|tres|cuatro|seis|doce';
const M = alt(MONTHS);
const AM = alt(AMBIGUOUS_MONTHS);
const ORD = '(?:st|nd|rd|th|er|ère|ème|eme|e|º|°)';

const TIMING_PATTERNS = [
  // 2027-01-15, 15/01/2027, 01.15
  `${L}\\d{1,4}[/.-]\\d{1,2}(?:[/.-]\\d{1,4})?${R}`,
  // "15 January 2027", "January 15th, 2027", "January 2027", "January", "le 1er janvier"
  `${L}(?:\\d{1,2}${ORD}?\\s+(?:of\\s+|de\\s+)?)?(?:${M})\\.?(?:\\s+\\d{1,2}${ORD}?)?(?:,?\\s+(?:de\\s+|del\\s+)?(?:19|20)\\d{2})?${R}`,
  `${L}\\d{1,2}${ORD}?\\s+(?:of\\s+|de\\s+)?(?:${AM})(?:,?\\s+(?:de\\s+)?(?:19|20)\\d{2})?${R}`,
  `${L}(?:${AM})\\s+(?:\\d{1,2}${ORD}?(?:,?\\s+(?:19|20)\\d{2})?|(?:de\\s+)?(?:19|20)\\d{2})${R}`,
  // year in a date context: "in 2027", "from 2026"
  `(?<=${L}(?:in|en|from|until|till|through|since|before|after|desde|hasta|dès|depuis|jusqu'en)\\s+)(?:19|20)\\d{2}${R}`,
  // "the 15th", "1er", "5e"
  `${L}\\d{1,2}${ORD}${R}`,
  // "on the 15", "le 5", "el 5"
  `(?<=${L}(?:on the|le|el|día|dia)\\s+)\\d{1,2}${R}(?!\\s*(?:%|€|\\$|£|euros?|dollars?|k${R}))`,
  // weekdays
  `${L}(?:${alt(DAYS)})${R}`,
  // frequencies (EN)
  `${L}(?:once|twice|\\d+\\s+times|three\\s+times)\\s+(?:a|an|per|every)\\s+(?:day|week|fortnight|month|quarter|year)${R}`,
  `${L}(?:every|each)\\s+(?:(?:${SMALL_NUM})\\s+)?(?:${PERIODS_EN}|${alt(DAYS)}|${M})${R}`,
  `${L}(?:on\\s+)?(?:the\\s+)?(?:last|first|final)\\s+(?:business\\s+|working\\s+)?(?:day|week|weekday|monday|friday)\\s+of\\s+(?:the\\s+|each\\s+|every\\s+)?(?:month|quarter|year|${M})${R}`,
  `${L}per\\s+(?:day|week|month|quarter|year|annum)${R}`,
  // "100 croissants a day", "40 hours a week"
  `(?<=\\p{N}[^.\\n]{0,40}\\s)(?:a|an)\\s+(?:day|week|month|quarter|year)${R}`,
  `${L}every\\s+other\\s+(?:day|week|month|quarter|year)${R}`,
  `${L}(?:daily|weekly|bi-?weekly|fortnightly|monthly|bi-?monthly|quarterly|yearly|annually|semi-?annually|biannually)${R}`,
  `${L}(?:next|last|this|coming)\\s+(?:${PERIODS_EN}|${M}|${alt(DAYS)})${R}`,
  `${L}(?:today|tomorrow|tonight|yesterday)${R}`,
  `${L}(?:end|beginning|start|middle|mid)\\s+of\\s+(?:the\\s+)?(?:each\\s+|every\\s+)?(?:month|quarter|year|week|${M})${R}`,
  `${L}(?:for|over)\\s+(?:the\\s+next\\s+)?\\d+\\s+(?:${PERIODS_EN})${R}`,
  `${L}\\d+\\s+(?:payments|installments|instalments|deliveries|shipments|times)${R}`,
  `${L}(?:starting|from|until|till|through)\\s+(?:now|today|next\\s+(?:${PERIODS_EN}))${R}`,
  // FR
  `${L}(?:une|deux|trois)\\s+fois\\s+par\\s+(?:jour|semaine|mois|an|trimestre)${R}`,
  `${L}(?:chaque|tous\\s+les|toutes\\s+les)\\s+(?:(?:${SMALL_NUM})\\s+)?(?:${PERIODS_FR}|${alt(DAYS)})${R}`,
  `${L}par\\s+(?:jour|semaine|mois|an|trimestre)${R}`,
  `${L}(?:quotidien(?:ne)?(?:ment)?|hebdomadaire(?:ment)?|mensuel(?:le)?(?:lement)?|trimestriel(?:le)?(?:lement)?|annuel(?:le)?(?:lement)?|semestriel(?:le)?)${R}`,
  `${L}(?:fin|début|debut|milieu)\\s+(?:du|de)\\s+(?:mois|trimestre|l'année|${M})${R}`,
  `${L}(?:aujourd'hui|demain)${R}`,
  `${L}(?:le\\s+)?(?:mois|trimestre|semaine|année)\\s+prochain(?:e)?${R}`,
  `${L}pendant\\s+\\d+\\s+(?:${PERIODS_FR})${R}`,
  // ES
  `${L}(?:una|dos|tres)\\s+veces?\\s+(?:al|por)\\s+(?:día|dia|semana|mes|año|ano|trimestre)${R}`,
  `${L}cada\\s+(?:(?:${SMALL_NUM})\\s+)?(?:${PERIODS_ES}|${alt(DAYS)})${R}`,
  `${L}(?:al|por)\\s+(?:día|dia|mes|año|ano|trimestre)${R}`,
  `${L}(?:diari[oa]|diariamente|semanal(?:mente)?|quincenal(?:mente)?|mensual(?:mente)?|trimestral(?:mente)?|anual(?:mente)?|semestral(?:mente)?)${R}`,
  `${L}(?:fin|principio|inicio|mediados)\\s+de\\s+(?:mes|año|trimestre|${M})${R}`,
  `${L}(?:hoy|mañana)${R}`,
  `${L}(?:el\\s+)?(?:próximo|proximo)\\s+(?:${PERIODS_ES}|${M})${R}`,
  `${L}durante\\s+\\d+\\s+(?:${PERIODS_ES})${R}`,
].map((p) => new RegExp(p, 'giu'));

// ---- Values -----------------------------------------------------------------
const CURRENCY_WORDS = ['dollars', 'dollar', 'bucks', 'euros', 'euro', 'pounds', 'pound', 'pesos', 'peso', 'francs', 'franc', 'dólares', 'dolares', 'dólar', 'livres', 'cents', 'centimes', 'céntimos'];
const CODES = ['usd', 'eur', 'gbp', 'cop', 'chf', 'cad', 'aud', 'jpy', 'mxn', 'brl', 'inr'];
const UNITS = [
  'tons', 'ton', 'tonnes', 'tonne', 'toneladas', 'tonelada', 't', 'kg', 'kgs', 'kilos', 'kilo', 'kilograms', 'kilogrammes', 'kilogramos', 'g', 'grams', 'grammes', 'gramos',
  'lbs', 'lb', 'oz', 'liters', 'litres', 'liter', 'litre', 'litros', 'l', 'ml', 'gallons', 'barrels', 'bbl',
  'units', 'unit', 'unités', 'unidades', 'pieces', 'pcs', 'pièces', 'piezas', 'items', 'boxes', 'cases', 'pallets', 'bags', 'bottles', 'cups', 'meals', 'covers',
  'hours', 'hour', 'hrs', 'h', 'heures', 'horas', 'people', 'employees', 'customers', 'clients', 'users', 'subscribers', 'students',
  'kwh', 'mwh', 'gwh', 'kw', 'mw', 'm2', 'm²', 'm3', 'm³', 'sqm', 'sq ft', 'acres', 'hectares', 'ha',
];
const SCALE = '(?:\\s?(?:k|m|bn|mn|million|millions|billion|billions|thousand|mil|millones|mille|milliers?|milliards?)(?![\\p{L}\\p{N}]))?';
const NUM = '\\d{1,3}(?:[ \\u00a0\\u202f,.]\\d{3})+(?:[.,]\\d+)?|\\d+(?:[.,]\\d+)?';
const SYM = '[$€£¥₹]|(?:us|ca|au)\\$';
const UNIT_TAIL = `(?:\\s?%|\\s?percent${R}|\\s?(?:${SYM})|\\s+(?:${alt([...CURRENCY_WORDS, ...CODES])})${R}|\\s+(?:${alt(UNITS)})${R}(?:\\s+(?:of|de)\\s+[\\p{L}-]+)?)?`;
const NUMBER_WORDS = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'fifteen', 'twenty', 'thirty', 'forty',
  'fifty', 'sixty', 'seventy', 'eighty', 'ninety', 'hundred', 'thousand', 'million', 'billion', 'dozen',
  'deux', 'trois', 'quatre', 'cinq', 'dix', 'vingt', 'trente', 'cinquante', 'cent', 'mille', 'dos', 'tres', 'cuatro', 'cinco', 'diez', 'veinte', 'cien', 'mil'];
const NW = alt(NUMBER_WORDS);

// Words that can follow a number without being its unit.
const NOT_UNIT = alt([
  'and', 'or', 'of', 'to', 'the', 'a', 'an', 'in', 'on', 'at', 'by', 'for', 'from', 'per', 'every', 'each', 'then', 'plus', 'with', 'is', 'are',
  'was', 'were', 'will', 'it', 'its', "it's", 'this', 'that', 'as', 'until', 'till', 'starting', 'after', 'before', 'more', 'less', 'than', 'times',
  'and', 'but', 'so', 'if', 'when', 'which', 'who', 'we', 'i', 'you', 'they', 'he', 'she', 'up', 'down', 'over', 'under', 'into', 'out', 'off',
  'et', 'ou', 'du', 'des', 'le', 'la', 'les', 'à', 'au', 'aux', 'en', 'par', 'pour', 'chaque', 'puis', 'avec', 'est', 'sont', 'qui', 'que', 'sur',
  'y', 'o', 'el', 'los', 'las', 'del', 'al', 'por', 'para', 'cada', 'con', 'es', 'son', 'luego', 'hasta', 'desde',
  ...MONTHS, ...AMBIGUOUS_MONTHS, ...DAYS,
  'day', 'days', 'week', 'weeks', 'fortnight', 'fortnights', 'month', 'months', 'quarter', 'quarters', 'year', 'years', 'semester', 'semesters',
  'jour', 'jours', 'semaine', 'semaines', 'mois', 'trimestre', 'trimestres', 'an', 'ans', 'année', 'années',
  'día', 'días', 'dia', 'dias', 'semana', 'semanas', 'mes', 'meses', 'año', 'años',
  'payments', 'installments', 'instalments', 'deliveries', 'shipments',
  'st', 'nd', 'rd', 'th', 'er', 'e', 'x',
]);

const VALUE_PATTERNS = [
  // $2,000 / € 1 200 / USD 500 / US$3k
  `(?:${SYM}|${L}(?:${alt(CODES)})\\s)\\s?(?:${NUM})${SCALE}${R}(?:\\s+(?:${alt(CURRENCY_WORDS)})${R})?`,
  // 2000 dollars / 1 200 € / 40 tons of wheat / 3% / 12.5k
  `${L}(?:${NUM})${SCALE}${UNIT_TAIL}(?!\\p{N})`,
  // two thousand dollars / a hundred tons
  `${L}(?:a\\s+|an\\s+)?(?:${NW})(?:[\\s-]+(?:and\\s+)?(?:${NW}))*${R}(?:\\s+(?:${alt([...CURRENCY_WORDS, ...CODES, ...UNITS])})${R}(?:\\s+(?:of|de)\\s+[\\p{L}-]+)?)?`,
  // Any other unit: the word after the number is its unit ("300 croissants", "12 sacks of flour").
  // Only one unit is used at a time, and it can be anything, so the unit list above is not exhaustive.
  `${L}(?:${NUM})${SCALE}\\s+(?!(?:${NOT_UNIT})${R})[\\p{L}][\\p{L}'-]*${R}(?:\\s+(?:of|de)\\s+(?!(?:${NOT_UNIT})${R})[\\p{L}-]+)?`,
  // "a ton of wheat", "a dozen eggs" (article + unit)
  `${L}(?:a|an|one)\\s+(?:${alt(['ton', 'tonne', 'kilo', 'liter', 'litre', 'pallet', 'box', 'case', 'dozen'])})${R}(?:\\s+(?:of\\s+)?[\\p{L}-]+)?`,
].map((p) => new RegExp(p, 'giu'));

const PERIOD_AFTER = new RegExp(`^\\s+(?:${PERIODS_EN}|${PERIODS_FR}|${PERIODS_ES})${R}`, 'iu');

function collect(text, patterns, kind) {
  const out = [];
  for (const re of patterns) {
    re.lastIndex = 0;
    for (const m of text.matchAll(re)) {
      const s = m[0].replace(/\s+$/, '');
      if (s) out.push({ start: m.index, end: m.index + s.length, kind });
    }
  }
  return out;
}

// Keep the longest spans; drop any span that overlaps a kept one.
function resolve(spans) {
  const sorted = spans.slice().sort((a, b) => (b.end - b.start) - (a.end - a.start) || a.start - b.start);
  const kept = [];
  for (const s of sorted) if (!kept.some((k) => s.start < k.end && k.start < s.end)) kept.push(s);
  return kept.sort((a, b) => a.start - b.start);
}

// Merge timing spans separated only by spaces ("every" + "2 weeks").
function mergeAdjacent(spans, text) {
  const out = [];
  for (const s of spans) {
    const prev = out[out.length - 1];
    if (prev && prev.kind === s.kind && s.kind === 'timing' && /^[  ]+$/.test(text.slice(prev.end, s.start))) prev.end = s.end;
    else out.push({ ...s });
  }
  return out;
}

/**
 * Find timing and value spans.
 * @param {string} text
 * @returns {Array<{ start: number, end: number, kind: 'timing'|'value', text: string }>}
 */
export function findSpans(text) {
  const t = String(text ?? '');
  const timing = resolve(collect(t, TIMING_PATTERNS, 'timing'));
  // Values never overlap timing ("every 2 weeks", "the 15th", "2027" stay timing).
  const values = resolve(collect(t, VALUE_PATTERNS, 'value')
    .filter((v) => !timing.some((k) => v.start < k.end && k.start < v.end)))
    // a lone "one"/"a dozen"-style word with no unit is usually not a quantity ("the first one")
    .filter((v) => !/^(?:one|un|une|uno|dozen)$/i.test(t.slice(v.start, v.end)))
    // a bare number counting periods ("2 weeks", "3 meses") is a duration, not a quantity
    .filter((v) => !(/^\d+$/.test(t.slice(v.start, v.end)) && PERIOD_AFTER.test(t.slice(v.end))));
  return mergeAdjacent(resolve([...timing, ...values]), t).map((s) => ({ ...s, text: t.slice(s.start, s.end) }));
}

/** Does this short text, on its own, read as the given kind? Used to check an edited capsule. */
export function isRecognized(text, kind) {
  const t = String(text ?? '').trim();
  if (!t) return false;
  return findSpans(t).some((s) => s.kind === kind);
}

/** @returns {{ timing: boolean, value: boolean }} */
export function detectIndicators(text) {
  const spans = findSpans(text);
  return { timing: spans.some((s) => s.kind === 'timing'), value: spans.some((s) => s.kind === 'value') };
}

/**
 * Place spans returned by the interpreter (exact substrings, in reading order) into the text.
 * Unfound or overlapping ones are dropped.
 */
export function locateSpans(text, list) {
  const out = [];
  let from = 0;
  for (const item of Array.isArray(list) ? list : []) {
    if (!item || typeof item.text !== 'string' || !item.text.trim() || !['timing', 'value'].includes(item.kind)) continue;
    const needle = item.text.trim();
    let i = text.indexOf(needle, from);
    if (i < 0) i = text.indexOf(needle);
    if (i < 0) {   // case-insensitive fallback
      i = text.toLowerCase().indexOf(needle.toLowerCase());
      if (i < 0) continue;
    }
    const span = { start: i, end: i + needle.length, kind: item.kind };
    if (out.some((s) => span.start < s.end && s.start < span.end)) continue;
    out.push(span);
    from = span.end;
  }
  return out.sort((a, b) => a.start - b.start).map((s) => ({ ...s, text: text.slice(s.start, s.end) }));
}

const VALUE_PREFIX = new RegExp(`^(?:(?:${SYM})\\s?|(?:${alt(CODES)})\\s+)`, 'iu');
const VALUE_NUMBER = new RegExp(`^(?:(?:${NUM})${SCALE}|(?:a\\s+|an\\s+)?(?:${NW})(?:[\\s-]+(?:and\\s+)?(?:${NW}))*${R}|(?:a|an)${R})`, 'iu');

/**
 * Split a value capsule into the part before the number (a currency symbol or code),
 * the number itself and the unit after it: "$2,000" -> ["$", "2,000", ""],
 * "40 tons of wheat" -> ["", "40", " tons of wheat"]. Only the number is edited
 * when the user clicks the capsule. Returns lengths; no number found -> all of it is the number.
 * @returns {{ prefix: number, number: number, suffix: number }}
 */
export function splitValue(text) {
  const t = String(text ?? '');
  const pre = t.match(VALUE_PREFIX);
  const prefix = pre ? pre[0].length : 0;
  const num = t.slice(prefix).match(VALUE_NUMBER);
  if (!num || !num[0].trim()) return { prefix: 0, number: t.length, suffix: 0 };
  const number = num[0].replace(/\s+$/, '').length;
  return { prefix, number, suffix: t.length - prefix - number };
}

/**
 * Prefer spans that include the unit: when Claude marks only "3" but the quick
 * check sees "3 tons", use "3 tons".
 */
export function widenValues(text, spans, local = findSpans(text)) {
  const out = spans.map((s) => {
    if (s.kind !== 'value') return s;
    const wider = local.find((l) => l.kind === 'value' && l.start <= s.start && l.end >= s.end && (l.end - l.start) > (s.end - s.start));
    return wider ? { ...s, start: wider.start, end: wider.end, text: text.slice(wider.start, wider.end) } : s;
  });
  return out.filter((s, i) => !out.some((o, j) => j < i && s.start < o.end && o.start < s.end));
}

/**
 * Where the given names appear in the text, as whole words (any case, any
 * spacing between words): used for division names. Longer names win
 * ("Puffin New York City" over "Puffin New York").
 * @returns {Array<{start:number,end:number,kind:string,text:string}>}
 */
export function findNames(text, names, kind = 'division') {
  const t = String(text ?? '');
  const list = [...new Set((names || []).map((n) => String(n ?? '').trim()).filter(Boolean))]
    .sort((a, b) => b.length - a.length);
  const out = [];
  for (const name of list) {
    const body = name.split(/\s+/).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s+');
    const re = new RegExp(`(?<![\\p{L}\\p{N}])${body}(?![\\p{L}\\p{N}])`, 'giu');
    for (const m of t.matchAll(re)) {
      const start = m.index, end = m.index + m[0].length;
      if (out.some((o) => start < o.end && o.start < end)) continue;
      out.push({ start, end, kind, text: m[0] });
    }
  }
  return out.sort((a, b) => a.start - b.start);
}

/** Is this text exactly one of the names (any case, any spacing)? */
export function isName(text, names) {
  const f = (x) => String(x ?? '').toLowerCase().replace(/\s+/g, ' ').trim();
  return (names || []).some((n) => f(n) && f(n) === f(text));
}

/** Put the name spans first: other spans that overlap a name are dropped. */
export function withNames(spans, nameSpans) {
  const kept = spans.filter((s) => !nameSpans.some((n) => s.start < n.end && n.start < s.end));
  return [...kept, ...nameSpans].sort((a, b) => a.start - b.start);
}

const MONEY = new RegExp(`(?:${SYM})|(?<![\\p{L}\\p{N}])(?:${alt(CODES)}|${alt(CURRENCY_WORDS.filter((w) => !/^pounds?$/.test(w)))})(?![\\p{L}\\p{N}])`, 'iu');

/** Is this value an amount of money ("$2000", "1 200 €", "500 dollars", "USD 40")? Pounds could be weight, so "£" counts but "pounds" doesn't. */
export function isMoney(text) {
  return MONEY.test(String(text ?? ''));
}
