import { Book } from '../types/book';

/**
 * Engine 5: Formula & Scientific Notation Engine (ALIAS)
 * Normalizes LaTeX, chemistry, indices, exponents, fractions, Greek symbols,
 * and vectors so mathematical/scientific expressions never show raw TeX commands
 * or corrupt into WinAnsi mojibake in PDFs or the web reader.
 */

const SUBSCRIPT_MAP: Record<string, string> = {
  '0': '₀',
  '1': '₁',
  '2': '₂',
  '3': '₃',
  '4': '₄',
  '5': '₅',
  '6': '₆',
  '7': '₇',
  '8': '₈',
  '9': '₉',
  '+': '₊',
  '-': '₋',
  '=': '₌',
  '(': '₍',
  ')': '₎',
  a: 'ₐ',
  e: 'ₑ',
  h: 'ₕ',
  i: 'ᵢ',
  j: 'ⱼ',
  k: 'ₖ',
  l: 'ₗ',
  m: 'ₘ',
  n: 'ₙ',
  o: 'ₒ',
  p: 'ₚ',
  r: 'ᵣ',
  s: 'ₛ',
  t: 'ₜ',
  u: 'ᵤ',
  v: 'ᵥ',
  x: 'ₓ',
};

const SUPERSCRIPT_MAP: Record<string, string> = {
  '0': '⁰',
  '1': '¹',
  '2': '²',
  '3': '³',
  '4': '⁴',
  '5': '⁵',
  '6': '⁶',
  '7': '⁷',
  '8': '⁸',
  '9': '⁹',
  '+': '⁺',
  '-': '⁻',
  '=': '⁼',
  '(': '⁽',
  ')': '⁾',
  n: 'ⁿ',
  i: 'ⁱ',
};

const GREEK_COMMAND_MAP: Array<[RegExp, string]> = [
  [/\\alpha\b/g, 'α'],
  [/\\beta\b/g, 'β'],
  [/\\gamma\b/g, 'γ'],
  [/\\delta\b/g, 'δ'],
  [/\\Delta\b/g, 'Δ'],
  [/\\epsilon\b|\\varepsilon\b/g, 'ε'],
  [/\\zeta\b/g, 'ζ'],
  [/\\eta\b/g, 'η'],
  [/\\theta\b|\\vartheta\b/g, 'θ'],
  [/\\Theta\b/g, 'Θ'],
  [/\\kappa\b/g, 'κ'],
  [/\\lambda\b/g, 'λ'],
  [/\\Lambda\b/g, 'Λ'],
  [/\\mu\b/g, 'μ'],
  [/\\nu\b/g, 'ν'],
  [/\\xi\b/g, 'ξ'],
  [/\\pi\b/g, 'π'],
  [/\\Pi\b/g, 'Π'],
  [/\\rho\b/g, 'ρ'],
  [/\\sigma\b/g, 'σ'],
  [/\\Sigma\b/g, 'Σ'],
  [/\\tau\b/g, 'τ'],
  [/\\phi\b|\\varphi\b/g, 'φ'],
  [/\\Phi\b/g, 'Φ'],
  [/\\chi\b/g, 'χ'],
  [/\\psi\b/g, 'ψ'],
  [/\\omega\b/g, 'ω'],
  [/\\Omega\b/g, 'Ω'],
];

