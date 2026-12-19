import type { Category, MerchantRule } from './types';

/**
 * Category tree mirroring the tracker (spec §2). Restaurants vs Takeaways,
 * Personal trainer vs Dietitian, and Medication vs Pharmacy vs Toiletries are
 * deliberately separate.
 */
export const CATEGORIES: Category[] = [
  // Debt
  { id: 'credit-card', name: 'Credit card', group: 'Debt', block: 'goal', icon: 'credit-card' },
  { id: 'bnpl', name: 'BNPL', group: 'Debt', block: 'variable', icon: 'receipt-text' },
  { id: 'car', name: 'Car', group: 'Debt', block: 'fixed', icon: 'car' },
  // Education
  { id: 'studies', name: 'Studies', group: 'Education', block: 'goal', icon: 'graduation-cap' },
  // Entertainment
  { id: 'streaming', name: 'Streaming and music', group: 'Entertainment', block: 'fixed', icon: 'tv' },
  { id: 'outings', name: 'Outings', group: 'Entertainment', block: 'variable', icon: 'ticket' },
  // Everyday
  { id: 'groceries', name: 'Groceries', group: 'Everyday', block: 'variable', icon: 'shopping-basket' },
  { id: 'restaurants', name: 'Restaurants', group: 'Everyday', block: 'variable', icon: 'utensils' },
  { id: 'takeaways', name: 'Takeaways', group: 'Everyday', block: 'variable', icon: 'sandwich' },
  { id: 'toiletries', name: 'Toiletries', group: 'Everyday', block: 'variable', icon: 'droplets' },
  { id: 'clothes', name: 'Clothes', group: 'Everyday', block: 'sinking', icon: 'shirt' },
  { id: 'shopping', name: 'Shopping', group: 'Everyday', block: 'variable', icon: 'shopping-bag' },
  // Gifts
  { id: 'gifts', name: 'Gifts', group: 'Gifts', block: 'sinking', icon: 'gift' },
  { id: 'family', name: 'Family support', group: 'Gifts', block: 'fixed', icon: 'heart' },
  // Health/medical
  { id: 'medical-aid', name: 'Medical aid', group: 'Health/medical', block: 'fixed', icon: 'shield-plus' },
  { id: 'gym', name: 'Gym', group: 'Health/medical', block: 'fixed', icon: 'dumbbell' },
  { id: 'personal-trainer', name: 'Personal trainer', group: 'Health/medical', block: 'fixed', icon: 'dumbbell' },
  { id: 'dietitian', name: 'Dietitian', group: 'Health/medical', block: 'sinking', icon: 'apple' },
  { id: 'medication', name: 'Medication', group: 'Health/medical', block: 'sinking', icon: 'pill' },
  { id: 'pharmacy', name: 'Pharmacy', group: 'Health/medical', block: 'sinking', icon: 'pill' },
  { id: 'prescription', name: 'Prescription pens', group: 'Health/medical', block: 'one_off', icon: 'syringe' },
  { id: 'health-other', name: 'Health other', group: 'Health/medical', block: 'fixed', icon: 'heart-pulse' },
  // Home
  { id: 'rent', name: 'Rent', group: 'Home', block: 'fixed', icon: 'house' },
  { id: 'cleaning', name: 'Cleaning', group: 'Home', block: 'fixed', icon: 'sparkles' },
  { id: 'home-other', name: 'Home other', group: 'Home', block: 'variable', icon: 'sofa' },
  // Insurance
  { id: 'car-insurance', name: 'Car insurance', group: 'Insurance', block: 'fixed', icon: 'shield' },
  { id: 'life-cover', name: 'Life and funeral cover', group: 'Insurance', block: 'fixed', icon: 'shield' },
  // Occasions
  { id: 'ceremonies', name: 'Ceremonies', group: 'Occasions', block: 'goal', icon: 'party-popper' },
  // Technology
  { id: 'internet', name: 'Internet', group: 'Technology', block: 'fixed', icon: 'wifi' },
  { id: 'subscriptions', name: 'Subscriptions', group: 'Technology', block: 'fixed', icon: 'repeat' },
  { id: 'phone', name: 'Phone contract', group: 'Technology', block: 'fixed', icon: 'smartphone' },
  { id: 'airtime', name: 'Airtime and data', group: 'Technology', block: 'variable', icon: 'smartphone' },
  // Transportation
  { id: 'fuel', name: 'Fuel', group: 'Transportation', block: 'variable', icon: 'fuel' },
  { id: 'tracking', name: 'Vehicle tracking', group: 'Transportation', block: 'fixed', icon: 'map-pin' },
  { id: 'transport-other', name: 'Parking and tolls', group: 'Transportation', block: 'variable', icon: 'car-front' },
  // Travel
  { id: 'travel', name: 'Travel', group: 'Travel', block: 'goal', icon: 'plane' },
  // Utilities
  { id: 'electricity', name: 'Electricity', group: 'Utilities', block: 'variable', icon: 'zap' },
  { id: 'water', name: 'Water', group: 'Utilities', block: 'fixed', icon: 'droplet' },
  // Savings
  { id: 'retirement', name: 'Retirement annuity', group: 'Savings', block: 'fixed', icon: 'piggy-bank' },
  { id: 'savings', name: 'Savings', group: 'Savings', block: 'goal', icon: 'piggy-bank' },
  // Income
  { id: 'salary', name: 'Salary', group: 'Income', block: 'income', icon: 'banknote' },
  { id: 'income-other', name: 'Other income', group: 'Income', block: 'income', icon: 'banknote' },
  { id: 'refund', name: 'Refund', group: 'Income', block: 'income', icon: 'undo-2' },
  // Transfers and fees
  { id: 'transfer', name: 'Own transfer', group: 'Transfers', block: 'transfer', icon: 'link' },
  { id: 'bank-fees', name: 'Bank fees', group: 'Fees', block: 'variable', icon: 'landmark' },
  { id: 'uncategorised', name: 'Uncategorised', group: 'Everyday', block: 'variable', icon: 'circle-help' },
];

