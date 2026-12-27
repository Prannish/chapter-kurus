// Turns basket lines ({name, price, qty, details}) into a total and a message for Instagram.
function orderTotal(lines) {
  const sum = lines.reduce((s, l) => s + (l.price ?? 0) * l.qty, 0);
  const unpriced = lines.some(l => l.price == null);
  const rs = 'Rs. ' + sum.toLocaleString('en-IN');
  if (!unpriced) return rs;
  return sum ? rs + ' + items to be priced' : 'To be priced';
}

function orderMessage(lines) {
  const rows = lines.map(l => {
    const price = l.price == null ? 'price?' : 'Rs. ' + (l.price * l.qty).toLocaleString('en-IN');
    return `${l.qty} x ${l.name} (${price})` + (l.details ? '\n' + l.details : '');
  });
  return ['Namaste Chapter Kurus! I would like to order:', ...rows, 'Total: ' + orderTotal(lines),
    'My delivery area: '].join('\n');
}

if (typeof module !== 'undefined') module.exports = { orderTotal, orderMessage };
