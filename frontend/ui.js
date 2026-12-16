export const $ = id => document.getElementById(id);

export function el(tag, props = {}, ...children) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') n.className = v;
    else if (k === 'text') n.textContent = v;
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else if (v !== undefined && v !== null && v !== false) n.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) if (c !== null && c !== undefined && c !== false) n.append(c instanceof Node ? c : document.createTextNode(String(c)));
  return n;
}

export function ico(name) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('aria-hidden', 'true');
  const u = document.createElementNS('http://www.w3.org/2000/svg', 'use');
  u.setAttribute('href', '#i-' + name);
  s.append(u);
  return s;
}

let toastTimer;
export function toast(msg, kind = 'ok') {
  const t = $('toast');
  t.className = 'toast' + (kind === 'alert' ? ' alert' : kind === 'error' ? ' error' : '');
  t.replaceChildren(ico(kind === 'alert' ? 'bell' : kind === 'error' ? 'warn' : 'check'), el('span', { text: msg }));
  t.hidden = false;
  t.style.animation = 'none'; void t.offsetWidth; t.style.animation = '';
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, 5200);
}

export const spinner = () => el('span', { class: 'spin', 'aria-hidden': 'true' });

export async function withBusy(btn, label, fn) {
  const before = [...btn.childNodes];
  btn.disabled = true;
  btn.replaceChildren(spinner(), el('span', { text: label }));
  try { return await fn(); } finally { btn.disabled = false; btn.replaceChildren(...before); }
}

export const fmtTime = iso => {
  const d = new Date(iso);
  return isNaN(d) ? '' : d.toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
};
export const ago = iso => {
  const s = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
  if (!Number.isFinite(s)) return '';
  if (s < 45) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return fmtTime(iso);
};
export const initials = name => String(name || '?').split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase()).join('');

/* Modal dialog. fields: [{ name, label, type, value, options, hint, autocomplete }] */
export function modal({ title, body = null, fields = [], confirm = 'Save', danger = false, onSubmit }) {
  return new Promise(resolve => {
    const err = el('p', { class: 'err', hidden: true });
    const inputs = {};
    const form = el('form', { class: 'modal-form', novalidate: true },
      body ? el('p', { class: 'modal-text', text: body }) : null,
      fields.map(f => {
        const id = 'm_' + f.name;
        const input = f.type === 'select'
          ? el('select', { id, name: f.name }, f.options.map(([v, l]) => el('option', { value: v, text: l })))
          : el('input', { id, name: f.name, type: f.type || 'text', autocomplete: f.autocomplete || 'off', value: f.value || '' });
        if (f.type === 'select' && f.value) input.value = f.value;
        inputs[f.name] = input;
        return el('div', { class: 'field' }, el('label', { for: id, text: f.label }), input, f.hint ? el('p', { class: 'note', text: f.hint }) : null);
      }),
      err,
      el('div', { class: 'modal-actions' },
        el('button', { type: 'button', class: 'btn', text: 'Cancel', onclick: () => close(null) }),
        el('button', { type: 'submit', class: 'btn ' + (danger ? 'danger' : 'primary') }, el('span', { text: confirm })))
    );
    const box = el('div', { class: 'modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
      el('div', { class: 'modal-head' }, el('h3', { text: title }), el('button', { type: 'button', class: 'btn icon ghost', 'aria-label': 'Close', onclick: () => close(null) }, ico('x'))),
      form);
    const wrap = el('div', { class: 'modal-wrap', onmousedown: e => { if (e.target === wrap) close(null); } }, box);
    const onKey = e => { if (e.key === 'Escape') close(null); };
    function close(v) { removeEventListener('keydown', onKey); wrap.classList.add('out'); setTimeout(() => wrap.remove(), 160); resolve(v); }
    form.addEventListener('submit', async e => {
      e.preventDefault();
      const values = Object.fromEntries(Object.entries(inputs).map(([k, i]) => [k, i.value]));
      const btn = form.querySelector('[type=submit]');
      err.hidden = true;
      try {
        const out = onSubmit ? await withBusy(btn, 'Working', () => onSubmit(values)) : values;
        close(out ?? values);
      } catch (ex) { err.hidden = false; err.replaceChildren(ico('warn'), ex.message); }
    });
    addEventListener('keydown', onKey);
    document.body.append(wrap);
    (Object.values(inputs)[0] || form.querySelector('[type=submit]')).focus();
  });
}

export function csv(rows) {
  return rows.map(r => r.map(v => {
    const s = v == null ? '' : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  }).join(',')).join('\n');
}
export function download(name, text, type = 'text/csv') {
  const a = el('a', { href: URL.createObjectURL(new Blob([text], { type })), download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