const OPERATOR_COMMAND_MAP: Array<[RegExp, string]> = [
  [/\\times\b/g, '×'],
  [/\\cdot\b/g, '·'],
  [/\\div\b/g, '÷'],
  [/\\pm\b/g, '±'],
  [/\\mp\b/g, '∓'],
  [/\\approx\b/g, '≈'],
  [/\\sim\b/g, '∼'],
  [/\\equiv\b/g, '≡'],
  [/\\leq?\b/g, '≤'],
  [/\\geq?\b/g, '≥'],
  [/\\neq?\b/g, '≠'],
  [/\\rightarrow\b|\\longrightarrow\b|\\to\b/g, '→'],
  [/\\leftarrow\b/g, '←'],
  [/\\leftrightarrow\b/g, '↔'],
  [/\\rightleftharpoons\b/g, '⇌'],
  [/\\Rightarrow\b/g, '⇒'],
  [/\\infty\b/g, '∞'],
  [/\\sum\b/g, 'Σ'],
  [/\\prod\b/g, 'Π'],
  [/\\int\b/g, '∫'],
  [/\\partial\b/g, '∂'],
  [/\\nabla\b/g, '∇'],
  [/\\propto\b/g, '∝'],
  [/\\degree\b/g, '°'],
  [/\\circ\b/g, '°'],
  [/\\ln\b/g, 'ln'],
  [/\\log\b/g, 'log'],
  [/\\sin\b/g, 'sin'],
  [/\\cos\b/g, 'cos'],
  [/\\tan\b/g, 'tan'],
  [/\\exp\b/g, 'exp'],
  [/\\text\{([^{}]+)\}/g, '$1'],
  [/\\mathrm\{([^{}]+)\}/g, '$1'],
  [/\\mathbf\{([^{}]+)\}/g, '$1'],
  [/\\left\(/g, '('],
  [/\\right\)/g, ')'],
  [/\\left\[/g, '['],
  [/\\right\]/g, ']'],
  [/\\left\|/g, '|'],
  [/\\right\|/g, '|'],
  [/\\,/g, ' '],
  [/\\;/g, ' '],
  [/\\!/g, ''],
];

function toUnicodeSubscript(raw: string): string {
  const clean = raw.trim();
  if (clean === '1/2') return '₁/₂';
  let out = '';
  for (const ch of clean) {
    if (SUBSCRIPT_MAP[ch]) {
      out += SUBSCRIPT_MAP[ch];
    } else {
      return `_${clean}`;
    }
  }
  return out;
}

function toUnicodeSuperscript(raw: string): string {
  const clean = raw.trim();
  let out = '';
  for (const ch of clean) {
    if (SUPERSCRIPT_MAP[ch]) {
      out += SUPERSCRIPT_MAP[ch];
    } else {
      return `^(${clean})`;
    }
  }
  return out;
}

function formatFractionParts(numRaw: string, denRaw: string): string {
  const num = numRaw.trim();
  const den = denRaw.trim();
  if (num === '1' && den === '2') return '½';
  if (num === '1' && den === '4') return '¼';
  if (num === '3' && den === '4') return '¾';
  const wrapSide = (s: string) =>
    /[+\-\s]/.test(s) && !(s.startsWith('(') && s.endsWith(')')) ? `(${s})` : s;
  return `${wrapSide(num)}/${wrapSide(den)}`;
}

/**
 * Converts LaTeX math, chemical subscripts, exponents, fractions, Greek symbols
 * and vector notations into clean Unicode scientific notation.
 */
