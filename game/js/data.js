// Petal Isle Farm — item, crop, recipe, building and quest data.
// Every price is in coins. Raw goods sell cheap; finished goods sell dear,
// which is the whole point of building factories.

export const ITEMS = {
  wheat:      { name: 'Wheat',       icon: '🌾', price: 6,  kind: 'crop' },
  carrot:     { name: 'Carrot',      icon: '🥕', price: 8,  kind: 'crop' },
  strawberry: { name: 'Strawberry',  icon: '🍓', price: 12, kind: 'crop' },
  pumpkin:    { name: 'Pumpkin',     icon: '🎃', price: 14, kind: 'crop' },
  sugarcane:  { name: 'Sugarcane',   icon: '🎋', price: 7,  kind: 'crop' },
  cotton:     { name: 'Cotton',      icon: '☁️', price: 9,  kind: 'crop' },
  milk:       { name: 'Milk',        icon: '🥛', price: 10, kind: 'animal' },
  egg:        { name: 'Egg',         icon: '🥚', price: 7,  kind: 'animal' },
  wool:       { name: 'Wool',        icon: '🧶', price: 11, kind: 'animal' },
  honey:      { name: 'Honey',       icon: '🍯', price: 16, kind: 'animal' },
  fish:       { name: 'Fish',        icon: '🐟', price: 13, kind: 'animal' },
  apple:      { name: 'Apple',       icon: '🍎', price: 8,  kind: 'crop' },
  mushroom:   { name: 'Mushroom',    icon: '🍄', price: 9,  kind: 'forage' },
  wood:       { name: 'Wood',        icon: '🪵', price: 4,  kind: 'material' },
  stone:      { name: 'Stone',       icon: '🪨', price: 4,  kind: 'material' },
  salt:       { name: 'Salt',        icon: '🧂', price: 6,  kind: 'material' },
  flour:      { name: 'Flour',       icon: '🌫️', price: 16, kind: 'finished' },
  sugar:      { name: 'Sugar',       icon: '🍬', price: 18, kind: 'finished' },
  cheese:     { name: 'Cheese',      icon: '🧀', price: 42, kind: 'finished' },
  cake:       { name: 'Berry Cake',  icon: '🍰', price: 68, kind: 'finished' },
  bread:      { name: 'Bread',       icon: '🍞', price: 30, kind: 'finished' },
  jam:        { name: 'Berry Jam',   icon: '🫙', price: 44, kind: 'finished' },
  sweater:    { name: 'Wool Sweater',icon: '🧥', price: 58, kind: 'finished' },
  cloth:      { name: 'Cloth',       icon: '🧵', price: 34, kind: 'finished' },
  grilledFish:{ name: 'Grilled Fish',icon: '🍢', price: 36, kind: 'finished' },
  milkshake:  { name: 'Berry Shake', icon: '🥤', price: 40, kind: 'finished' },
  pumpkinPie: { name: 'Pumpkin Pie', icon: '🥧', price: 62, kind: 'finished' },
};

export const CROPS = {
  wheat:      { seedCost: 3,  growSec: 45,  yield: 2, color: '#e8c85a', tall: 0.8 },
  carrot:     { seedCost: 4,  growSec: 55,  yield: 2, color: '#f08a3c', tall: 0.45 },
  strawberry: { seedCost: 7,  growSec: 80,  yield: 3, color: '#e84a6f', tall: 0.4 },
  pumpkin:    { seedCost: 8,  growSec: 110, yield: 1, color: '#e87a2e', tall: 0.55 },
  sugarcane:  { seedCost: 4,  growSec: 70,  yield: 2, color: '#7ec86a', tall: 1.1 },
  cotton:     { seedCost: 6,  growSec: 90,  yield: 2, color: '#ffffff', tall: 0.6 },
};

// Recipes live in the workshop that makes them. time = seconds per batch.
export const RECIPES = {
  mill: [
    { out: 'flour',  n: 1, needs: { wheat: 2 },                 time: 14 },
    { out: 'sugar',  n: 1, needs: { sugarcane: 2 },             time: 14 },
  ],
  dairy: [
    { out: 'cheese',    n: 1, needs: { milk: 2, salt: 1 },        time: 26 },
    { out: 'milkshake', n: 1, needs: { milk: 1, strawberry: 2 },  time: 18 },
  ],
  bakery: [
    { out: 'cake',        n: 1, needs: { flour: 1, egg: 1, sugar: 1, milk: 1 }, time: 34 },
    { out: 'bread',       n: 1, needs: { flour: 2, egg: 1 },                    time: 20 },
    { out: 'pumpkinPie',  n: 1, needs: { pumpkin: 1, flour: 1, sugar: 1 },      time: 30 },
    { out: 'grilledFish', n: 1, needs: { fish: 1, salt: 1 },                     time: 16 },
  ],
  textile: [
    { out: 'sweater', n: 1, needs: { wool: 3 },    time: 32 },
    { out: 'cloth',   n: 1, needs: { cotton: 3 },  time: 22 },
  ],
  jamshop: [
    { out: 'jam', n: 1, needs: { strawberry: 2, sugar: 1 }, time: 24 },
    { out: 'jam', n: 1, needs: { apple: 3, sugar: 1 },      time: 24 },
  ],
};