export const CATEGORY_BY_ID = new Map(CATEGORIES.map((c) => [c.id, c]));

export function categoryName(id: string | undefined): string {
  return (id && CATEGORY_BY_ID.get(id)?.name) || 'Uncategorised';
}

/** Eating out is shown as one combined line made of these two (spec §6 screen 2). */
export const EATING_OUT = ['restaurants', 'takeaways'] as const;

/**
 * Built-in merchant rules for SA chains (spec §3 step 6.2). User rules run first.
 * Patterns are case-insensitive regex sources matched against the raw description.
 */
export const BUILTIN_RULES: MerchantRule[] = [
  // Takeaways
  ...['KFC', 'MCD|MCDONALD', 'STEERS', 'MR ?D(?:\\b|ELIVERY| FOOD)', 'UBER ?EATS', 'DEBONAIRS', 'ROMAN.?S PIZZA', 'NANDO', 'WIMPY', 'BURGER KING', 'FISHAWAYS', 'CHICKEN LICKEN', 'PEDROS', 'GALITOS', 'DOMINO'].map(
    (p, i): MerchantRule => ({ id: `b-take-${i}`, pattern: p, categoryId: 'takeaways', createdFrom: 'builtin' }),
  ),
  // Restaurants
  ...['SPUR', 'MOZAMBIK', 'GUSTO', 'MUGG ?(&|AND)? ?BEAN', 'OCEAN BASKET', 'TASHAS', 'PANAROTTIS', 'COL.?CACCHIO', 'RJ.?S', 'JOHN DORY', 'CAFE', 'RESTAURANT', 'BISTRO', 'GRILL'].map(
    (p, i): MerchantRule => ({ id: `b-rest-${i}`, pattern: p, categoryId: 'restaurants', createdFrom: 'builtin' }),
  ),
  // Fuel
  ...['SHELL', 'ENGEN', 'SASOL', 'BP ', 'CALTEX', 'TOTAL ?ENERGIES', 'ASTRON'].map(
    (p, i): MerchantRule => ({ id: `b-fuel-${i}`, pattern: p, categoryId: 'fuel', createdFrom: 'builtin' }),
  ),
  // Groceries
  ...['WOOLWORTHS', 'WOOLIES', 'PNP|PICK ?N ?PAY', 'CHECKERS', 'SHOPRITE', 'SPAR\\b', 'FLM', 'FOOD LOVER', 'USAVE', 'BOXER', 'OK FOODS', 'SIXTY60'].map(
    (p, i): MerchantRule => ({ id: `b-groc-${i}`, pattern: p, categoryId: 'groceries', createdFrom: 'builtin' }),
  ),
  // Pharmacy (prompt to split)
  ...['CLICKS', 'DIS-?CHEM', 'MEDIRITE'].map(
    (p, i): MerchantRule => ({ id: `b-pharm-${i}`, pattern: p, categoryId: 'pharmacy', createdFrom: 'builtin' }),
  ),
  // Airtime
  ...['VODACOM', 'MTN', 'CELL ?C', 'TELKOM MOBILE', 'AIRTIME', 'PREPAID DATA'].map(
    (p, i): MerchantRule => ({ id: `b-air-${i}`, pattern: p, categoryId: 'airtime', createdFrom: 'builtin' }),
  ),
  // BNPL
  ...['PAYJUSTNOW|PAY JUST NOW', 'PAYFLEX', 'HAPPY ?PAY', 'MOBICRED'].map(
    (p, i): MerchantRule => ({ id: `b-bnpl-${i}`, pattern: p, categoryId: 'bnpl', createdFrom: 'builtin' }),
  ),
  // Electricity
  { id: 'b-elec-0', pattern: 'PREPAID ELEC|ELECTRICITY|ESKOM|CITY POWER', categoryId: 'electricity', createdFrom: 'builtin' },
  // Common debit orders
  { id: 'b-fed', pattern: 'FEDHEALTH', categoryId: 'medical-aid', createdFrom: 'builtin' },
  { id: 'b-net', pattern: 'NETSTAR', categoryId: 'tracking', createdFrom: 'builtin' },
  { id: 'b-sant', pattern: 'SANTAM', categoryId: 'car-insurance', createdFrom: 'builtin' },
  { id: 'b-sanlam', pattern: 'SANLAM', categoryId: 'life-cover', createdFrom: 'builtin' },
  { id: 'b-funeral', pattern: 'FUNERAL|AVBOB|OLD MUTUAL', categoryId: 'life-cover', createdFrom: 'builtin' },
  { id: 'b-sygnia', pattern: 'SYGNIA', categoryId: 'retirement', createdFrom: 'builtin' },
  { id: 'b-apple', pattern: 'APPLE\\.COM|APPLE COM|ITUNES', categoryId: 'subscriptions', createdFrom: 'builtin' },
  { id: 'b-yt', pattern: 'YOUTUBE|GOOGLE ?\\*?YOUTUBE', categoryId: 'streaming', createdFrom: 'builtin' },
  { id: 'b-spot', pattern: 'SPOTIFY|APPLE ?MUSIC|DEEZER', categoryId: 'streaming', createdFrom: 'builtin' },
  { id: 'b-netflix', pattern: 'NETFLIX|SHOWMAX|DSTV|DISNEY', categoryId: 'streaming', createdFrom: 'builtin' },
  { id: 'b-takealot', pattern: 'TAKEALOT', categoryId: 'shopping', createdFrom: 'builtin' },
  { id: 'b-gym', pattern: 'VIRGIN ACTIVE|PLANET FITNESS|GYM', categoryId: 'gym', createdFrom: 'builtin' },
  { id: 'b-absavf', pattern: 'ABSA ?VEH|ABSA ?VF|VEHICLE FIN', categoryId: 'car', createdFrom: 'builtin' },
  { id: 'b-fees', pattern: '^(MONTHLY (ACCOUNT )?FEE|SERVICE FEE|SMS NOTIFICATION|.*\\bFEE\\b)', categoryId: 'bank-fees', createdFrom: 'builtin' },
  { id: 'b-salary', pattern: 'SALARY|SAL\\b|PAYROLL', categoryId: 'salary', createdFrom: 'builtin' },
];