export function normalizeMathAndChemistryNotation(text: string): string {
  if (!text || typeof text !== 'string') return text || '';

  let out = text;

  // Strip display & inline LaTeX delimiters while leaving ordinary prices ($50, 50 $) untouched
  out = out.replace(/\$\$([\s\S]+?)\$\$/g, (_, inner: string) => inner.trim());
  out = out.replace(/\\\[([\s\S]+?)\\\]/g, (_, inner: string) => inner.trim());
  out = out.replace(/\\\(([\s\S]+?)\\\)/g, (_, inner: string) => inner.trim());
  out = out.replace(/\$([^$\n]{1,180})\$/g, (full, inner: string) => {
    const trimmed = inner.trim();
    if (!trimmed) return full;
    // Do not strip real currency amounts like "$50" separated across sentences
    if (/^\d+(?:[.,]\d+)?(?:\s*(?:EUR|USD|CAD|FCFA))?$/i.test(trimmed)) return full;
    if (/^[A-Za-z0-9\\_{}^+\-*/=<>().,\s·×÷±≈≤≥≠√Δα-ωΑ-Ω]+$/.test(trimmed)) {
      return trimmed;
    }
    return full;
  });

  // Replace \frac{a}{b} (iteratively up to 3 levels to handle nested braces cleanly)
  for (let pass = 0; pass < 3; pass++) {
    const next = out.replace(/\\(?:d|t)?frac\{([^{}]+)\}\{([^{}]+)\}/g, (_, a: string, b: string) =>
      formatFractionParts(a, b)
    );
    if (next === out) break;
    out = next;
  }

  // Replace \sqrt{x} and \vec{v} / \overrightarrow{AB} / \bar{x} / \hat{x}
  for (let pass = 0; pass < 2; pass++) {
    out = out
      .replace(/\\sqrt\{([^{}]+)\}/g, (_, inner: string) =>
        inner.trim().length <= 2 ? `√${inner.trim()}` : `√(${inner.trim()})`
      )
      .replace(/\\(?:vec|overrightarrow)\{([^{}]+)\}/g, (_, inner: string) => `${inner.trim()}⃗`)
      .replace(/\\dot\{([^{}])\}/g, '$1̇')
      .replace(/\\ddot\{([^{}])\}/g, '$1̈')
      .replace(/\\bar\{([^{}]+)\}/g, '$1̄');
  }

  // Replace Greek letters and mathematical operators
  for (const [rx, sym] of GREEK_COMMAND_MAP) {
    out = out.replace(rx, sym);
  }
  for (const [rx, sym] of OPERATOR_COMMAND_MAP) {
    out = out.replace(rx, sym);
  }

  // Convert braced and simple subscripts / superscripts
  out = out.replace(/_\{([^{}]{1,8})\}/g, (_, sub: string) => toUnicodeSubscript(sub));
  out = out.replace(/\^\{([^{}]{1,8})\}/g, (_, sup: string) => toUnicodeSuperscript(sup));
  out = out.replace(/([A-Za-zα-ωΑ-ΩΔΣΩ\)])_([0-9aeijkmnoprsuvx]{1,3})(?![A-Za-z0-9_])/g, (_, base: string, sub: string) => {
    return `${base}${toUnicodeSubscript(sub)}`;
  });
  out = out.replace(/([A-Za-z0-9α-ωΑ-ΩΔΣΩ\)₀-₉])\^([\-+]?[0-9ni]{1,3})(?![A-Za-z0-9_])/g, (_, base: string, sup: string) => {
    return `${base}${toUnicodeSuperscript(sup)}`;
  });

  // Convert ASCII math/chemistry arrows when spaced cleanly as reaction or implication operators
  out = out
    .replace(/(\s)->(\s)/g, '$1→$2')
    .replace(/(\s)<->(\s)/g, '$1↔$2')
    .replace(/(\s)<=>(\s)/g, '$1⇔$2');

  // Normalize standard chemical formulas when written in plain ASCII (e.g. H2O -> H₂O, CO2 -> CO₂, H2CO3 -> H₂CO₃)
  out = out
    .replace(/\bH2CO3\b/g, 'H₂CO₃')
    .replace(/\bH2SO4\b/g, 'H₂SO₄')
    .replace(/\bHNO3\b/g, 'HNO₃')
    .replace(/\bNaHCO3\b/g, 'NaHCO₃')
    .replace(/\bCaCO3\b/g, 'CaCO₃')
    .replace(/\bFe2O3\b/g, 'Fe₂O₃')
    .replace(/\bMgCl2\b/g, 'MgCl₂')
    .replace(/\bH2O2\b/g, 'H₂O₂')
    .replace(/\bH2O\b/g, 'H₂O')
    .replace(/\bCO2\b/g, 'CO₂')
    .replace(/\bSO2\b/g, 'SO₂')
    .replace(/\bNO2\b/g, 'NO₂')
    .replace(/\bCH4\b/g, 'CH₄')
    .replace(/\bNH3\b/g, 'NH₃')
    .replace(/\bO2\b/g, 'O₂')
    .replace(/\bN2\b/g, 'N₂')
    .replace(/\bH2\b/g, 'H₂')
    .replace(/\bCl2\b/g, 'Cl₂')
    .replace(/\bH3O\+/g, 'H₃O⁺')
    .replace(/\bOH-/g, 'OH⁻')
    .replace(/\bCO3\^?2-/g, 'CO₃²⁻')
    .replace(/\bSO4\^?2-/g, 'SO₄²⁻')
    .replace(/\b(C)([2-9])(H)([1-9][0-9]?)(O)([2-9])?\b/g, (_, c, nc, h, nh, o, no) => {
      const subN = (n: string) =>
        n
          .split('')
          .map((d) => SUBSCRIPT_MAP[d] || d)
          .join('');
      return `${c}${subN(nc)}${h}${subN(nh)}${o}${no ? subN(no) : ''}`;
    });

  return out;
}

