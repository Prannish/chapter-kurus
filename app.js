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
// The same names as WRAPS in bouquet.js, with what each one usually comes with.
const WRAPS = { Cone: { colour: 'Brown', filler: 'None' }, Layered: { colour: 'Pink', filler: 'None' }, 'Gold edge': { colour: 'White', filler: 'Net' } };
const FILLERS = ['None', 'Net', "Baby's breath"];
const FILLER_COLOURS = { White: '#ffffff', Cream: '#f6e7c4', Pink: '#f7a8c4', Red: '#d3263b', Yellow: '#fbd34a', Blue: '#7db9e8', Purple: '#a884d6', Black: '#2b2725' };
const PAPERS = { White: '#ffffff', Cream: '#f3e2c2', Brown: '#cb9867', Pink: '#f3b3c0', Red: '#c5283c', Yellow: '#f6c65b', Mint: '#9fdcd2', Black: '#2b2725', Newspaper: 'newspaper' }; // the newspaper print is drawn in bouquet.js, its dot in style.css
let stems = [['Rose', 'Pink'], ['Daisy', 'White'], ['Tulip', 'Blue'], ['Lily', 'White'], ['Sunflower', 'Yellow'], ['Rose', 'Red'], ['Carnation', 'Pink']];
let yarn = 'Pink', wrap = 'Gold edge', wrapColour = 'White', ribbon = 'Red', filler = 'Net', fillerColour = 'White';
let colourPicked = false, fillerPicked = false; // until the visitor picks, each style shows its usual ones
let stage = null; // the 3D view, once bouquet.js has loaded

const bouquetPrice = () => bouquetRows({ stems, wrap, wrapColour, filler, fillerColour }, BOUQUET_PRICES);
const describeStems = () => bouquetPrice().filter(r => r.qty).map(r => `${r.qty} ${r.name}`).join(', ');

function renderBouquet() {
  const look = `${wrapColour.toLowerCase()} ${wrap.toLowerCase()} wrapping, ${ribbon.toLowerCase()} ribbon` + (filler === 'None' ? '' : `, ${fillerColour.toLowerCase()} ${filler.toLowerCase()}`);
  $('#bouquet').setAttribute('aria-label', `3D bouquet, turn it with the arrow keys: ${stems.length ? describeStems() : 'no flowers'}, ${look}`);
  $('#stems').textContent = stems.length ? describeStems() : 'No flowers yet. Pick a colour, then tap a flower.';
  $('#undo').disabled = $('#add-custom').disabled = !stems.length;
  document.querySelectorAll('#flowers button').forEach(b => { b.disabled = stems.length >= MAX_STEMS; });
  stage?.show({ stems: stems.map(([f, c]) => [f, YARN[c]]), wrap, wrapColour: PAPERS[wrapColour], ribbon: RIBBONS[ribbon], filler, fillerColour: FILLER_COLOURS[fillerColour] });
  const rows = bouquetPrice(), total = rows.reduce((sum, r) => sum + r.price, 0);
  $('#bill').replaceChildren(...rows.map(r => el('li', {}, el('span', { textContent: (r.qty ? r.qty + ' ' : '') + r.name }), el('span', { textContent: priceText(r.price) }))));
  $('#bill-total').textContent = priceText(stems.length ? total : 0);
}
const SAMPLE = [['Rose', YARN.Pink], ['Daisy', YARN.White], ['Rose', YARN.Red], ['Daisy', YARN.White], ['Rose', YARN.Pink]];
const pictureWraps = () => document.querySelectorAll('#wraps canvas').forEach((c, i) => {
  const [style, usual] = Object.entries(WRAPS)[i];
  stage?.pictureWrap(c, { stems: SAMPLE, wrap: style, wrapColour: PAPERS[colourPicked ? wrapColour : usual.colour], ribbon: RIBBONS.Red, filler: usual.filler, fillerColour: FILLER_COLOURS.White });
});
const pictureFillers = () => document.querySelectorAll('#fillers canvas').forEach((c, i) =>
  stage?.pictureWrap(c, { stems: SAMPLE.slice(0, 3), wrap: 'Gold edge', wrapColour: PAPERS.Brown, ribbon: RIBBONS.Red, filler: FILLERS[i], fillerColour: FILLER_COLOURS[fillerColour] }, true));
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
swatches('#papers', PAPERS, 'paper', wrapColour, v => { wrapColour = v; colourPicked = true; pictureWraps(); });
swatches('#filler-colours', FILLER_COLOURS, 'filler-colour', fillerColour, v => { fillerColour = v; pictureFillers(); });
const showFillerColours = () => { $('#filler-colours').closest('fieldset').hidden = filler === 'None'; };
function pickWrap(w) {
  wrap = w;
  if (!colourPicked) {
    wrapColour = WRAPS[w].colour;
    document.querySelector(`#papers input[value="${wrapColour}"]`).checked = true;
  }
  if (!fillerPicked) {
    filler = WRAPS[w].filler;
    document.querySelector(`#fillers input[value="${filler}"]`).checked = true;
    showFillerColours();
  }
  renderBouquet();
}
const withPrice = (name, price) => [name, el('small', { textContent: priceText(price) })];
const pictureChoices = (box, name, names, current, prices, height, pick) => $(box).append(...names.map(n => el('label', {},
  el('input', { type: 'radio', name, value: n, checked: n === current, onchange: () => pick(n) }),
  el('span', { className: 'pic' }, el('canvas', { width: 380, height }), ...withPrice(n, prices[n])))));
pictureChoices('#wraps', 'wrap', Object.keys(WRAPS), wrap, BOUQUET_PRICES.wraps, 440, pickWrap);
pictureChoices('#fillers', 'filler', FILLERS, filler, BOUQUET_PRICES.fillers, 340, f => { filler = f; fillerPicked = true; showFillerColours(); renderBouquet(); });

$('#flowers').append(...FLOWERS.map(f =>
  el('button', { type: 'button', onclick: () => { stems.push([f, yarn]); renderBouquet(); } }, el('canvas', { width: 380, height: 360 }), ...withPrice(f, BOUQUET_PRICES.flowers[f]))));
$('#undo').onclick = () => { stems.pop(); renderBouquet(); };
$('#builder').onsubmit = e => {
  e.preventDefault();
  const note = $('#note').value.trim();
  addToBasket({
    id: 'custom-' + Date.now(), name: 'Custom bouquet', price: bouquetPrice().reduce((sum, r) => sum + r.price, 0),
    details: [`Flowers: ${describeStems()}`, `Wrap: ${wrap.toLowerCase()}, ${wrapColour.toLowerCase()}`, `Ribbon: ${ribbon.toLowerCase()}`, filler !== 'None' && `Around the flowers: ${filler.toLowerCase()}, ${fillerColour.toLowerCase()}`, note && `Card: "${note}"`].filter(Boolean).join('\n'),
  });
};

// The 3D view is heavy, so fetch it only when the visitor gets near this section.
new IntersectionObserver(async ([seen], watch) => {
  if (!seen.isIntersecting) return;
  watch.disconnect();
  try {
    stage = (await import('./bouquet.js?v=6')).createBouquet($('#bouquet'));
    renderBouquet();
    pictureFlowers();
    pictureWraps();
    pictureFillers();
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
