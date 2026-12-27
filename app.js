const $ = s => document.querySelector(s);
const el = (tag, props = {}, ...kids) => {
  const n = Object.assign(document.createElement(tag), props);
  n.append(...kids);
  return n;
};
const priceText = p => p == null ? 'Ask for price' : 'Rs. ' + p.toLocaleString('en-IN');

/* ---------- basket ---------- */
let basket = [];
try { basket = JSON.parse(localStorage.getItem('ck-basket')) || []; } catch { /* storage blocked or corrupt: start empty */ }

function saveBasket() {
  try { localStorage.setItem('ck-basket', JSON.stringify(basket)); } catch { /* private mode: basket lasts until the page closes */ }
  renderBasket();
}

function addToBasket(item) {
  const line = basket.find(l => l.id === item.id);
  if (line) line.qty++; else basket.push({ ...item, qty: 1 });
  saveBasket();
  $('#status').textContent = item.name + ' added to basket';
  $('#status').classList.add('show');
  clearTimeout(addToBasket.t);
  addToBasket.t = setTimeout(() => $('#status').classList.remove('show'), 2200);
}

function changeQty(id, by) {
  const line = basket.find(l => l.id === id);
  line.qty += by;
  basket = basket.filter(l => l.qty > 0);
  saveBasket();
  // The clicked button was re-rendered, so put keyboard focus back on it.
  const again = [...document.querySelectorAll('#lines button')].find(b => b.dataset.key === id + by);
  (again || $('#close')).focus();
}

function renderBasket() {
  $('#count').textContent = basket.reduce((n, l) => n + l.qty, 0);
  $('#empty').hidden = basket.length > 0;
  $('#checkout').hidden = basket.length === 0;
  $('#lines').replaceChildren(...basket.map(l => {
    const less = el('button', { type: 'button', textContent: '−', ariaLabel: 'One less ' + l.name, onclick: () => changeQty(l.id, -1) });
    const more = el('button', { type: 'button', textContent: '+', ariaLabel: 'One more ' + l.name, onclick: () => changeQty(l.id, 1) });
    less.dataset.key = l.id + -1;
    more.dataset.key = l.id + 1;
    return el('li', {},
      el('div', {}, el('strong', { textContent: l.name }), el('span', { textContent: priceText(l.price) }),
        ...(l.details ? [el('small', { textContent: l.details })] : [])),
      el('div', { className: 'qty' }, less, el('b', { textContent: l.qty }), more));
  }));
  $('#total').textContent = orderTotal(basket);
  $('#message').value = orderMessage(basket);
}

$('#open-basket').onclick = () => { $('#copied').textContent = ''; $('#basket').showModal(); };
$('#basket').onclick = e => { if (e.target === e.currentTarget) e.currentTarget.close(); };
// Instagram cannot receive a pre-filled message, so copy it and let the link open the chat.
$('#send').onclick = () => {
  const failed = () => { $('#copied').textContent = 'Copying was blocked. Select the message above and copy it yourself.'; };
  if (!navigator.clipboard) return failed();
  navigator.clipboard.writeText($('#message').value)
    .then(() => { $('#copied').textContent = 'Copied. Paste it into the Instagram chat and send.'; }, failed);
};

/* ---------- shop ---------- */
function showCategory(id) {
  document.querySelectorAll('#cats button').forEach(b => b.setAttribute('aria-pressed', b.dataset.id === id));
  $('#grid').replaceChildren(...PRODUCTS.filter(p => id === 'all' || p.cat === id).map(p =>
    el('li', {},
      el('img', { src: `img/${p.img}.webp`, alt: p.name, loading: 'lazy', width: 400, height: 400 }),
      el('h3', { textContent: p.name }),
      el('div', { className: 'buy' },
        el('span', { textContent: priceText(p.price) }),
        el('button', { type: 'button', className: 'btn small', textContent: 'Add', ariaLabel: 'Add ' + p.name + ' to basket',
          onclick: () => addToBasket({ id: p.id, name: p.name, price: p.price }) })))));
}
$('#cats').append(...CATEGORIES.map(c => {
  const b = el('button', { type: 'button', onclick: () => showCategory(c.id) },
    el('img', { src: `img/${c.img}.webp`, alt: '', width: 96, height: 96 }), el('span', { textContent: c.name }));
  b.dataset.id = c.id;
  return b;
}));

/* ---------- bouquet builder ---------- */
const MAX_STEMS = 12;
const YARN = { Red: '#c4202f', Pink: '#f48fbf', White: '#fff7ee', Yellow: '#f7b917', Orange: '#f08038', Blue: '#5aa9de', Mint: '#7ccfc2', Purple: '#8b5bb5' };
const WRAPS = { Pink: '#ffc4e2', Cream: '#f3e6cf', Black: '#3a3532', Yellow: '#fbd77a', Red: '#d9475a', Mint: '#aee3da' };
const ring = (n, rx, ry, d, c, turn = 0) => Array.from({ length: n }, (_, i) =>
  `<ellipse cx="0" cy="${-d}" rx="${rx}" ry="${ry}" fill="${c}" class="pt" transform="rotate(${i * 360 / n + turn})"/>`).join('');