export interface FormulaIntegrityReport {
  hasCriticalNotationErrors: boolean;
  issues: string[];
  failingChapters: number[];
}

const RAW_LATEX_LEAK_PATTERNS: Array<{ rx: RegExp; label: string }> = [
  { rx: /\\(?:d|t)?frac\b/, label: 'commande LaTeX \\frac non rendue' },
  { rx: /\\sqrt\b/, label: 'commande LaTeX \\sqrt non rendue' },
  { rx: /\\vec\b|\\overrightarrow\b/, label: 'commande LaTeX \\vec non rendue' },
  { rx: /\\begin\{|\\end\{/, label: 'environnement LaTeX \\begin/\\end non rendu' },
  { rx: /\\(?:alpha|beta|gamma|delta|theta|lambda|mu|nu|omega|Omega|Delta|Sigma|times|cdot|rightarrow|rightleftharpoons|sum|int|partial|approx|leq|geq|neq)\b/, label: 'symbole LaTeX brut non converti' },
  { rx: /\$\$[^$]*$/, label: 'délimiteur mathématique $$ non fermé' },
  { rx: /\\\([^)]*$/, label: 'délimiteur mathématique \\( non fermé' },
];

const CORRUPT_CHAR_RX = /[\uFFFD\u0000]|þ[òóôõöPßRë]/;

/**
 * Inspects a string for raw unrendered LaTeX commands, broken math delimiters, or mojibake.
 */
export function detectFormulaAndNotationIssues(text: string): string[] {
  if (!text) return [];
  const found: string[] = [];
  if (CORRUPT_CHAR_RX.test(text)) {
    found.push('caractères corrompus ou mojibake détectés');
  }
  for (const { rx, label } of RAW_LATEX_LEAK_PATTERNS) {
    if (rx.test(text)) {
      found.push(label);
    }
  }
  // Check isolated unclosed $...$ pairs containing backslash/caret/underscore math
  const dollarMathMatches = text.match(/\$/g) || [];
  if (dollarMathMatches.length % 2 === 1 && /\$[^$\n]*[\\^_=]/.test(text)) {
    found.push('balise mathématique $ non appariée');
  }
  return Array.from(new Set(found));
}

/**
 * Audits an entire book for formula integrity, LaTeX leakage, or character corruption.
 */
export function inspectBookFormulaIntegrity(book: Book): FormulaIntegrityReport {
  if (book.isVerbatimUserText) {
    return { hasCriticalNotationErrors: false, issues: [], failingChapters: [] };
  }

  const issues: string[] = [];
  const failingChapters = new Set<number>();

  const checkBlock = (text: string | undefined, scopeLabel: string, chapNum?: number) => {
    if (!text) return;
    const found = detectFormulaAndNotationIssues(text);
    for (const item of found) {
      issues.push(`${scopeLabel} : ${item}`);
      if (chapNum) failingChapters.add(chapNum);
    }
  };

  checkBlock(book.generalIntroduction, 'Introduction générale');
  checkBlock(book.generalConclusion, 'Conclusion générale');

  for (const ch of book.chapters || []) {
    checkBlock(ch.title, `Chapitre ${ch.number} (titre)`, ch.number);
    checkBlock(ch.epigraph, `Chapitre ${ch.number} (épigraphe)`, ch.number);
    for (const p of ch.paragraphs || []) {
      checkBlock(p, `Chapitre ${ch.number}`, ch.number);
    }
  }

  return {
    hasCriticalNotationErrors: issues.length > 0,
    issues: Array.from(new Set(issues)),
    failingChapters: Array.from(failingChapters),
  };
}

/**
 * Detects characters outside Windows-1252 / Latin-1 that jsPDF standard Type 1 fonts
 * (times / helvetica) cannot render without corrupting glyphs:
 * Greek letters, Unicode subscripts/superscripts, arrows, vector/dot combiners, roots, sums, integrals.
 */
export function containsNonWinAnsiMathOrUnicode(text: string): boolean {
  if (!text) return false;
  return /[\u0370-\u03FF\u2070-\u209F\u2190-\u21FF\u2200-\u22FF\u20D0-\u20FF\u0300-\u036F]/.test(text);
}

/**
 * Converts Unicode mathematical/Greek/subscript/superscript characters to WinAnsi-safe ASCII/Latin
 * for non-DOM fallbacks (or titles/headers rendered strictly with jsPDF built-in Type 1 `times`).
 * NEVER alters standard French accented characters or Latin-1 symbols (², ³, ·, ×, ÷, ±, °, ½).
 */
export function sanitizeMathToWinAnsiFallback(text: string): string {
  if (!text) return '';
  return text
    .replace(/[\u20D7]/g, '') // combining right arrow above -> strip cleanly after variable name
    .replace(/([A-Za-z])\u0307/g, "d$1/dt")
    .replace(/([A-Za-z])\u0308/g, "d2$1/dt2")
    .replace(/₀/g, '0')
    .replace(/₁/g, '1')
    .replace(/₂/g, '2')
    .replace(/₃/g, '3')
    .replace(/₄/g, '4')
    .replace(/₅/g, '5')
    .replace(/₆/g, '6')
    .replace(/₇/g, '7')
    .replace(/₈/g, '8')
    .replace(/₉/g, '9')
    .replace(/₋/g, '-')
    .replace(/₊/g, '+')
    .replace(/ⁿ/g, '^n')
    .replace(/⁻/g, '^-')
    .replace(/⁺/g, '^+')
    .replace(/⁰/g, '^0')
    .replace(/⁴/g, '^4')
    .replace(/⁵/g, '^5')
    .replace(/⁶/g, '^6')
    .replace(/⁷/g, '^7')
    .replace(/⁸/g, '^8')
    .replace(/⁹/g, '^9')
    .replace(/α/g, 'alpha')
    .replace(/β/g, 'beta')
    .replace(/γ/g, 'gamma')
    .replace(/δ/g, 'delta')
    .replace(/Δ/g, 'Delta')
    .replace(/ε/g, 'epsilon')
    .replace(/θ/g, 'theta')
    .replace(/λ/g, 'lambda')
    .replace(/μ/g, 'mu')
    .replace(/ν/g, 'nu')
    .replace(/π/g, 'pi')
    .replace(/ρ/g, 'rho')
    .replace(/σ/g, 'sigma')
    .replace(/Σ/g, 'Sigma')
    .replace(/τ/g, 'tau')
    .replace(/φ/g, 'phi')
    .replace(/ω/g, 'omega')
    .replace(/Ω/g, 'Ohm')
    .replace(/√/g, 'sqrt')
    .replace(/→/g, '->')
    .replace(/←/g, '<-')
    .replace(/⇌/g, '<=>')
    .replace(/⇒/g, '=>')
    .replace(/≈/g, '~=')
    .replace(/≤/g, '<=')
    .replace(/≥/g, '>=')
    .replace(/≠/g, '!=')
    .replace(/∞/g, 'infini')
    .replace(/∫/g, 'int ')
    .replace(/∂/g, 'd')
    .replace(/∇/g, 'grad ')
    .replace(/ℓ/g, 'l')
    .replace(/−/g, '-');
}