// Buildings the player can place anywhere (free placement, no unlock gates).
export const BUILDINGS = {
  mill:      { name: 'Mill',        icon: '🏭', cost: 180, wood: 10, stone: 6,  w: 3, h: 3, roof: '#c98a5a', wall: '#f7e8cf', buildSec: 24, desc: 'Wheat → flour, cane → sugar' },
  dairy:     { name: 'Dairy',       icon: '🧀', cost: 260, wood: 12, stone: 8,  w: 3, h: 3, roof: '#7ab5d6', wall: '#eef6fb', buildSec: 30, desc: 'Milk + salt → cheese' },
  bakery:    { name: 'Bakery',      icon: '🥐', cost: 320, wood: 14, stone: 10, w: 3, h: 3, roof: '#e57ba0', wall: '#fff0f5', buildSec: 34, desc: 'Flour + egg + sugar → cake' },
  textile:   { name: 'Textile',     icon: '🧶', cost: 300, wood: 12, stone: 8,  w: 3, h: 3, roof: '#9a7ec8', wall: '#f3eefb', buildSec: 32, desc: 'Wool → sweaters, cotton → cloth' },
  jamshop:   { name: 'Jam Shop',    icon: '🫙', cost: 220, wood: 10, stone: 6,  w: 3, h: 3, roof: '#d65a6f', wall: '#fdeef0', buildSec: 26, desc: 'Berries + sugar → jam' },
  warehouse: { name: 'Warehouse',   icon: '📦', cost: 150, wood: 16, stone: 4,  w: 3, h: 2, roof: '#8a6a45', wall: '#e8dcc4', buildSec: 20, desc: '+80 storage, workers haul here' },
  coop:      { name: 'Chicken Coop',icon: '🐔', cost: 120, wood: 12, stone: 2,  w: 3, h: 2, roof: '#e8a13c', wall: '#fdf3dd', buildSec: 18, desc: 'Hens lay eggs faster' },
  barn:      { name: 'Barn',        icon: '🏠', cost: 240, wood: 20, stone: 6,  w: 4, h: 3, roof: '#c65a4a', wall: '#fbe9e4', buildSec: 30, desc: 'Cows & sheep produce faster' },
  fence:     { name: 'Fence',       icon: '🚧', cost: 4,   wood: 1,  stone: 0,  w: 1, h: 1, roof: '#b08954', wall: '#d9b57f', buildSec: 2,  desc: 'Keeps animals cosy' },
  road:      { name: 'Stone Road',  icon: '🛣️', cost: 3,   wood: 0,  stone: 1,  w: 1, h: 1, roof: '#cbbfa8', wall: '#e5dcc8', buildSec: 1,  desc: 'Walk & ride faster on roads' },
  lamp:      { name: 'Garden Lamp', icon: '🏮', cost: 25,  wood: 2,  stone: 1,  w: 1, h: 1, roof: '#f2b84b', wall: '#fff3d6', buildSec: 4,  desc: 'Glows at night' },
  flowerbed: { name: 'Flower Bed',  icon: '🌷', cost: 15,  wood: 1,  stone: 0,  w: 1, h: 1, roof: '#f49ac1', wall: '#ffe3ee', buildSec: 3,  desc: 'Purely pretty' },
};

// Landmarks named on the minimap; positions are set when the world is built.
export const LANDMARKS = [
  'Petal Farm', 'Village', 'Station', 'Windmill Hill', 'Lighthouse',
  'Waterfall', 'Hot Spring', 'Beach & Pier', 'Orchard', 'Pine Forest',
];

export const QUESTS = [
  { id: 'meet',    text: 'Talk to Mayor Momo in the village (follow the dashed route)', reward: 30 },
  { id: 'harvest', text: 'Harvest 6 crops from your fields', need: 6, reward: 40 },
  { id: 'animal',  text: 'Collect 4 animal goods (eggs, milk or wool)', need: 4, reward: 50 },
  { id: 'sell',    text: 'Sell goods to a merchant at the station', need: 1, reward: 60 },
  { id: 'build',   text: 'Build any workshop (press B, place it anywhere)', need: 1, reward: 80 },
  { id: 'craft',   text: 'Craft 3 finished goods in a workshop', need: 3, reward: 100 },
  { id: 'horse',   text: 'Tame the wild pony with carrots, then ride it', need: 1, reward: 120 },
  { id: 'rich',    text: 'Reach 1,500 coins — a thriving little island!', need: 1500, reward: 200 },
];

export const NPC_LINES = {
  momo:  ['Welcome to Petal Isle! The whole island is yours to farm and build on.',
          'Merchants stop at the station twice a day. Finished goods fetch far more than raw ones!',
          'No fences around progress here — build wherever the grass is green.'],
  baker: ['Flour, egg, sugar, milk… that is a cake worth 68 coins, friend.',
          'Rain waters your crops for free. The sky is a good farmhand.'],
  fisher:['Fish bite best off the pier at dawn. Salt pans shine by the beach.',
          'Grill a fish with salt and the finished-goods merchant pays double.'],
  kid:   ['I saw a wild pony near the pasture! It loves carrots. 🥕',
          'Press Tab and click anywhere — you will walk there all by yourself!'],
};

// Worker wage per day and hire price, kept with the other economy numbers.
export const WORKER = { hire: 120, wagePerDay: 12 };

export const MERCHANT_NAMES = {
  raw:      ['Old Bram', 'Sister Wren', 'Cousin Aldo', 'Madame Fen'],
  finished: ['Lady Vesper', 'Chef Marlow', 'Countess Ilya', 'Master Tobin'],
};
