// Run: node order.test.js
const assert = require('node:assert');
const { orderTotal, orderMessage } = require('./order.js');
const rose = { name: 'Rose', price: 200, qty: 6 };
const duck = { name: 'Duck', price: null, qty: 1, details: 'Colour: blue' };
assert.equal(orderTotal([rose]), 'Rs. 1,200');
assert.equal(orderTotal([rose, duck]), 'Rs. 1,200 + items to be priced');
assert.equal(orderTotal([duck]), 'To be priced');
assert.match(orderMessage([rose, duck]), /6 x Rose \(Rs\. 1,200\)\n1 x Duck \(price\?\)\nColour: blue\nTotal/);
console.log('ok');
