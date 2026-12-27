// Run: node order.test.js
const assert = require('node:assert');
const { orderTotal, orderMessage, bouquetRows } = require('./order.js');
const rose = { name: 'Rose', price: 200, qty: 6 };
const duck = { name: 'Duck', price: null, qty: 1, details: 'Colour: blue' };
assert.equal(orderTotal([rose]), 'Rs. 1,200');
assert.equal(orderTotal([rose, duck]), 'Rs. 1,200 + items to be priced');
assert.equal(orderTotal([duck]), 'To be priced');
assert.match(orderMessage([rose, duck]), /6 x Rose \(Rs\. 1,200\)\n1 x Duck \(price\?\)\nColour: blue\nTotal/);
// Two flowers with plain wrapping must match the 450 on Instagram.
const prices = { flowers: { Rose: 200, Daisy: 120 }, wraps: { Cone: 50 }, fillers: { None: 0, Net: 30 } };
const design = { stems: [['Rose', 'Red'], ['Rose', 'Red']], wrap: 'Cone', wrapColour: 'Brown', filler: 'None', fillerColour: 'White' };
assert.equal(bouquetRows(design, prices).reduce((s, r) => s + r.price, 0), 450);
assert.deepEqual(bouquetRows({ ...design, stems: [['Rose', 'Red'], ['Daisy', 'White'], ['Rose', 'Red']], filler: 'Net', fillerColour: 'Pink' }, prices), [
  { name: 'red rose', qty: 2, price: 400 }, { name: 'white daisy', qty: 1, price: 120 },
  { name: 'brown cone wrapping with ribbon', price: 50 }, { name: 'pink net', price: 30 }]);
console.log('ok');
