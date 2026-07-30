// Copy of src/lib/groceryCategories.js -- Edge Functions deploy as an
// isolated bundle from this directory, so this can't just import the
// frontend copy. Keep the two in sync by hand if the rules change.

const HOUSEHOLD_WORDS = [
  'napkin', 'tissue', 'soap', 'detergent', 'bleach', 'sponge', 'battery',
  'batteries', 'bulb', 'deodorant', 'shampoo', 'conditioner', 'toothpaste',
  'toothbrush', 'floss', 'razor', 'diaper', 'wipe', 'sunscreen', 'vitamin',
  'foil', 'lightbulb',
]
const HOUSEHOLD_PHRASES = [
  'paper towel', 'toilet paper', 'trash bag', 'garbage bag', 'ziploc',
  'plastic wrap', 'aluminum foil', 'dish soap', 'laundry', 'fabric softener',
  'air freshener', 'band-aid', 'band aid', 'cleaning', 'cleaner',
]

const MEAT_WORDS = [
  'chicken', 'beef', 'pork', 'turkey', 'ham', 'bacon', 'sausage', 'steak',
  'salmon', 'shrimp', 'tilapia', 'tuna', 'cod', 'fish', 'meat', 'ribs',
  'brisket', 'lamb', 'meatball', 'hotdog', 'pepperoni', 'salami', 'chorizo',
]
const MEAT_PHRASES = ['ground beef', 'ground turkey', 'ground pork', 'deli meat']

const DAIRY_WORDS = [
  'milk', 'cheese', 'yogurt', 'butter', 'cream', 'egg', 'buttermilk',
  'margarine', 'mozzarella', 'cheddar', 'parmesan',
]
const DAIRY_PHRASES = [
  'sour cream', 'cream cheese', 'cottage cheese', 'whipped cream',
  'half and half', 'ice cream', 'almond milk', 'oat milk', 'soy milk',
]

const PRODUCE_WORDS = [
  'apple', 'banana', 'orange', 'grape', 'lemon', 'lime', 'avocado', 'tomato',
  'potato', 'onion', 'garlic', 'carrot', 'celery', 'lettuce', 'spinach',
  'kale', 'broccoli', 'cauliflower', 'cucumber', 'pepper', 'mushroom',
  'zucchini', 'squash', 'corn', 'berry', 'berries', 'melon', 'watermelon',
  'cantaloupe', 'pineapple', 'mango', 'peach', 'pear', 'plum', 'cherry',
  'cherries', 'basil', 'cilantro', 'parsley', 'mint', 'ginger', 'cabbage',
  'asparagus', 'beet', 'radish', 'scallion', 'shallot', 'leek', 'artichoke',
  'fruit', 'vegetable', 'produce', 'herbs', 'eggplant',
]
const PRODUCE_PHRASES = [
  'bell pepper', 'green beans', 'sweet potato', 'green onion',
]

const PANTRY_WORDS = [
  'bread', 'pasta', 'rice', 'flour', 'sugar', 'cereal', 'oats', 'oatmeal',
  'bean', 'soup', 'ketchup', 'mustard', 'mayo', 'mayonnaise', 'oil',
  'vinegar', 'salt', 'honey', 'syrup', 'jam', 'jelly', 'cracker', 'chip',
  'cookie', 'snack', 'granola', 'coffee', 'tea', 'juice', 'soda', 'water',
  'chocolate', 'yeast', 'cornstarch', 'broth', 'stock', 'tortilla', 'salsa',
  'nut', 'almond', 'cashew', 'walnut', 'pecan', 'raisin', 'popcorn',
  'pretzel', 'seasoning', 'spice', 'sauce',
]
const PANTRY_PHRASES = ['peanut butter', 'nut butter', 'pasta sauce', 'baking soda', 'baking powder']

function normalizeWords(text: string): string[] {
  return text.toLowerCase().replace(/[^a-z\s]/g, ' ').split(/\s+/).filter(Boolean)
}

function singularize(word: string): string {
  if (word.endsWith('ies')) return word.slice(0, -3) + 'y'
  if (word.endsWith('es')) return word.slice(0, -2)
  if (word.endsWith('s') && !word.endsWith('ss')) return word.slice(0, -1)
  return word
}

function matchesPhrase(text: string, phrases: string[]): boolean {
  const lower = text.toLowerCase()
  return phrases.some(p => lower.includes(p))
}

function matchesWord(text: string, words: string[]): boolean {
  const wordSet = new Set(words)
  return normalizeWords(text).some(w => wordSet.has(w) || wordSet.has(singularize(w)))
}

const RULES: Array<[string, string[], string[]]> = [
  ['Household', HOUSEHOLD_WORDS, HOUSEHOLD_PHRASES],
  ['Meat & Seafood', MEAT_WORDS, MEAT_PHRASES],
  ['Dairy & Eggs', DAIRY_WORDS, DAIRY_PHRASES],
  ['Produce', PRODUCE_WORDS, PRODUCE_PHRASES],
  ['Pantry', PANTRY_WORDS, PANTRY_PHRASES],
]

export function guessGroceryCategory(text: string): string {
  for (const [category, , phrases] of RULES) {
    if (matchesPhrase(text, phrases)) return category
  }
  for (const [category, words] of RULES) {
    if (matchesWord(text, words)) return category
  }
  return 'Other'
}
