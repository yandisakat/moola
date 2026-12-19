import {
  Apple, Banknote, Bell, Calendar, CalendarClock, Car, CarFront, ChartLine, Check, ChevronLeft, ChevronRight,
  CircleAlert, CircleCheck, CircleHelp, Clock, CreditCard, Download, Droplet, Droplets, Dumbbell, Ellipsis,
  FileCheck, FileUp, Fingerprint, Fuel, Gift, GraduationCap, Heart, HeartPulse, Hourglass, House, Landmark, Leaf,
  Link, List, ListChecks, Lock, MapPin, MoveRight, PartyPopper, PiggyBank, Pill, Plane, Plus, Receipt,
  ReceiptText, RefreshCcw, Repeat, Sandwich, Scale, Search, Settings, Shield, ShieldPlus, Shirt, ShoppingBag,
  ShoppingBasket, Smartphone, Sofa, Sparkles, Split, Syringe, Target, Ticket, Trash2, TrendingUp, Tv, Undo2, Upload,
  Presentation, User, Utensils, Wallet, Wifi, X, Zap, type LucideIcon, type LucideProps,
} from 'lucide-react';

/**
 * Named icon registry. Only these icons are bundled (importing lucide's whole
 * `icons` map would defeat tree-shaking). Domain data refers to icons by name.
 */
const ICONS: Record<string, LucideIcon> = {
  apple: Apple, banknote: Banknote, bell: Bell, calendar: Calendar, 'calendar-clock': CalendarClock, car: Car,
  'car-front': CarFront, 'chart-line': ChartLine, check: Check, 'chevron-left': ChevronLeft,
  'chevron-right': ChevronRight, 'circle-alert': CircleAlert, 'circle-check': CircleCheck, 'circle-help': CircleHelp,
  clock: Clock, 'credit-card': CreditCard, download: Download, droplet: Droplet, droplets: Droplets,
  dumbbell: Dumbbell, ellipsis: Ellipsis, 'file-check': FileCheck, 'file-up': FileUp, fingerprint: Fingerprint,
  fuel: Fuel, gift: Gift, 'graduation-cap': GraduationCap, heart: Heart, 'heart-pulse': HeartPulse,
  hourglass: Hourglass, house: House, landmark: Landmark, leaf: Leaf, link: Link, list: List,
  'list-checks': ListChecks, lock: Lock, 'map-pin': MapPin, 'move-right': MoveRight, 'party-popper': PartyPopper,
  'piggy-bank': PiggyBank, pill: Pill, plane: Plane, plus: Plus, presentation: Presentation, receipt: Receipt,
  'receipt-text': ReceiptText,
  'refresh-ccw': RefreshCcw, repeat: Repeat, sandwich: Sandwich, scale: Scale, search: Search, settings: Settings,
  shield: Shield, 'shield-plus': ShieldPlus, shirt: Shirt, 'shopping-bag': ShoppingBag,
  'shopping-basket': ShoppingBasket, smartphone: Smartphone, sofa: Sofa, sparkles: Sparkles, split: Split,
  syringe: Syringe, target: Target, ticket: Ticket, trash: Trash2, 'trending-up': TrendingUp, tv: Tv,
  'undo-2': Undo2, upload: Upload, user: User, utensils: Utensils, wallet: Wallet, wifi: Wifi, x: X, zap: Zap,
};

export function Icon({ name, ...props }: { name: string } & LucideProps) {
  const C = ICONS[name] ?? CircleHelp;
  return <C strokeWidth={2.25} aria-hidden="true" {...props} />;
}