const FLOWERS = {
  Rose: c => ring(7, 13, 12, 15, c) + ring(5, 10, 9, 8, c, 20) + `<path d="M-6 1a6 6 0 1 1 7 6a9 9 0 0 1-11-8" class="ln"/>`,
  Sunflower: c => ring(14, 6, 13, 22, c) + `<circle r="14" fill="#5b3422" class="pt"/><circle r="8" class="ln" stroke-dasharray="3 3"/>`,
  Tulip: c => `<g transform="translate(0 -4)"><ellipse cx="-9" rx="10" ry="19" fill="${c}" class="pt" transform="rotate(-10)"/><ellipse cx="9" rx="10" ry="19" fill="${c}" class="pt" transform="rotate(10)"/><ellipse cy="3" rx="11" ry="18" fill="${c}" class="pt"/></g>`,
  Lily: c => ring(6, 7, 17, 17, c) + `<circle r="5" fill="#f7b917" class="pt"/>`,
  Daisy: c => ring(8, 7, 10, 14, c) + `<circle r="8" fill="#f7b917" class="pt"/>`,
  Carnation: c => ring(12, 7, 9, 19, c) + ring(9, 7, 8, 11, c, 15) + ring(5, 5, 6, 5, c),
};
const SPOTS = [[200, 170], [150, 185], [250, 185], [175, 125], [225, 125], [110, 150], [290, 150], [130, 100], [270, 100], [200, 80], [85, 105], [315, 105]];
let stems = [['Sunflower', 'Yellow'], ['Rose', 'Pink'], ['Tulip', 'Purple']];
let yarn = 'Pink', wrap = 'Cream';

function describeStems() {
  const tally = {};
  stems.forEach(([f, c]) => { const k = `${c.toLowerCase()} ${f.toLowerCase()}`; tally[k] = (tally[k] || 0) + 1; });
  return Object.entries(tally).map(([k, n]) => `${n} ${k}`).join(', ');
}

function renderBouquet() {
  const w = WRAPS[wrap];
  const at = stems.map((s, i) => [s, SPOTS[i]]).reverse();
  $('#bouquet').innerHTML =
    `<path d="M70 150 L45 60 L130 45 L200 20 L270 45 L355 60 L330 150 L215 400 L185 400Z" fill="${w}" class="pt"/>` +
    at.map(([, [x, y]]) => `<path d="M${x} ${y} Q${(x + 200) / 2} 270 200 370" stroke="#6d9a4b" stroke-width="5" fill="none"/>`).join('') +
    at.map(([[f, c], [x, y]]) => `<g transform="translate(${x} ${y}) scale(1.35)">${FLOWERS[f](YARN[c])}</g>`).join('') +
    `<path d="M55 165 Q130 215 200 300 Q270 215 345 165 L225 385 L240 475 L160 475 L175 385Z" fill="${w}" class="pt"/>` +
    `<path d="M200 385c-20-28-58-22-52 0s36 16 52 0c16 16 46 22 52 0s-32-28-52 0l-22 50m22-50l22 50" fill="#e86fae" class="pt"/>`;
  $('#bouquet').setAttribute('aria-label', stems.length ? `Bouquet preview: ${describeStems()}, ${wrap.toLowerCase()} wrap` : 'Empty bouquet');
  $('#stems').textContent = stems.length ? describeStems() : 'No flowers yet. Pick a colour, then tap a flower.';
  $('#undo').disabled = $('#add-custom').disabled = !stems.length;
  document.querySelectorAll('#flowers button').forEach(b => {
    b.disabled = stems.length >= MAX_STEMS;
    b.querySelector('g').innerHTML = FLOWERS[b.dataset.f](YARN[yarn]);
  });
}

function swatches(box, colours, name, current, pick) {
  $(box).append(...Object.entries(colours).map(([label, hex]) => {
    const dot = el('span', { className: 'dot', title: label });
    dot.style.background = hex;
    return el('label', {}, el('input', { type: 'radio', name, value: label, checked: label === current, onchange: () => { pick(label); renderBouquet(); } }),
      dot, el('span', { className: 'sr', textContent: label }));
  }));
}
swatches('#yarns', YARN, 'yarn', yarn, v => { yarn = v; });
swatches('#wraps', WRAPS, 'wrap', wrap, v => { wrap = v; });

$('#flowers').append(...Object.keys(FLOWERS).map(f => {
  const b = el('button', { type: 'button', onclick: () => { stems.push([f, yarn]); renderBouquet(); } });
  b.dataset.f = f;
  b.innerHTML = `<svg viewBox="-40 -40 80 80" aria-hidden="true"><g></g></svg>${f}`;
  return b;
}));
$('#undo').onclick = () => { stems.pop(); renderBouquet(); };
$('#builder').onsubmit = e => {
  e.preventDefault();
  const note = $('#note').value.trim();
  addToBasket({
    id: 'custom-' + Date.now(), name: 'Custom bouquet', price: null,
    details: [`Flowers: ${describeStems()}`, `Wrap: ${wrap.toLowerCase()}`, `Budget: ${$('#budget').value}`, note && `Card: "${note}"`].filter(Boolean).join('\n'),
  });
};

showCategory('all');
renderBouquet();
renderBasket();
