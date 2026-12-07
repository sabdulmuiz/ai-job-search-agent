// each Code node gets only the shared helpers it uses. A helper library is split into its top-level
// declarations (every one starts at column 0 with const, let, var, function or class); each declaration's names and the
// identifiers it mentions give a dependency graph; a node keeps the declarations its own code (with any other library
// inserted into it) reaches, in their original order. Mentions are counted on the raw text (a name inside a string or a comment
// counts too), so a node can carry a helper it does not need, never miss one it does.
const DECL = /^(?:async\s+function\*?|function\*?|class|const|let|var)\s/;
const IDENT = /[A-Za-z_$][\w$]*/g;

// the text without strings, template literals, regular expressions and comments (each replaced by spaces), so that depth and
// commas can be read; identifiers inside ${...} of a template are kept
const blank = src => {
  let out = '', i = 0, prev = '';
  const n = src.length;
  const regexAllowed = () => /^$|[(,=:[!&|?{};+\-*%<>~^]$/.test(prev) || /\b(return|typeof|case|in|of|new|delete|void|throw|else|do)$/.test(out.trimEnd());
  while (i < n) {
    const c = src[i], d = src[i + 1];
    if (c === '/' && d === '/') { const j = src.indexOf('\n', i); const e = j < 0 ? n : j; out += ' '.repeat(e - i); i = e; continue; }
    if (c === '/' && d === '*') { const j = src.indexOf('*/', i + 2); const e = j < 0 ? n : j + 2; out += src.slice(i, e).replace(/[^\n]/g, ' '); i = e; continue; }
    if (c === '"' || c === "'") { let j = i + 1; while (j < n && src[j] !== c) { if (src[j] === '\\') j++; j++; } out += ' '.repeat(j + 1 - i); i = j + 1; prev = 'x'; continue; }
    if (c === '`') {
      let j = i + 1; out += ' ';
      while (j < n && src[j] !== '`') {
        if (src[j] === '\\') { out += '  '; j += 2; continue; }
        if (src[j] === '$' && src[j + 1] === '{') {   // keep the expression inside ${...}
          let depth = 1, k = j + 2;
          while (k < n && depth) { if (src[k] === '{') depth++; else if (src[k] === '}') depth--; if (depth) k++; }
          out += '  ' + blank(src.slice(j + 2, k)) + ' '; j = k + 1; continue;
        }
        out += src[j] === '\n' ? '\n' : ' '; j++;
      }
      out += ' '; i = j + 1; prev = 'x'; continue;
    }
    if (c === '/' && regexAllowed()) {
      let j = i + 1, cls = false;
      while (j < n && (cls || src[j] !== '/') && src[j] !== '\n') { if (src[j] === '\\') j++; else if (src[j] === '[') cls = true; else if (src[j] === ']') cls = false; j++; }
      j++; while (j < n && /[a-z]/i.test(src[j])) j++;
      out += ' '.repeat(j - i); i = j; prev = 'x'; continue;
    }
    out += c; if (!/\s/.test(c)) prev = c; i++;
  }
  return out;
};

// the names one top-level declaration defines: the first, plus every further declarator at depth 0 (const a = 1, b = 2) and
// simple destructuring patterns (const { a, b: c } = ..., const [x, y] = ...)
const namesOf = text => {
  const b = blank(text);
  const m = b.match(/^(?:async\s+function\*?|function\*?|class)\s+([A-Za-z_$][\w$]*)/);
  if (m) return [m[1]];
  const head = b.match(/^(?:const|let|var)\s+/);
  if (!head) return [];
  const names = [];
  let i = head[0].length, depth = 0;
  const declarator = () => {   // at a declarator's start
    while (/\s/.test(b[i])) i++;
    if (b[i] === '{' || b[i] === '[') {
      const open = b[i], close = open === '{' ? '}' : ']'; let d = 0, j = i;
      do { if (b[j] === open) d++; else if (b[j] === close) d--; j++; } while (j < b.length && d);
      for (const part of b.slice(i + 1, j - 1).split(',')) { const x = part.split(':').pop().split('=')[0].replace(/\.\.\./, '').trim(); if (/^[A-Za-z_$][\w$]*$/.test(x)) names.push(x); }
      i = j;
    } else { const x = b.slice(i).match(/^[A-Za-z_$][\w$]*/); if (x) { names.push(x[0]); i += x[0].length; } }
  };
  declarator();
  for (; i < b.length; i++) {
    const c = b[i];
    if ('([{'.includes(c)) depth++;
    else if (')]}'.includes(c)) depth--;
    else if (c === ';' && depth === 0) { const rest = text.slice(i + 1).replace(/^\s+/, ''); if (/^(?:const|let|var|function|class)\s/.test(rest)) names.push(...namesOf(rest)); break; }
    else if (c === ',' && depth === 0) { i++; declarator(); i--; }
  }
  return names;
};

export const splitLib = src => {
  const lines = src.split('\n'), chunks = [];
  let cur = { text: '' };   // text before the first declaration (comments) stays with the first chunk
  for (const line of lines) {
    if (DECL.test(line) && cur.started) { chunks.push(cur); cur = { text: '' }; }
    if (DECL.test(line)) cur.started = true;
    cur.text += line + '\n';
  }
  chunks.push(cur);
  for (const c of chunks) { c.names = c.started ? namesOf(c.text.replace(/^(\s*\/\/[^\n]*\n)*/, '')) : []; c.ids = new Set(c.text.match(IDENT) || []); }
  return chunks;
};

// the declarations of lib that code (a node's own text, other libraries included) needs, in order
export const trimLib = (chunks, code) => {
  const byName = new Map();
  chunks.forEach((c, i) => c.names.forEach(nm => byName.set(nm, i)));
  const need = new Set(), queue = [];
  const use = ids => { for (const id of ids) { const i = byName.get(id); if (i !== undefined && !need.has(i)) { need.add(i); queue.push(i); } } };
  use(new Set(code.match(IDENT) || []));
  while (queue.length) use(chunks[queue.pop()].ids);
  chunks.forEach((c, i) => { if (!c.started) need.add(i); });   // a leading comment block
  return chunks.filter((c, i) => need.has(i)).map(c => c.text).join('').replace(/\n$/, '') + '\n';
};
