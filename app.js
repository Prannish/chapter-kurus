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
const RIBBONS = { Red: '#c8102e', Yellow: '#ffcf1f' };
const FLOWERS = ['Rose', 'Sunflower', 'Tulip', 'Lily', 'Daisy', 'Carnation'];
const WRAPS = ['Kraft', 'Blush', 'White and gold']; // the same names as WRAPS in bouquet.js
let stems = [['Rose', 'Pink'], ['Daisy', 'White'], ['Tulip', 'Blue'], ['Lily', 'White'], ['Sunflower', 'Yellow'], ['Rose', 'Red'], ['Carnation', 'Pink']];
let yarn = 'Pink', wrap = 'White and gold', ribbon = 'Red';
let stage = null; // the 3D view, once bouquet.js has loaded

function describeStems() {
  const tally = {};
  stems.forEach(([f, c]) => { const k = `${c.toLowerCase()} ${f.toLowerCase()}`; tally[k] = (tally[k] || 0) + 1; });
  return Object.entries(tally).map(([k, n]) => `${n} ${k}`).join(', ');
}

function renderBouquet() {
  const look = `${wrap.toLowerCase()} wrap, ${ribbon.toLowerCase()} ribbon`;
  $('#bouquet').setAttribute('aria-label', `3D bouquet, turn it with the arrow keys: ${stems.length ? describeStems() : 'no flowers'}, ${look}`);
  $('#stems').textContent = stems.length ? describeStems() : 'No flowers yet. Pick a colour, then tap a flower.';
  $('#undo').disabled = $('#add-custom').disabled = !stems.length;
  document.querySelectorAll('#flowers button').forEach(b => { b.disabled = stems.length >= MAX_STEMS; });
  stage?.show({ stems: stems.map(([f, c]) => [f, YARN[c]]), wrap, ribbon: RIBBONS[ribbon] });
}
const pictureFlowers = () => document.querySelectorAll('#flowers canvas').forEach((c, i) => stage?.pictureFlower(c, FLOWERS[i], YARN[yarn]));

function swatches(box, colours, name, current, pick) {
  $(box).append(...Object.entries(colours).map(([label, hex]) => {
    const dot = el('span', { className: 'dot', title: label });
    dot.style.background = hex;
    return el('label', {}, el('input', { type: 'radio', name, value: label, checked: label === current, onchange: () => { pick(label); renderBouquet(); } }),
      dot, el('span', { className: 'sr', textContent: label }));
  }));
}
swatches('#yarns', YARN, 'yarn', yarn, v => { yarn = v; pictureFlowers(); });
swatches('#ribbons', RIBBONS, 'ribbon', ribbon, v => { ribbon = v; });
$('#wraps').append(...WRAPS.map(w => el('label', {},
  el('input', { type: 'radio', name: 'wrap', value: w, checked: w === wrap, onchange: () => { wrap = w; renderBouquet(); } }),
  el('span', { className: 'pic' }, el('canvas', { width: 380, height: 440 }), w))));

$('#flowers').append(...FLOWERS.map(f =>
  el('button', { type: 'button', onclick: () => { stems.push([f, yarn]); renderBouquet(); } }, el('canvas', { width: 380, height: 360 }), f)));
$('#undo').onclick = () => { stems.pop(); renderBouquet(); };
$('#builder').onsubmit = e => {
  e.preventDefault();
  const note = $('#note').value.trim();
  addToBasket({
    id: 'custom-' + Date.now(), name: 'Custom bouquet', price: null,
    details: [`Flowers: ${describeStems()}`, `Wrap: ${wrap.toLowerCase()}`, `Ribbon: ${ribbon.toLowerCase()}`, `Budget: ${$('#budget').value}`, note && `Card: "${note}"`].filter(Boolean).join('\n'),
  });
};

// The 3D view is heavy, so fetch it only when the visitor gets near this section.
new IntersectionObserver(async ([seen], watch) => {
  if (!seen.isIntersecting) return;
  watch.disconnect();
  try {
    stage = (await import('./bouquet.js?v=2')).createBouquet($('#bouquet'));
    renderBouquet();
    pictureFlowers();
    const sample = [['Rose', YARN.Pink], ['Daisy', YARN.White], ['Rose', YARN.Red], ['Daisy', YARN.White], ['Rose', YARN.Pink]];
    document.querySelectorAll('#wraps canvas').forEach((c, i) => stage.pictureWrap(c, { stems: sample, wrap: WRAPS[i], ribbon: RIBBONS.Red }));
    renderBouquet();
  } catch (err) {
    console.error(err);
    stage = null;
    $('#build').classList.add('flat');
    $('#turn').textContent = 'The 3D preview cannot run on this device. You can still choose everything and order.';
  }
}, { rootMargin: '700px' }).observe($('#build'));

showCategory('all');
renderBouquet();
renderBasket();
