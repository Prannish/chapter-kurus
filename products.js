// Edit this list to change the shop. price: null shows "Ask for price".
// Photos live in img/. cat must be one of the CATEGORIES ids.
const CATEGORIES = [
  { id: 'all', name: 'Everything', img: '26' },
  { id: 'bouquets', name: 'Bouquets', img: '34' },
  { id: 'stems', name: 'Single stems', img: '39' },
  { id: 'pots', name: 'Flower pots', img: '4' },
  { id: 'dolls', name: 'Dolls', img: '10' },
  { id: 'pouches', name: 'Pouches', img: '27' },
  { id: 'wear', name: 'To wear', img: '15' },
  { id: 'little', name: 'Little things', img: 'bookmark' },
];

// Prices for the bouquet designer, in rupees. Change a number here and the total follows.
// Rose, lily and carnation come from Instagram posts. A bouquet of two flowers was posted at 450, so plain wrapping with a ribbon is 50.
// ESTIMATES, please check: Sunflower, Tulip, Daisy, Gold edge and the fillers.
const BOUQUET_PRICES = {
  flowers: { Rose: 200, Sunflower: 200, Tulip: 150, Lily: 220, Daisy: 120, Carnation: 200 },
  wraps: { Cone: 50, Layered: 50, 'Gold edge': 70 }, // the ribbon is included
  fillers: { None: 0, Net: 30, "Baby's breath": 100 },
};

const PRODUCTS = [
  { id: 'twin-sunflower-pot', cat: 'pots', name: 'Twin sunflower pot', price: 350, img: '25' },
  { id: 'rose-carnation', cat: 'bouquets', name: 'Pink carnation and white rose bouquet', price: 450, img: '34' },
  { id: 'big-sunflower', cat: 'stems', name: 'Double-layer sunflower', price: 750, img: '39' },
  { id: 'duck-pair', cat: 'dolls', name: 'Duck pair with a heart', price: null, img: '10' },
  { id: 'heart-pouch', cat: 'pouches', name: 'Heart AirPods pouch', price: 200, img: '27' },
  { id: 'red-rose-bouquet', cat: 'bouquets', name: 'Red rose bouquet', price: 450, img: '36' },
  { id: 'rosy-sweet', cat: 'bouquets', name: 'Rosy Sweet chocolate bouquet', price: null, img: '14' },
  { id: 'sunflower-pot', cat: 'pots', name: 'Sunflower pot', price: 250, img: '4' },
  { id: 'krishna-radha', cat: 'dolls', name: 'Krishna and Radha', price: null, img: '31' },
  { id: 'rose', cat: 'stems', name: 'Red rose with a note', price: 200, img: '13' },
  { id: 'white-rose', cat: 'stems', name: 'White rose with a note', price: 200, img: '12' },
  { id: 'lily', cat: 'stems', name: 'Pink lily, wrapped', price: 220, img: '11' },
  { id: 'mint-carnation', cat: 'bouquets', name: 'Mint carnation and white rose bouquet', price: null, img: '33' },
  { id: 'mint-lily', cat: 'bouquets', name: 'Mint lily bouquet', price: null, img: '35' },
  { id: 'purple-lily', cat: 'bouquets', name: 'Purple lily bouquet', price: null, img: '37' },
  { id: 'gerbera', cat: 'bouquets', name: 'Gerbera and sunflower bouquet', price: null, img: '5' },
  { id: 'hanuman-ganesh', cat: 'dolls', name: 'Hanuman and Ganesh', price: null, img: '32' },
  { id: 'sky-pouch', cat: 'pouches', name: 'Moon, sun and cloud pouch', price: null, img: '29' },
  { id: 'bow-pouch', cat: 'pouches', name: 'Purple bow pouch', price: null, img: '28' },
  { id: 'flower-pouch', cat: 'pouches', name: 'Black flower pouch', price: null, img: '30' },
  { id: 'scarf', cat: 'wear', name: 'Winter scarf, any colour', price: null, img: '3' },
  { id: 'pink-band', cat: 'wear', name: 'Pink flower wristband', price: null, img: '15' },
  { id: 'white-band', cat: 'wear', name: 'White flower wristband', price: null, img: '16' },
  { id: 'bookmark', cat: 'little', name: 'Sunflower bookmark', price: 130, img: 'bookmark' },
  { id: 'keyrings', cat: 'little', name: 'Hair clips and keyrings', price: null, img: '26' },
];
