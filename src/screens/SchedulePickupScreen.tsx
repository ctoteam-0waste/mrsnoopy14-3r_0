import React, { useState, useMemo, useCallback, useEffect, useRef } from 'react';
import { View, Text, ScrollView, StatusBar, TouchableOpacity, TextInput, KeyboardAvoidingView, Platform, Image, Animated, ActivityIndicator, useWindowDimensions } from 'react-native';
import { getToken } from '../utils/tokenStore';
import { showAlert } from '../utils/alert';
import { showRedeemInfoOnce } from '../utils/redeemInfo';
import { trackEvent } from '../utils/analytics';
import { getStableUserSuffix } from '../utils/userId';
import { AddressSearch, AddressDetails } from '../components/shared/AddressSearch';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { ChevronLeft, MapPin, CheckCircle2, PackageOpen, Plus, FileText, Magnet, Droplets, Wine, Smartphone, Building2 } from 'lucide-react-native';
import { KarmaCoin } from '../components/shared/KarmaCoin';
import { PhoneVerificationModal } from '../components/shared/PhoneVerificationModal';
import { LinearGradient } from 'expo-linear-gradient';
import { CupSoda, ShoppingBag, Archive, Newspaper as NewsIcon, BookOpen, Database, Cog, Utensils, Activity, Laptop, Cable, Tv, Battery, Shirt, Fan, AirVent, WashingMachine, Refrigerator, Flame, Home as HomeIcon, Briefcase } from 'lucide-react-native';
import { addressService, SavedAddress, AddressLabel } from '../services/address';
import { catalogueService } from '../services/catalogue';
import { bookingService } from '../services/booking';
import { b2bService, B2BInfo, isOfficeBooking } from '../services/b2b';
import * as Location from 'expo-location';
import { useTheme, makeStyles } from '../theme';
import { StatusBarFiller } from '../components/shared/StatusBarFiller';
import { rememberBooking, cachedBooking } from '../utils/bookingCache';
import { festival, festiveHeaderColors, festiveEdge, festiveMultiplier, festiveStatusColor } from '../theme/festival';
import { FestiveHeaderDecor, FestiveOfferChip, FestiveFigure, FestiveStrip, FestiveTree } from '../components/festive/Festival';
import { remoteImage } from '../utils/remoteImage';
import { formatNumber } from '../utils/numberFormat';

const CARD_MARGIN = 8;
// Longest special instruction a booking can carry.
const INSTRUCTIONS_MAX = 250;
const GRID_PAD = 12;
// Columns and card width come from the grid's measured width, not the screen width read
// once at start-up: on iPad the window can change (rotation, Split View) and fixed-width
// cards then wrapped into one narrow column. 2 on phones, 3–4 on tablets and desktop.
function gridLayout(gridWidth: number) {
  const inner = Math.max(0, gridWidth - GRID_PAD * 2);
  const cols = inner >= 760 ? 4 : inner >= 540 ? 3 : 2;
  return { cols, cardWidth: Math.floor(inner / cols - CARD_MARGIN * 2) };
}

// Waste catalogue — 10 categories. category/subCategory strings are sent to the
// backend exactly as written here and are matched there by exact string
// (booking.service.js), so renaming anything here breaks booking + verify.
// name is what the user sees; backendName is the enum value the booking API
// accepts (renaming those requires a backend change first).
const CATEGORIES = [
  { id: '5', name: 'Appliances', backendName: 'Home Appliances & Electronics', color: '#8b5cf6', icon: Tv },
  { id: '1', name: 'E-Waste', backendName: 'Phones & Computers', color: '#0ea5e9', icon: Smartphone },
  { id: '2', name: 'Mixed E-Waste', backendName: 'Mixed E-Waste', color: '#14b8a6', icon: Cable },
  { id: '9', name: 'Plastic', backendName: 'Plastic', color: '#3b82f6', icon: Droplets },
  { id: '4', name: 'Paper', backendName: 'Paper', color: '#84cc16', icon: FileText },
  { id: '8', name: 'Metal', backendName: 'Metals', color: '#64748b', icon: Magnet },
  { id: '3', name: 'Glass', backendName: 'Glass', color: '#059669', icon: Wine },
  { id: '6', name: 'Batteries', backendName: 'Batteries', color: '#ef4444', icon: Battery },
  { id: '7', name: 'Shoes', backendName: 'Footwear', color: '#f59e0b', icon: ShoppingBag },
  { id: '10', name: 'Textiles', backendName: 'Textile Waste', color: '#ec4899', icon: Shirt },
];

const ADDRESS_LABEL_ICONS: Record<string, any> = { Home: HomeIcon, Work: Briefcase, Other: MapPin };

const CONDITIONS = ['Working', 'Not Working'] as const;
type Condition = typeof CONDITIONS[number];

type CatalogueItem = {
  id: string;
  catId: string;
  subCategory: string;             // exact backend name (sent in the booking payload)
  label?: string;                  // friendlier display name; falls back to subCategory
  unit: 'kg' | 'piece';
  coins?: number;                  // items without a condition dropdown
  coinsWorking?: number;           // condition items
  coinsNotWorking?: number;        // condition items
  hasCondition?: boolean;
  minQty?: number;                 // in `unit` terms — e.g. Battery = 1 kg
  itemIcon: any;
  // Real product photo. Accepts a local require(...) or a { uri } remote image.
  // When absent, the card falls back to itemIcon.
  image?: any;
};

// Items with a Working / Not Working dropdown carry coinsWorking + coinsNotWorking.
// Everything else carries a single coins value. Broken glass is not accepted, so
// it is intentionally left out of the catalogue.
// `image` (optional) shows a real product photo; when absent the card uses itemIcon.
const ALL_ITEMS: CatalogueItem[] = [
  // 1. Phones & Computers (piece, condition)
  { id: 'pc1', catId: '1', subCategory: 'Laptop', unit: 'piece', hasCondition: true, coinsWorking: 10000, coinsNotWorking: 3000, itemIcon: Laptop, image: require('../../assets/catalogue/laptop.jpg') },
  { id: 'pc2', catId: '1', subCategory: 'Desktop', unit: 'piece', hasCondition: true, coinsWorking: 2000, coinsNotWorking: 1000, itemIcon: Cog, image: require('../../assets/catalogue/desktop.jpg') },
  { id: 'pc3', catId: '1', subCategory: 'Monitor (LCD/LED)', unit: 'piece', hasCondition: true, coinsWorking: 4000, coinsNotWorking: 1000, itemIcon: Tv, image: require('../../assets/catalogue/monitor.jpg') },
  // Printer split (Inkjet/LaserJet) disabled until backend seeds them — backend has single 'Printer'.
  { id: 'pc4', catId: '1', subCategory: 'Printer', unit: 'piece', hasCondition: true, coinsWorking: 6000, coinsNotWorking: 1000, itemIcon: Archive, image: require('../../assets/catalogue/printer.jpg') },
  { id: 'pc5', catId: '1', subCategory: 'Tablet', unit: 'piece', hasCondition: true, coinsWorking: 2000, coinsNotWorking: 1000, itemIcon: Smartphone, image: require('../../assets/catalogue/tablet.jpg') },
  { id: 'pc6', catId: '1', subCategory: 'Branded Smartphone', unit: 'piece', hasCondition: true, coinsWorking: 10000, coinsNotWorking: 1000, itemIcon: Smartphone, image: require('../../assets/catalogue/branded-smartphone.jpg') },
  { id: 'pc7', catId: '1', subCategory: 'Non-Branded Smartphone', unit: 'piece', hasCondition: true, coinsWorking: 5000, coinsNotWorking: 1000, itemIcon: Smartphone, image: require('../../assets/catalogue/non-branded-smartphone.jpg') },
  { id: 'pc8', catId: '1', subCategory: 'Keyboard', unit: 'piece', hasCondition: true, coinsWorking: 100, coinsNotWorking: 50, itemIcon: Cable, image: require('../../assets/catalogue/keyboard.jpg') },
  { id: 'pc9', catId: '1', subCategory: 'Mouse', unit: 'piece', hasCondition: true, coinsWorking: 100, coinsNotWorking: 10, itemIcon: Cable, image: require('../../assets/catalogue/mouse.jpg') },
  { id: 'pc10', catId: '1', subCategory: 'Touchpad Phone', unit: 'piece', hasCondition: true, coinsWorking: 200, coinsNotWorking: 100, itemIcon: Smartphone, image: require('../../assets/catalogue/touchpad-phone.jpg') },
  // Smartwatch / wearables disabled until backend seeds them (not in live catalogue yet).

  // 2. Mixed E-Waste (kg)
  { id: 'me1', catId: '2', subCategory: 'Mixed E-waste', unit: 'kg', coins: 300, itemIcon: Cable, image: remoteImage('https://upload.wikimedia.org/wikipedia/commons/thumb/9/97/Keyboards_and_mice_in_pile_of_ewaste.jpg/500px-Keyboards_and_mice_in_pile_of_ewaste.jpg') },

  // 3. Glass (kg) — Broken Glass is not accepted, so it is omitted
  { id: 'gl1', catId: '3', subCategory: 'Beer Bottles', unit: 'kg', coins: 20, itemIcon: Wine, image: require('../../assets/catalogue/beer-bottles.jpg') },
  { id: 'gl2', catId: '3', subCategory: 'Soft Drink Bottles', unit: 'kg', coins: 20, itemIcon: CupSoda, image: require('../../assets/catalogue/soft-drink-bottles.jpg') },
  { id: 'gl3', catId: '3', subCategory: 'Wine Bottles', unit: 'kg', coins: 20, itemIcon: Wine, image: require('../../assets/catalogue/wine-bottles.jpg') },
  { id: 'gl4', catId: '3', subCategory: 'Glass Jars', unit: 'kg', coins: 20, itemIcon: Archive, image: require('../../assets/catalogue/glass-jars.jpg') },
  // Window Glass disabled until backend seeds it.
  { id: 'gl5', catId: '3', subCategory: 'Other Glass', unit: 'kg', coins: 10, itemIcon: Wine, image: require('../../assets/catalogue/other-glass.jpg') },

  // 4. Paper (kg)
  { id: 'pa1', catId: '4', subCategory: 'Newspapers', unit: 'kg', coins: 120, itemIcon: NewsIcon, image: require('../../assets/catalogue/newspapers.jpg') },
  { id: 'pa2', catId: '4', subCategory: 'Cardboard', unit: 'kg', coins: 80, itemIcon: PackageOpen, image: require('../../assets/catalogue/cardboard.jpg') },
  { id: 'pa3', catId: '4', subCategory: 'Magazines / Books', unit: 'kg', coins: 120, itemIcon: BookOpen, image: require('../../assets/catalogue/magazines-books.jpg') },
  { id: 'pa4', catId: '4', subCategory: 'Other Paper', unit: 'kg', coins: 40, itemIcon: FileText, image: require('../../assets/catalogue/other-paper.jpg') },

  // 5. Home Appliances & Electronics (piece, condition)
  { id: 'ap1', catId: '5', subCategory: 'TV (Below 40")', unit: 'piece', hasCondition: true, coinsWorking: 10000, coinsNotWorking: 2000, itemIcon: Tv, image: require('../../assets/catalogue/tv-below-40.jpg') },
  { id: 'ap2', catId: '5', subCategory: 'TV (40" & Above)', unit: 'piece', hasCondition: true, coinsWorking: 20000, coinsNotWorking: 2500, itemIcon: Tv, image: require('../../assets/catalogue/tv-above-40.jpg') },
  { id: 'ap3', catId: '5', subCategory: 'Refrigerator (Above 300L)', unit: 'piece', hasCondition: true, coinsWorking: 20000, coinsNotWorking: 5000, itemIcon: Refrigerator, image: require('../../assets/catalogue/fridge-above-300l.jpg') },
  { id: 'ap4', catId: '5', subCategory: 'Refrigerator (Below 300L)', unit: 'piece', hasCondition: true, coinsWorking: 15000, coinsNotWorking: 2500, itemIcon: Refrigerator, image: require('../../assets/catalogue/fridge-below-300l.jpg') },
  { id: 'ap5', catId: '5', subCategory: 'Automatic Washing Machine', unit: 'piece', hasCondition: true, coinsWorking: 10000, coinsNotWorking: 2000, itemIcon: WashingMachine, image: require('../../assets/catalogue/automatic-washing-machine.jpg') },
  { id: 'ap6', catId: '5', subCategory: 'Semi-Automatic Washing Machine', unit: 'piece', hasCondition: true, coinsWorking: 8000, coinsNotWorking: 1500, itemIcon: WashingMachine, image: remoteImage('https://upload.wikimedia.org/wikipedia/commons/thumb/9/95/A_collection_of_washing_machines_in_a_laundry_shop.jpg/500px-A_collection_of_washing_machines_in_a_laundry_shop.jpg') },
  { id: 'ap7', catId: '5', subCategory: 'Branded Air Conditioner', unit: 'piece', hasCondition: true, coinsWorking: 80000, coinsNotWorking: 10000, itemIcon: AirVent, image: require('../../assets/catalogue/branded-ac.jpg') },
  { id: 'ap8', catId: '5', subCategory: 'Geyser', unit: 'piece', hasCondition: true, coinsWorking: 10000, coinsNotWorking: 1000, itemIcon: Flame, image: require('../../assets/catalogue/geyser.jpg') },
  { id: 'ap9', catId: '5', subCategory: 'Ceiling Fan', unit: 'piece', hasCondition: true, coinsWorking: 5000, coinsNotWorking: 1050, itemIcon: Fan, image: require('../../assets/catalogue/ceiling-fan.jpg') },
  { id: 'ap10', catId: '5', subCategory: 'Other Large Appliances', unit: 'piece', hasCondition: true, coinsWorking: 15000, coinsNotWorking: 2500, itemIcon: Cog, image: require('../../assets/catalogue/other-large-appliances.jpg') },

  // 6. Batteries (kg) — minimum 1 kg
  // Battery split (Lithium-ion/Lead-Acid/Dry Cell) disabled until backend seeds them — backend has single 'Battery'.
  { id: 'ba1', catId: '6', subCategory: 'Battery', unit: 'kg', coins: 200, minQty: 1, itemIcon: Battery, image: require('../../assets/catalogue/battery.jpg') },

  // 7. Footwear (piece)
  { id: 'sh1', catId: '7', subCategory: 'Branded', unit: 'piece', coins: 2000, itemIcon: ShoppingBag, image: require('../../assets/catalogue/branded-shoes.jpg') },
  { id: 'sh2', catId: '7', subCategory: 'Non-Branded', unit: 'piece', coins: 500, itemIcon: ShoppingBag, image: require('../../assets/catalogue/non-branded-shoes.jpg') },

  // 8. Metals (kg)
  { id: 'mt1', catId: '8', subCategory: 'Aluminium', unit: 'kg', coins: 500, itemIcon: Database, image: require('../../assets/catalogue/aluminium.jpg') },
  { id: 'mt2', catId: '8', subCategory: 'Copper Wire', unit: 'kg', coins: 800, itemIcon: Activity, image: require('../../assets/catalogue/copper-wire.jpg') },
  { id: 'mt3', catId: '8', subCategory: 'Iron', unit: 'kg', coins: 100, itemIcon: Cog, image: require('../../assets/catalogue/iron.jpg') },
  { id: 'mt4', catId: '8', subCategory: 'Steel/Utensils', unit: 'kg', coins: 100, itemIcon: Utensils, image: require('../../assets/catalogue/steel-utensils.jpg') },
  // Brass disabled until backend seeds it.
  { id: 'mt5', catId: '8', subCategory: 'Other Metals', unit: 'kg', coins: 100, itemIcon: Magnet, image: require('../../assets/catalogue/other-metals.jpg') },

  // 9. Plastic (kg)
  { id: 'pl1', catId: '9', subCategory: 'PET Bottles', unit: 'kg', coins: 100, itemIcon: CupSoda, image: require('../../assets/catalogue/pet-bottles.jpg') },
  { id: 'pl2', catId: '9', subCategory: 'Hard Plastic (HDPE/PP)', unit: 'kg', coins: 150, itemIcon: Archive, image: require('../../assets/catalogue/hard-plastic.jpg') },
  { id: 'pl5', catId: '9', subCategory: 'LDPE', unit: 'kg', coins: 200, itemIcon: Droplets, image: require('../../assets/catalogue/ldpe.jpg') },
  // ABS / Nylon / TPU disabled until backend seeds them.
  { id: 'pl3', catId: '9', subCategory: 'Thermocol', unit: 'kg', coins: 30, itemIcon: PackageOpen, image: require('../../assets/catalogue/thermocol.jpg') },
  { id: 'pl4', catId: '9', subCategory: 'Other Plastic', unit: 'kg', coins: 10, itemIcon: Droplets, image: require('../../assets/catalogue/other-plastic.jpg') },

  // 10. Textile Waste (kg) — matches live backend catalogue
  { id: 'tx1', catId: '10', subCategory: 'Grade 1 Clothing', label: 'Branded Usable Clothes', unit: 'kg', coins: 150, itemIcon: Shirt, image: require('../../assets/catalogue/grade-1-clothing.jpg') },
  { id: 'tx2', catId: '10', subCategory: 'Grade 2 Clothing', label: 'Non-Usable Clothes', unit: 'kg', coins: 100, itemIcon: Shirt, image: require('../../assets/catalogue/grade-2-clothing.jpg') },
  { id: 'tx3', catId: '10', subCategory: 'Jeans', unit: 'kg', coins: 100, itemIcon: Shirt, image: require('../../assets/catalogue/jeans.jpg') },
  { id: 'tx4', catId: '10', subCategory: 'Premium Sarees', unit: 'kg', coins: 500, itemIcon: Shirt, image: require('../../assets/catalogue/premium-sarees.jpg') },
  { id: 'tx5', catId: '10', subCategory: 'Non-Premium Sarees', unit: 'kg', coins: 100, itemIcon: Shirt, image: require('../../assets/catalogue/non-premium-sarees.jpg') },
  { id: 'tx6', catId: '10', subCategory: 'Cartons', unit: 'kg', coins: 100, itemIcon: PackageOpen, image: require('../../assets/catalogue/cardboard.jpg') },
  { id: 'tx7', catId: '10', subCategory: 'Other Textiles', unit: 'kg', coins: 50, itemIcon: Shirt, image: require('../../assets/catalogue/other-textiles.jpg') },
];

const unitLabel = (unit: string) => (unit === 'kg' ? 'per kg' : 'per piece');

// Backend rejects bookings under this estimated value, regardless of item count.
const MIN_ORDER_VALUE = 1000;
// Most of one item a booking may carry, in its own unit (backend limit).
const MAX_QTY = 1000;

// Working / Not Working switch. Tapping anywhere flips it; the thumb slides to
// the active side so the current condition is readable at a glance.
function ConditionToggle({ value, onChange }: { value: Condition; onChange: (c: Condition) => void }) {
  const styles = useStyles();
  const isWorking = value === 'Working';
  const slide = useRef(new Animated.Value(isWorking ? 0 : 1)).current;

  useEffect(() => {
    Animated.timing(slide, {
      toValue: isWorking ? 0 : 1,
      duration: 160,
      useNativeDriver: false,
    }).start();
  }, [isWorking, slide]);

  return (
    <TouchableOpacity
      activeOpacity={0.85}
      onPress={() => onChange(isWorking ? 'Not Working' : 'Working')}
      style={styles.toggleTrack}
      accessibilityRole="switch"
      accessibilityState={{ checked: isWorking }}
      accessibilityLabel={`Condition: ${value}`}
    >
      <Animated.View
        style={[
          styles.toggleThumb,
          {
            left: slide.interpolate({ inputRange: [0, 1], outputRange: ['2%', '50%'] }),
            backgroundColor: isWorking ? '#16a34a' : '#64748b',
          },
        ]}
      />
      <View style={styles.toggleHalf}>
        <Text style={[styles.toggleLabel, isWorking && styles.toggleLabelOn]}>Working</Text>
      </View>
      <View style={styles.toggleHalf}>
        <Text style={[styles.toggleLabel, !isWorking && styles.toggleLabelOn]}>Not Working</Text>
      </View>
    </TouchableOpacity>
  );
}

// A condition item stores each variant separately in the cart via a suffixed key.
const condSuffix = (c: Condition) => (c === 'Working' ? 'W' : 'N');
const makeCartKey = (item: CatalogueItem, cond: Condition) => (item.hasCondition ? `${item.id}__${condSuffix(cond)}` : item.id);
const parseCartKey = (key: string): { id: string; condition?: Condition } => {
  const [id, suf] = key.split('__');
  return { id, condition: suf === 'W' ? 'Working' : suf === 'N' ? 'Not Working' : undefined };
};
const rateFor = (item: CatalogueItem, condition?: Condition) =>
  item.hasCondition ? (condition === 'Not Working' ? item.coinsNotWorking || 0 : item.coinsWorking || 0) : item.coins || 0;

// Start hour (24h) of each time slot below — used to decide whether today still
// has a bookable slot left.
// Take per-unit rates from the live catalogue so a rate change shows without an app
// update. Working / Not Working items keep their built-in rates. Returns true if any
// rate changed.
function applyLiveRates(catalogue: any[]): boolean {
  let changed = false;
  for (const cat of catalogue) {
    const local = CATEGORIES.find((k) => k.backendName === cat?.category);
    if (!local) continue;
    for (const sub of cat?.subCategories || []) {
      const rate = sub?.karmaCoinsPerUnit;
      if (typeof rate !== 'number' || rate <= 0) continue;
      const item = ALL_ITEMS.find((i) => i.catId === local.id && i.subCategory === sub?.name && !i.hasCondition);
      if (item && item.coins !== rate) { item.coins = rate; changed = true; }
    }
  }
  return changed;
}

// A company's items at one office, keyed by local item id: the rate per item (and
// per condition), the conditions it takes and its own minimum quantity.
type OfficeList = {
  officeId: string;
  rates: Record<string, number>;
  conds: Record<string, Condition[]>;
  minQty: Record<string, number>;
};
const rateKey = (item: CatalogueItem, condition?: Condition) =>
  `${item.id}|${item.hasCondition ? condition || 'Working' : ''}`;

function buildOfficeList(officeId: string, catalogue: any[]): OfficeList {
  const list: OfficeList = { officeId, rates: {}, conds: {}, minQty: {} };
  for (const cat of catalogue) {
    const local = CATEGORIES.find((k) => k.backendName === cat?.category);
    if (!local) continue;
    for (const sub of cat?.subCategories || []) {
      const item = ALL_ITEMS.find((i) => i.catId === local.id && i.subCategory === sub?.name);
      if (!item) continue;
      if (item.hasCondition) {
        const conds: Condition[] = [];
        for (const c of sub?.conditions || []) {
          const cond: Condition | null = c?.condition === 'Working' ? 'Working' : c?.condition === 'Not Working' ? 'Not Working' : null;
          if (!cond || typeof c?.karmaCoinsPerUnit !== 'number') continue;
          conds.push(cond);
          list.rates[rateKey(item, cond)] = c.karmaCoinsPerUnit;
        }
        if (!conds.length) continue;
        list.conds[item.id] = conds;
      } else {
        if (typeof sub?.karmaCoinsPerUnit !== 'number') continue;
        list.rates[rateKey(item)] = sub.karmaCoinsPerUnit;
      }
      if (typeof sub?.minQuantity === 'number' && sub.minQuantity > 0) list.minQty[item.id] = sub.minQuantity;
    }
  }
  return list;
}

// Edit mode: rebuild the cart from a booking's categories. Lines the catalogue no
// longer offers can't be shown, so they are kept as they are and sent back unchanged.
function cartFromBooking(categories: any[]) {
  const cart: Record<string, number> = {};
  const condition: Record<string, Condition> = {};
  const kept: any[] = [];
  (Array.isArray(categories) ? categories : []).forEach((c) => {
    const cat = CATEGORIES.find((k) => k.backendName === c?.category);
    const item = cat && ALL_ITEMS.find((i) => i.catId === cat.id && i.subCategory === c?.subCategory);
    const qty = Number(c?.quantity) || 0;
    if (!item || qty <= 0) { if (c) kept.push(c); return; }
    const cond: Condition = c?.condition === 'Not Working' ? 'Not Working' : 'Working';
    const key = makeCartKey(item, cond);
    cart[key] = (cart[key] || 0) + qty;
    if (item.hasCondition) condition[item.id] = cond;
  });
  return { cart, condition, kept };
}

const SLOT_START_HOURS = [9, 12, 15, 18];

const generateDates = () => {
  const dates = [];
  const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const now = new Date();
  // Show today only if it still has at least one slot whose start time hasn't
  // passed; otherwise skip straight to tomorrow. Always produce 7 days.
  const todayHasSlot = SLOT_START_HOURS.some((h) => h > now.getHours());
  let i = todayHasSlot ? 0 : 1;
  while (dates.length < 7) {
    const d = new Date();
    d.setDate(d.getDate() + i);
    d.setHours(9, 0, 0, 0);
    dates.push({
      dateObj: d,
      day: i === 0 ? 'Today' : days[d.getDay()],
      num: d.getDate().toString(),
      fullDate: d.toISOString()
    });
    i++;
  }
  return dates;
};

const DATES = generateDates();

const TIMES = [
  '09:00 AM - 12:00 PM',
  '12:00 PM - 03:00 PM',
  '03:00 PM - 06:00 PM',
  '06:00 PM - 09:00 PM'
];

// Shows the product photo; if it fails to load, falls back to the category icon.
function ItemImage({ image, Icon, color }: { image?: any; Icon: any; color: string }) {
  const styles = useStyles();
  const [failed, setFailed] = useState(false);
  if (image && !failed) {
    return <Image source={image} style={styles.cardImage} resizeMode="contain" onError={() => setFailed(true)} />;
  }
  return <Icon size={46} color={color} strokeWidth={1.5} opacity={0.8} />;
}


// The stepper's number doubles as a text field, so a large quantity can be typed
// instead of tapping + many times. Clearing the field and confirming removes the item
// (KAR-1027), the same as 0; more than MAX_QTY becomes MAX_QTY at once.
function QtyInput({ value, unit, label, onChange, style }: {
  value: number; unit: string; label: string; onChange: (v: number, final: boolean) => void; style: any;
}) {
  const [draft, setDraftState] = useState<string | null>(null);
  // The ref holds the latest text even when blur fires before React re-renders.
  const draftRef = useRef<string | null>(null);
  const setDraft = (v: string | null) => { draftRef.current = v; setDraftState(v); };
  const isKg = unit === 'kg';
  const change = (t: string) => {
    let clean = isKg ? t.replace(',', '.').replace(/[^0-9.]/g, '').replace(/(\..*)\./g, '$1') : t.replace(/\D/g, '');
    const n = Number(clean);
    if (Number.isFinite(n) && n > MAX_QTY) clean = String(MAX_QTY);
    setDraft(clean);
    if (Number.isFinite(n) && n > 0) onChange(n, false);
  };
  const commit = () => {
    const d = draftRef.current;
    if (d === null) return;
    const n = Number(d);
    onChange(d.trim() !== '' && Number.isFinite(n) ? n : 0, true);
    setDraft(null);
  };
  return (
    <TextInput
      value={draft ?? String(value)}
      onChangeText={change}
      onBlur={commit}
      onSubmitEditing={commit}
      keyboardType={isKg ? 'decimal-pad' : 'number-pad'}
      returnKeyType="done"
      maxLength={isKg ? 6 : 4}
      accessibilityLabel={`${label} quantity in ${isKg ? 'kg' : 'pieces'}`}
      style={style}
    />
  );
}

export function SchedulePickupScreen({ navigation, route }: any) {
  const styles = useStyles();
  const { width: windowWidth } = useWindowDimensions();
  const [gridWidth, setGridWidth] = useState(0);
  const { cardWidth } = gridLayout(gridWidth || Math.min(windowWidth, 900));
  const { colors } = useTheme();
  const insets = useSafeAreaInsets(); // bottom inset so the cart bar / Confirm button clear the Android gesture pill
  // Edit mode (KAR-533): opened with an existing booking. Only the items and the
  // special instructions can change; date, slot and address are shown read-only.
  // The booking waits in bookingCache; only its id is a route param, so the web URL
  // stays /SchedulePickup?editBookingId=<id>.
  const editBookingId = route?.params?.editBookingId ? String(route.params.editBookingId) : undefined;
  const editBooking = useMemo(() => cachedBooking(editBookingId) || null, [editBookingId]);
  const editing = !!editBooking;
  // Opened for editing but the booking isn't in memory (e.g. a web refresh): go back
  // rather than turn into a blank new booking.
  useEffect(() => {
    if (editBookingId && !editBooking) navigation.goBack();
  }, [editBookingId, editBooking, navigation]);
  const editStart = useMemo(() => (editing ? cartFromBooking(editBooking.categories) : null), [editing, editBooking]);

  // Company (B2B) pickups. A coordinator can book at one of their company's
  // offices, where only the company's items, at its rates, can be booked.
  // officeId null = the user's own address. An office booking being edited stays
  // at its office.
  const editOfficeId = editing && isOfficeBooking(editBooking) && editBooking.clientAddressId
    ? String(editBooking.clientAddressId) : null;
  const [b2b, setB2b] = useState<B2BInfo | null>(null);
  const [officeId, setOfficeId] = useState<string | null>(editOfficeId);
  const [officeList, setOfficeList] = useState<OfficeList | null>(null);
  const [receiverName, setReceiverName] = useState('');
  const [receiverPhone, setReceiverPhone] = useState('');
  // Minimum order value: 1,000 for public bookings. A company can set its own,
  // which the backend reports in BELOW_MIN_ORDER (data.minimum).
  const [publicMinimum, setPublicMinimum] = useState(MIN_ORDER_VALUE);
  const [officeMinimum, setOfficeMinimum] = useState<Record<string, number>>({});
  const officeOn = !!officeId;
  const officeReady = !!officeList && officeList.officeId === officeId;
  const office = b2b?.offices.find((o) => o.id === officeId) || null;
  const minOrder = officeId ? (officeMinimum[officeId] ?? 0) : publicMinimum;
  // Office pickups get no festive bonus.
  const bonus = officeOn ? 1 : festiveMultiplier();
  // Editing an office booking: lines already in it keep the rate they were booked at.
  const lockedRates = useMemo(() => {
    const out: Record<string, number> = {};
    if (!editOfficeId) return out;
    (editBooking.categories || []).forEach((c: any) => {
      const cat = CATEGORIES.find((k) => k.backendName === c?.category);
      const item = cat && ALL_ITEMS.find((i) => i.catId === cat.id && i.subCategory === c?.subCategory);
      if (item && typeof c?.lockedRate === 'number') {
        out[rateKey(item, c?.condition === 'Not Working' ? 'Not Working' : 'Working')] = c.lockedRate;
      }
    });
    return out;
  }, [editOfficeId, editBooking]);

  useFocusEffect(
    useCallback(() => {
      if (editing) return;
      let alive = true;
      b2bService.getMine().then((info) => {
        if (!alive) return;
        setB2b(info);
        setOfficeId((prev) => (prev && info.offices.some((o) => o.id === prev) ? prev : null));
      });
      return () => { alive = false; };
    }, [editing])
  );

  // The office is no longer valid for this user (coordinator removed, office
  // closed or company paused): back to the address choice.
  const officeGone = () => {
    if (editing) {
      showAlert('Office not available', 'This office is no longer available for your account.', [{ text: 'OK', onPress: () => navigation.goBack() }]);
      return;
    }
    showAlert('Office not available', 'This office is no longer available for your account.');
    setOfficeId(null);
    setOfficeList(null);
    setCurrentStep(1);
    b2bService.getMine().then(setB2b);
  };

  useEffect(() => {
    if (!officeId) { setOfficeList(null); return; }
    let alive = true;
    b2bService.getOfficeCatalogue(officeId)
      .then((res) => {
        if (!alive) return;
        if (!res.isB2B) { officeGone(); return; }
        setOfficeList(buildOfficeList(officeId, res.categories));
      })
      .catch(() => {
        if (!alive) return;
        showAlert('Could not load items', 'Please check your internet connection and try again.');
        if (editing) navigation.goBack();
        else setOfficeId(null);
      });
    return () => { alive = false; };
  }, [officeId]);

  const condsOf = (item: CatalogueItem): Condition[] =>
    officeOn ? (officeList?.conds[item.id] || []) : ['Working', 'Not Working'];
  const isAllowed = (item: CatalogueItem) =>
    !officeOn || (item.hasCondition ? condsOf(item).length > 0 : rateKey(item) in (officeList?.rates || {}));
  const rateOf = (item: CatalogueItem, condition?: Condition) => {
    if (!officeOn) return rateFor(item, condition);
    const key = rateKey(item, condition);
    return lockedRates[key] ?? officeList?.rates[key] ?? 0;
  };
  const minQtyOf = (item?: CatalogueItem) =>
    (item && officeOn ? officeList?.minQty[item.id] : undefined) ?? item?.minQty ?? 0;
  // Step Management
  const [currentStep, setCurrentStep] = useState<1 | 2>(1);
  const [isSubmitted, setIsSubmitted] = useState(false);

  const [ratesVersion, setRatesVersion] = useState(0);
  useEffect(() => {
    catalogueService.getCatalogue()
      .then((catalogue) => { if (applyLiveRates(catalogue)) setRatesVersion((v) => v + 1); })
      .catch(() => {});
  }, []);

  // Cart State { cartKey: quantity } — cartKey encodes condition for dropdown items
  const [cart, setCart] = useState<Record<string, number>>(() => editStart?.cart || {});
  // Short note under one item's stepper: the 1000 limit or the item's minimum.
  const [qtyNote, setQtyNote] = useState<{ key: string; text: string } | null>(null);
  const qtyNoteTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const showQtyNote = (key: string, text: string) => {
    if (qtyNoteTimer.current) clearTimeout(qtyNoteTimer.current);
    setQtyNote({ key, text });
    qtyNoteTimer.current = setTimeout(() => setQtyNote(null), 3000);
  };
  useEffect(() => () => { if (qtyNoteTimer.current) clearTimeout(qtyNoteTimer.current); }, []);
  // Selected Working / Not Working per condition item
  const [itemCondition, setItemCondition] = useState<Record<string, Condition>>(() => editStart?.condition || {});

  // Switching between an office and the user's own address changes the list: keep
  // only what the new list takes, so no company rate stays on a public booking.
  useEffect(() => {
    if (officeOn && !officeReady) return;
    setCart((prev) => {
      let changed = false;
      const next: Record<string, number> = {};
      Object.entries(prev).forEach(([key, qty]) => {
        const { id, condition } = parseCartKey(key);
        const item = ALL_ITEMS.find((i) => i.id === id);
        const ok = !!item && isAllowed(item) && (!item.hasCondition || condsOf(item).includes(condition || 'Working'));
        if (ok) next[key] = qty; else changed = true;
      });
      return changed ? next : prev;
    });
  }, [officeId, officeReady]);

  // UI States
  const [activeCategory, setActiveCategory] = useState(() => {
    const firstKey = Object.keys(editStart?.cart || {})[0];
    const first = firstKey && ALL_ITEMS.find((i) => i.id === parseCartKey(firstKey).id);
    return first ? first.catId : CATEGORIES[0].id;
  });
  const [selectedDate, setSelectedDate] = useState(DATES[0].fullDate);
  const [selectedTime, setSelectedTime] = useState('');
  const [instructions, setInstructions] = useState<string>(() => (editing ? String(editBooking.specialInstruction || '') : ''));
  const [isLoading, setIsLoading] = useState(false);
  // isLoading disables the button only after a re-render; a fast double click on web
  // lands before that, so a ref blocks a second request synchronously.
  const submittingRef = useRef(false);
  // A retry of the same booking must reuse the same key so the backend can return the
  // booking it already created instead of placing a second one. Any change to the
  // cart, date, slot or address makes it a new booking with a new key.
  const idempotencyRef = useRef<{ payload: string; key: string } | null>(null);
  // Shown when booking creation is blocked because the (OAuth) user hasn't verified
  // a phone number yet — backend returns 403 on POST /bookings in that case.
  const [showPhoneVerify, setShowPhoneVerify] = useState(false);
  const [userCoordinates, setUserCoordinates] = useState<[number, number] | null>(null); // GPS — map centering only

  // Saved addresses (multi-address backend). Booking sends the SELECTED address,
  // not the GPS position.
  const [savedAddresses, setSavedAddresses] = useState<SavedAddress[]>([]);
  const [selectedAddressId, setSelectedAddressId] = useState<string | null>(null);
  const [isAddingAddress, setIsAddingAddress] = useState(false);
  // Address picked on the map but not yet saved — waiting for a label choice.
  const [isSavingAddress, setIsSavingAddress] = useState(false);

  // Priority 1: Get real GPS coordinates from device
  useEffect(() => {
    if (editing) return; // the address can't change while editing
    (async () => {
      try {
        const { status } = await Location.requestForegroundPermissionsAsync();
        if (status === 'granted') {
          const loc = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
          setUserCoordinates([loc.coords.longitude, loc.coords.latitude]);
          console.log('[Location] GPS coordinates fetched:', [loc.coords.longitude, loc.coords.latitude]);
        }
      } catch (err) {
        console.log('[Location] GPS fetch failed:', err);
      }
    })();
  }, []);

  // Load saved addresses; keep the current selection if it still exists,
  // otherwise fall back to the default (or first) address.
  useFocusEffect(
    useCallback(() => {
      addressService.list().then(list => {
        setSavedAddresses(list);
        setSelectedAddressId(prev => {
          if (prev && list.some(a => a._id === prev)) return prev;
          const def = list.find(a => a.isDefault) || list[0];
          return def?._id ?? null;
        });
      }).catch(err => console.log('Failed to fetch addresses:', err));
    }, [])
  );

  // AddressSearch's own "Add address details" step collects and validates every
  // field — save directly from its result, no second form.
  const handleAddressPicked = async (details: AddressDetails) => {
    if (isSavingAddress) return;
    setIsSavingAddress(true);
    try {
      const list = await addressService.add({
        label: (details.label as AddressLabel) || 'Home',
        fullAddress: details.area,
        houseNo: details.houseNo,
        apartment: details.building,
        landmark: details.landmark,
        receiverName: details.receiverName || '',
        receiverPhone: details.receiverPhone || '',
        longitude: details.coordinates[0],
        latitude: details.coordinates[1],
      });
      setSavedAddresses(list);
      // Select the address we just added (the API returns the whole array)
      const added = [...list].reverse().find(a => a.fullAddress === details.area) || list[list.length - 1];
      if (added) setSelectedAddressId(added._id);
    } catch (error: any) {
      if (error?.response?.status === 400) {
        // Authoritative rejection (e.g. outside the 50km Gurugram service area) —
        // don't fall back locally, that would let the user book anyway.
        showAlert('Address not saved', error.response.data?.message || 'This address could not be saved.');
        return;
      }
      // The saved-addresses endpoint may be unavailable (e.g. not yet deployed
      // to this backend). Don't block the booking — the pickup payload carries
      // the full address, not an addressId, so keep it locally and let the user
      // schedule. It just won't persist across sessions.
      console.log('Address save failed, using local fallback:', error?.response?.status || error?.message);
      const localAddr: SavedAddress = {
        _id: `local-${Date.now()}`,
        label: (details.label as AddressLabel) || 'Home',
        fullAddress: details.area,
        houseNo: details.houseNo,
        apartment: details.building,
        landmark: details.landmark,
        receiverName: details.receiverName || '',
        receiverPhone: details.receiverPhone || '',
        location: { type: 'Point', coordinates: details.coordinates },
        isDefault: savedAddresses.length === 0,
      };
      setSavedAddresses(prev => [...prev, localAddr]);
      setSelectedAddressId(localAddr._id);
    } finally {
      setIsSavingAddress(false);
    }
  };

  // Cart Logic
  // An item with a minimum (Battery, 1 kg) starts at that minimum, and stepping
  // below it removes the item instead of leaving a quantity the backend rejects.
  const updateQuantity = (itemId: string, delta: number) => {
    const min = minQtyOf(ALL_ITEMS.find(i => i.id === parseCartKey(itemId).id));
    if (delta > 0 && (cart[itemId] || 0) + delta > MAX_QTY) showQtyNote(itemId, `Maximum ${MAX_QTY} per item`);
    setCart(prev => {
      const current = prev[itemId] || 0;
      let next = Math.min(MAX_QTY, Math.max(0, current + delta));
      if (min && next > 0 && next < min) next = delta > 0 ? min : 0;
      const newCart = { ...prev };
      if (next === 0) delete newCart[itemId];
      else newCart[itemId] = next;
      return newCart;
    });
  };

  // A quantity typed into the stepper (KAR-746). Pieces are whole numbers, kg go to
  // one decimal place. While typing (final = false) the minimum isn't applied yet, so
  // "0.5" on the way to "0.75" doesn't jump; leaving the field applies it.
  const setQuantity = (itemId: string, value: number, final = true) => {
    const item = ALL_ITEMS.find(i => i.id === parseCartKey(itemId).id);
    const min = minQtyOf(item);
    if (Number.isFinite(value) && value > MAX_QTY) showQtyNote(itemId, `Maximum ${MAX_QTY} per item`);
    let next = Number.isFinite(value) ? Math.min(MAX_QTY, Math.max(0, value)) : 0;
    next = item?.unit === 'kg' ? Math.round(next * 10) / 10 : Math.round(next);
    if (final && min && next > 0 && next < min) {
      showQtyNote(itemId, `${item?.label || item?.subCategory} requires a minimum quantity of ${min} ${item?.unit}`);
      next = min;
    }
    setCart(prev => {
      const newCart = { ...prev };
      if (next === 0) delete newCart[itemId];
      else newCart[itemId] = next;
      return newCart;
    });
  };

  const cartCalculations = useMemo(() => {
    let totalItems = 0;
    let totalCoins = 0;
    let pieces = 0;
    let kg = 0;

    Object.entries(cart).forEach(([key, qty]) => {
      const { id, condition } = parseCartKey(key);
      const item = ALL_ITEMS.find(i => i.id === id);
      if (item) {
        totalItems += qty;
        if (item.unit === 'kg') kg += qty; else pieces += qty;
        // Same as the backend: each item rounded down, then added up.
        totalCoins += Math.floor(rateOf(item, condition) * qty);
      }
    });

    // Pieces and kilograms are counted apart: 2 pieces plus 3.5 kg is not "5.5 items".
    const parts = [
      pieces > 0 ? `${pieces} ${pieces === 1 ? 'piece' : 'pieces'}` : '',
      kg > 0 ? `${Number(kg.toFixed(2))} kg` : '',
    ].filter(Boolean);
    const itemsLabel = parts.join(' · ');
    const itemsPhrase = parts.join(' and ');

    return { totalItems, totalCoins, itemsLabel, itemsPhrase };
  }, [cart, officeId, officeList, lockedRates]);

  // Derived Grid Logic for Step 1
  // Sort each category's items by coin value, high → low. Condition items sort
  // by their Working value (the higher of the two).
  const sortCoins = (item: CatalogueItem) =>
    item.hasCondition ? Math.max(0, ...condsOf(item).map((c) => rateOf(item, c))) : rateOf(item);
  // At an office: only the company's items, and only categories that have some.
  const visibleCategories = officeOn
    ? CATEGORIES.filter((cat) => ALL_ITEMS.some((i) => i.catId === cat.id && isAllowed(i)))
    : CATEGORIES;
  const displayedItems = useMemo(
    () => ALL_ITEMS.filter(item => item.catId === activeCategory && isAllowed(item)).sort((a, b) => sortCoins(b) - sortCoins(a)),
    [activeCategory, ratesVersion, officeId, officeList]
  );
  useEffect(() => {
    if (visibleCategories.length && !visibleCategories.some((c) => c.id === activeCategory)) {
      setActiveCategory(visibleCategories[0].id);
    }
  }, [officeId, officeList]);
  const activeCatData = CATEGORIES.find(c => c.id === activeCategory);

  // Company pickup errors from create or edit (the error response body). Returns
  // true when handled.
  const handleCompanyError = (body: any): boolean => {
    const code: string | undefined = body?.code;
    const data = body?.data;
    if (code === 'NOT_A_CLIENT_ADDRESS') {
      officeGone();
      return true;
    }
    if (code === 'NOT_IN_CONTRACT') {
      const names = (Array.isArray(data?.items) ? data.items : [])
        .map((i: any) => (i?.condition ? `${i.subCategory} (${i.condition})` : i?.subCategory))
        .filter(Boolean)
        .join(', ');
      showAlert('Items not in the agreement', `These items are not part of your company's agreement: ${names}`);
      return true;
    }
    if (code === 'BELOW_MIN_ORDER' && typeof data?.minimum === 'number') {
      if (officeId) setOfficeMinimum((prev) => ({ ...prev, [officeId]: data.minimum }));
      else setPublicMinimum(data.minimum);
      const estimated = typeof data?.estimated === 'number' ? data.estimated : cartCalculations.totalCoins;
      showAlert('Add a few more items', `Minimum order is ${formatNumber(data.minimum)} KC. Your current estimate is ${formatNumber(estimated)} KC.`);
      return true;
    }
    if (code === 'RATE_UNIT_MISMATCH') {
      showAlert('Item not available', "This item can't be booked right now. Please try again later.");
      return true;
    }
    return false;
  };

  // Same shape as a new booking: category/subCategory exactly as in the catalogue,
  // condition only for Working/Not Working items (never null).
  const buildCategories = () => {
    const out: any[] = [];
    Object.keys(cart).forEach((key) => {
      const { id, condition } = parseCartKey(key);
      const item = ALL_ITEMS.find(i => i.id === id);
      if (!item) return;
      const categoryObj = CATEGORIES.find(c => c.id === item.catId);
      if (!categoryObj) return;
      const entry: any = { category: categoryObj.backendName, subCategory: item.subCategory, quantity: cart[key] };
      if (item.hasCondition && condition) entry.condition = condition;
      out.push(entry);
    });
    return out;
  };

  const belowMinimum = () => {
    for (const [key, qty] of Object.entries(cart)) {
      const item = ALL_ITEMS.find(i => i.id === parseCartKey(key).id);
      const min = minQtyOf(item);
      if (item && min && qty < min) return `${item.label || item.subCategory} needs at least ${min} ${item.unit}.`;
    }
    return '';
  };

  const handleSaveEdit = async () => {
    if (!editing || submittingRef.current) return;
    if (Object.keys(cart).length === 0 && !editStart?.kept.length) {
      showAlert('Empty cart', 'Please keep at least one item, or cancel the pickup instead.');
      return;
    }
    const minMsg = belowMinimum();
    if (minMsg) {
      showAlert('Add a little more', minMsg);
      return;
    }
    const bookingId = String(editBooking._id || editBooking.id || '');
    submittingRef.current = true;
    setIsLoading(true);
    try {
      const updated = await bookingService.updateBooking(bookingId, {
        categories: [...buildCategories(), ...(editStart?.kept || [])],
        // An empty string clears the instructions on the backend.
        specialInstruction: instructions.trim(),
      });
      rememberBooking(updated && typeof updated === 'object' ? updated : editBooking);
      showAlert('Pickup updated', 'Your changes have been saved.', [{ text: 'OK', onPress: () => navigation.goBack() }]);
    } catch (error: any) {
      const status = error?.response?.status;
      const data = error?.response?.data;
      const code = data?.code;
      if (handleCompanyError(data)) {
        // handled
      } else if (code === 'BOOKING_NOT_EDITABLE') {
        showAlert('Pickup can no longer be changed', 'Your agent is already on the way, so these items can\'t be changed now.', [{ text: 'OK', onPress: () => navigation.goBack() }]);
      } else if (code === 'EDIT_WINDOW_CLOSED') {
        showAlert('Too close to pickup time', 'Changes close 1 hour before your pickup slot starts.', [{ text: 'OK', onPress: () => navigation.goBack() }]);
      } else if (code === 'BELOW_MIN_ORDER') {
        showAlert('Add a few more items', data?.message || `The minimum order is ${formatNumber(MIN_ORDER_VALUE)} KarmaCoins XP worth of items.`);
      } else if (status === 403) {
        showAlert('Could not save changes', 'This pickup can\'t be changed from your account.');
      } else if (!error?.response) {
        showAlert('Could not save changes', 'Please check your internet connection and try again.');
      } else {
        showAlert('Could not save changes', data?.message || 'Please try again.');
      }
    } finally {
      submittingRef.current = false;
      setIsLoading(false);
    }
  };

  const handleConfirmPickup = async () => {
    console.log('[Confirm Pickup] Pressed! Cart:', cart);

    if (Object.keys(cart).length === 0) {
      showAlert("Empty cart", "Please add items to your cart first.");
      return;
    }
    const minMsg = belowMinimum();
    if (minMsg) {
      showAlert('Add a little more', minMsg);
      return;
    }

    if (!selectedTime) {
      showAlert("Time slot required", "Please select a pickup time slot.");
      return;
    }

    let officeAddress: any = null;
    let selectedAddress: SavedAddress | undefined;
    let coords: [number, number] | null = null;
    if (officeOn) {
      // The office gives the address and map pin; only the receiver is asked.
      const name = receiverName.trim();
      const phone = receiverPhone.trim();
      if (!name) {
        showAlert('Receiver name required', 'Please enter the name of the person who will hand over the items.');
        return;
      }
      if (!/^[6-9]\d{9}$/.test(phone)) {
        showAlert('Receiver phone required', 'Please enter a valid 10-digit mobile number.');
        return;
      }
      officeAddress = { receiverName: name, receiverPhone: phone };
    } else {
      selectedAddress = savedAddresses.find(a => a._id === selectedAddressId);
      if (!selectedAddress) {
        showAlert("Pickup address required", "Please add or select a pickup address below.");
        return;
      }

      // Booking uses the SELECTED address's coordinates; device GPS is only a
      // fallback for older saved addresses missing a location.
      const addrCoords = selectedAddress.location?.coordinates;
      coords =
        addrCoords && addrCoords.length === 2 && addrCoords.every(n => typeof n === 'number' && !Number.isNaN(n))
          ? [addrCoords[0], addrCoords[1]]
          : userCoordinates;
      if (!coords) {
        showAlert("Location required", "This address has no location pin. Please re-add it, or allow location access.", [{ text: "OK" }]);
        return;
      }
    }

    if (submittingRef.current) return;
    submittingRef.current = true;
    setIsLoading(true);
    const attemptStartedAt = Date.now();
    const payloadCategories = buildCategories();

    const payload: any = {
      categories: payloadCategories,
      pickupDate: selectedDate,
      timeSlot: selectedTime,
      // Booking takes the full ad-hoc address object (not addressId)
      address: officeAddress || {
        fullAddress: selectedAddress!.fullAddress,
        houseNo: selectedAddress!.houseNo,
        apartment: selectedAddress!.apartment,
        landmark: selectedAddress!.landmark,
        receiverName: selectedAddress!.receiverName,
        receiverPhone: selectedAddress!.receiverPhone,
        location: {
          type: 'Point' as const,
          coordinates: coords as [number, number]
        }
      },
    };
    if (officeOn) payload.clientAddressId = officeId;
    if (instructions.trim()) {
      payload.specialInstruction = instructions.trim();
    }

    const payloadSignature = JSON.stringify(payload);
    if (idempotencyRef.current?.payload !== payloadSignature) {
      idempotencyRef.current = {
        payload: payloadSignature,
        key: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}${Math.random().toString(36).slice(2)}`,
      };
    }
    const idempotencyKey = idempotencyRef.current.key;

    const onBookingCreated = async (createdBooking: any) => {
      console.log('[Confirm Pickup] Created booking:', createdBooking);
      idempotencyRef.current = null;
      // Counts only — never the address, date, instructions or booking ID.
      trackEvent('schedule_pickup', {
        category_count: new Set(payloadCategories.map((c) => c.category)).size,
        item_quantity: payloadCategories.reduce((sum, c) => sum + (Number(c.quantity) || 0), 0),
      });

      setIsSubmitted(true);
      const token = await getToken();
      showRedeemInfoOnce(`firstBookingRedeemInfo_${getStableUserSuffix(token)}`);
      const bookingId = rememberBooking({
        ...createdBooking,
        estimatedKarmaCoins: createdBooking?.estimatedKarmaCoins ?? cartCalculations.totalCoins,
      });
      setTimeout(() => navigation.replace('OrderTracking', { bookingId }), 2500);
    };

    // With no response (timeout, dropped connection) the booking may still have been
    // created on the server. Look for it before reporting a failure, so the user
    // doesn't retry and place the same pickup twice.
    const findJustPlacedBooking = async () => {
      try {
        const bookings = await bookingService.getMyBookings();
        return bookings.find((b: any) =>
          b?.timeSlot === selectedTime &&
          b?.status !== 'CANCELLED' &&
          new Date(b?.createdAt).getTime() >= attemptStartedAt - 2 * 60 * 1000
        ) || null;
      } catch {
        return null;
      }
    };

    try {
      const res = await bookingService.createBooking(payload, idempotencyKey);
      await onBookingCreated(res?.data || res);
    } catch (error: any) {
      // OAuth users with no verified phone are blocked with a 403 before any other
      // validation. Route them to phone verification instead of a dead-end error;
      // once verified they can retry and the booking goes through.
      if (error?.response?.status === 403) {
        setShowPhoneVerify(true);
        setIsLoading(false);
        return;
      }
      if (!error?.response) {
        const placed = await findJustPlacedBooking();
        if (placed) {
          await onBookingCreated(placed);
          return;
        }
      }
      // Surface the real reason so scheduling failures aren't a dead end.
      const data = error?.response?.data;
      if (handleCompanyError(data)) return;
      const validationMsg = Array.isArray(data?.errors)
        ? data.errors.map((e: any) => e?.message || e?.msg).filter(Boolean).join('\n')
        : '';
      const detail =
        data?.message ||
        validationMsg ||
        (error?.response
          ? `Server error (${error.response.status}).`
          : 'Could not reach the server. Please check your connection, and check Orders before trying again.');
      console.error('[Confirm Pickup] Failed:', error?.response?.status, JSON.stringify(data), JSON.stringify(payload));
      showAlert('Scheduling failed', detail);
    } finally {
      submittingRef.current = false;
      setIsLoading(false);
    }
  };

  // Success View
  if (isSubmitted) {
    return (
      <View style={styles.successContainer}>
        {festival()?.figures.success ? (
          <View style={{ flexDirection: 'row', alignItems: 'flex-end' }}>
            <FestiveTree size={140} style={{ marginRight: -8 }} />
            <FestiveFigure slot="success" size={136} pose="thumbs" />
          </View>
        ) : <CheckCircle2 size={100} color="#16a34a" />}
        <Text style={styles.successTitle}>Pickup scheduled!</Text>
        <Text style={styles.successSub}>Thank you for giving {cartCalculations.itemsPhrase} a new life.</Text>
      </View>
    );
  }

  // --- Render Step 1: Catalog Selection ---
  const chooseOffice = (id: string | null) => {
    if (id === officeId) return;
    setOfficeId(id);
    if (!id) setOfficeList(null);
  };

  const renderCatalogStep = () => (
    <View style={styles.stepContainer}>
      {!editing && b2b?.isB2B ? (
        <View style={styles.officeSection}>
          <Text style={styles.officeTitle} numberOfLines={1}>Book for {b2b.clientName || 'your company'}</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.officeList}>
            {[{ id: null as string | null, label: 'My address' }, ...b2b.offices.map((o) => ({ id: o.id as string | null, label: o.label || o.fullAddress }))].map((o) => {
              const on = officeId === o.id;
              const Icon = o.id ? Building2 : MapPin;
              return (
                <TouchableOpacity
                  key={o.id || 'mine'}
                  style={[styles.officeChip, on && styles.officeChipOn]}
                  onPress={() => chooseOffice(o.id)}
                  activeOpacity={0.85}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: on }}
                >
                  <Icon size={14} color={on ? '#fff' : colors.textMuted} />
                  <Text style={[styles.officeChipText, on && styles.officeChipTextOn]} numberOfLines={1}>{o.label}</Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
          {office ? (
            <Text style={styles.officeNote} numberOfLines={2}>{office.fullAddress} · your company's items and rates apply</Text>
          ) : null}
        </View>
      ) : null}
      <View style={styles.filterSection}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterList}>
          {visibleCategories.map(cat => {
            const isActive = activeCategory === cat.id;
            const Icon = cat.icon;
            if (isActive) {
              return (
                <LinearGradient key={cat.id} colors={[cat.color, cat.color + 'dd']} style={styles.filterChipActive} start={{ x:0, y:0 }} end={{ x:1, y:1 }}>
                  <Icon size={16} color="white" style={{ marginRight: 6 }} />
                  <Text style={styles.filterTextActive}>{cat.name}</Text>
                </LinearGradient>
              );
            }
            return (
              <TouchableOpacity key={cat.id} style={styles.filterChip} onPress={() => setActiveCategory(cat.id)}>
                <Icon size={16} color={colors.textMuted} style={{ marginRight: 6 }} />
                <Text style={styles.filterText}>{cat.name}</Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      <ScrollView contentContainerStyle={[styles.gridContent, cartCalculations.totalItems > 0 && { paddingBottom: insets.bottom + 170 }]}>
        {activeCategory === '3' && (
          <View style={styles.glassNote}>
            <Text style={styles.glassNoteText}>Please note: broken or shattered glass is not accepted for safety reasons. Only intact bottles and jars.</Text>
          </View>
        )}
        {officeOn && !officeReady ? (
          <ActivityIndicator color={colors.primary} style={{ marginTop: 48 }} />
        ) : (
        <View style={styles.gridContainer} onLayout={(e) => setGridWidth(e.nativeEvent.layout.width)}>
          {displayedItems.map((item) => {
            const hasCond = !!item.hasCondition;
            const conds = condsOf(item);
            const picked = itemCondition[item.id];
            const activeCond: Condition = picked && conds.includes(picked) ? picked : (conds[0] || 'Working');
            const key = makeCartKey(item, activeCond);
            const qty = cart[key] || 0;
            const addedAny = hasCond
              ? ((cart[makeCartKey(item, 'Working')] || 0) + (cart[makeCartKey(item, 'Not Working')] || 0)) > 0
              : qty > 0;
            const CatIcon = item.itemIcon || activeCatData?.icon || PackageOpen;
            const catColor = activeCatData?.color || '#16a34a';

            return (
              <View key={item.id} style={[styles.cardContainer, { width: cardWidth }, addedAny && styles.cardContainerActive]}>
                <View style={[styles.cardImageArea, { backgroundColor: catColor + '15' }]}>
                  <ItemImage image={item.image} Icon={CatIcon} color={catColor} />
                </View>

                <View style={styles.cardInfo}>
                  <Text style={styles.itemName} numberOfLines={2}>{item.label || item.subCategory}</Text>
                  <Text style={styles.itemUnit}>{unitLabel(item.unit)}</Text>

                  {minQtyOf(item) ? (
                    <Text style={styles.minHint}>Minimum {minQtyOf(item)} {item.unit}</Text>
                  ) : null}

                  {hasCond && conds.length > 1 && (
                    <ConditionToggle
                      value={activeCond}
                      onChange={(c) => setItemCondition(prev => ({ ...prev, [item.id]: c }))}
                    />
                  )}
                  {hasCond && conds.length === 1 && (
                    <Text style={styles.condOnly}>{activeCond === 'Working' ? 'Working only' : 'Not working only'}</Text>
                  )}

                  <View style={styles.coinPill}>
                    <KarmaCoin size={12} />
                    <Text style={styles.coinValue}>+{formatNumber(rateOf(item, activeCond))}</Text>
                  </View>

                  {qty === 0 ? (
                    <TouchableOpacity style={styles.addBtn} onPress={() => updateQuantity(key, 1)}>
                      <Plus size={18} color={colors.bg} />
                      <Text style={styles.addBtnText}>ADD</Text>
                    </TouchableOpacity>
                  ) : (<>
                    <View style={styles.stepperRow}>
                      <TouchableOpacity
                        style={styles.stepperBtn}
                        onPress={() => updateQuantity(key, item.unit === 'kg' ? -0.5 : -1)}
                      >
                        <Text style={styles.stepperBtnText}>−</Text>
                      </TouchableOpacity>
                      <QtyInput
                        value={qty}
                        unit={item.unit}
                        label={item.label || item.subCategory}
                        onChange={(v, final) => setQuantity(key, v, final)}
                        style={styles.stepperValue}
                      />
                      <TouchableOpacity
                        style={styles.stepperBtn}
                        onPress={() => updateQuantity(key, item.unit === 'kg' ? 0.5 : 1)}
                      >
                        <Text style={styles.stepperBtnText}>+</Text>
                      </TouchableOpacity>
                    </View>
                    {qtyNote?.key === key && <Text style={styles.qtyNote} accessibilityLiveRegion="polite">{qtyNote.text}</Text>}
                  </>)}
                </View>
              </View>
            );
          })}
        </View>
        )}
      </ScrollView>

      {/* Floating Cart Summary directly over the view */}
      {cartCalculations.totalItems > 0 && (
        <View style={[styles.floatingCart, { bottom: insets.bottom + 16 }]}>
          <View style={styles.cartInfo}>
            <Text style={styles.cartItemText}>{cartCalculations.itemsLabel} added</Text>
            <View style={{flexDirection: 'row', alignItems: 'center', gap: 4}}>
              <Text style={styles.cartRewardText}>Est. Reward: +{formatNumber(cartCalculations.totalCoins * bonus)}</Text>
              <KarmaCoin size={12} />
              {!officeOn && <FestiveOfferChip style={{ marginLeft: 2 }} />}
            </View>
            {cartCalculations.totalCoins < minOrder && (
              <Text style={styles.minOrderHint}>
                Add {formatNumber(minOrder - cartCalculations.totalCoins)} more KarmaCoins XP worth of items to schedule pickup
              </Text>
            )}
          </View>
          <TouchableOpacity
            style={[styles.checkoutBtn, cartCalculations.totalCoins < minOrder && styles.checkoutBtnDisabled]}
            onPress={() => setCurrentStep(2)}
            disabled={cartCalculations.totalCoins < minOrder}
          >
            <Text style={styles.checkoutBtnText}>Continue</Text>
          </TouchableOpacity>
        </View>
      )}
    </View>
  );

  // --- Render Step 2: Date & Details ---
  const renderDetailsStep = () => (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
    <ScrollView contentContainerStyle={[styles.scrollContent, { paddingBottom: insets.bottom + 90 }]} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
      {editing ? (
        <View style={styles.editInfoBox}>
          <Text style={styles.editInfoTitle}>{editOfficeId ? 'Company pickup details' : 'Pickup details'}</Text>
          <Text style={styles.editInfoLine}>
            {[
              editBooking.pickupDate ? new Date(editBooking.pickupDate).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : null,
              editBooking.timeSlot,
            ].filter(Boolean).join(', ')}
          </Text>
          {!!editBooking.address?.fullAddress && (
            <Text style={styles.editInfoLine} numberOfLines={2}>
              {[editBooking.address.houseNo, editBooking.address.apartment, editBooking.address.fullAddress].filter(Boolean).join(', ')}
            </Text>
          )}
          <Text style={styles.editInfoNote}>Date, time and address can't be changed here. To change them, cancel this pickup and schedule a new one.</Text>
        </View>
      ) : (
      <>
      {/* Date */}
      <View style={styles.sectionHeader}>
        <View style={styles.sectionNum}><Text style={styles.sectionNumText}>2</Text></View>
        <Text style={styles.sectionTitle}>Choose pickup date</Text>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.dateScroller}>
        {DATES.map((item) => {
          const isSelected = selectedDate === item.fullDate;
          return (
            <TouchableOpacity key={item.fullDate} style={[styles.dateBox, isSelected && styles.dateBoxSelected]} onPress={() => setSelectedDate(item.fullDate)}>
              <Text style={[styles.dateDay, isSelected && styles.dateDaySelected]}>{item.day}</Text>
              <Text style={[styles.dateNum, isSelected && styles.dateNumSelected]}>{item.num}</Text>
            </TouchableOpacity>
          )
        })}
      </ScrollView>

      {/* Time */}
      <View style={[styles.sectionHeader, { marginTop: 8 }]}>
        <View style={styles.sectionNum}><Text style={styles.sectionNumText}>3</Text></View>
        <Text style={styles.sectionTitle}>Choose time slot</Text>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.timeScroller}>
        {TIMES.filter((time) => {
          const selectedDay = new Date(selectedDate).toDateString();
          const today = new Date().toDateString();
          if (selectedDay !== today) return true;
          // Hide past slots for today
          const startHourStr = time.split(' - ')[0];
          const [hhmm, period] = [startHourStr.split(':')[0], startHourStr.split(' ')[1]];
          let slotHour = parseInt(hhmm);
          if (period === 'PM' && slotHour !== 12) slotHour += 12;
          return slotHour > new Date().getHours();
        }).map((time) => {
          const isSelected = selectedTime === time;
          return (
            <TouchableOpacity key={time} style={[styles.timeBox, isSelected && styles.timeBoxSelected]} onPress={() => setSelectedTime(time)}>
              <Text style={[styles.timeText, isSelected && styles.timeTextSelected]}>{time}</Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      {officeOn ? (
      <>
      <View style={styles.sectionHeader}>
        <View style={styles.sectionNum}><Text style={styles.sectionNumText}>4</Text></View>
        <Text style={styles.sectionTitle}>Pickup at your office</Text>
      </View>
      <View style={[styles.addrRow, styles.addrRowOn]}>
        <Building2 size={18} color={colors.primary} />
        <View style={{ flex: 1 }}>
          <Text style={[styles.addrLabel, { color: colors.primary }]}>{office?.label || b2b?.clientName || 'Office'}</Text>
          <Text style={styles.addrText} numberOfLines={3}>{office?.fullAddress}</Text>
        </View>
      </View>
      <Text style={styles.receiverLabel}>Who will hand over the items?</Text>
      <TextInput
        style={[styles.receiverInput, { color: colors.text }]}
        placeholder="Receiver name"
        placeholderTextColor={colors.textFaint}
        value={receiverName}
        onChangeText={setReceiverName}
        maxLength={60}
        autoCapitalize="words"
      />
      <TextInput
        style={[styles.receiverInput, { color: colors.text }]}
        placeholder="10-digit mobile number"
        placeholderTextColor={colors.textFaint}
        value={receiverPhone}
        onChangeText={(v) => setReceiverPhone(v.replace(/[^0-9]/g, '').slice(0, 10))}
        keyboardType="number-pad"
        maxLength={10}
      />
      </>
      ) : (
      <>
      {/* Address — saved-address picker (Flipkart style) */}
      <View style={styles.sectionHeader}>
        <View style={styles.sectionNum}><Text style={styles.sectionNumText}>4</Text></View>
        <Text style={styles.sectionTitle}>Select address</Text>
      </View>

      {savedAddresses.map(addr => {
        const on = addr._id === selectedAddressId;
        const LabelIcon = ADDRESS_LABEL_ICONS[addr.label] || MapPin;
        return (
          <TouchableOpacity
            key={addr._id}
            style={[styles.addrRow, on && styles.addrRowOn]}
            onPress={() => setSelectedAddressId(addr._id)}
            activeOpacity={0.8}
          >
            <View style={[styles.addrRadio, on && styles.addrRadioOn]}>
              {on && <View style={styles.addrRadioDot} />}
            </View>
            <View style={{ flex: 1 }}>
              <View style={styles.addrLabelRow}>
                <LabelIcon size={13} color={on ? colors.primary : colors.textMuted} />
                <Text style={[styles.addrLabel, on && { color: colors.primary }]}>{addr.label}</Text>
                {addr.isDefault && (
                  <View style={styles.addrDefaultTag}><Text style={styles.addrDefaultTagText}>Default</Text></View>
                )}
              </View>
              <Text style={styles.addrText} numberOfLines={2}>
                {[addr.houseNo, addr.apartment, addr.fullAddress].filter(Boolean).join(', ')}
              </Text>
              {!!addr.landmark && (
                <Text style={styles.addrReceiver} numberOfLines={1}>Landmark: {addr.landmark}</Text>
              )}
              {!!addr.receiverName && (
                <Text style={styles.addrReceiver}>{addr.receiverName} · {addr.receiverPhone}</Text>
              )}
            </View>
          </TouchableOpacity>
        );
      })}

      {savedAddresses.length === 0 && !isSavingAddress && (
        <Text style={styles.addrEmpty}>No saved addresses yet — add your first one below.</Text>
      )}

      {isSavingAddress ? (
        <View style={styles.addrAddBtn}>
          <ActivityIndicator size="small" color={colors.primary} />
          <Text style={styles.addrAddText}>Saving address...</Text>
        </View>
      ) : (
        <TouchableOpacity style={styles.addrAddBtn} onPress={() => setIsAddingAddress(true)} activeOpacity={0.8}>
          <Plus size={16} color={colors.primary} />
          <Text style={styles.addrAddText}>Add new address</Text>
        </TouchableOpacity>
      )}

      <AddressSearch
        visible={isAddingAddress}
        userCoords={userCoordinates}
        onSelect={(_address, _coords, details) => {
          setIsAddingAddress(false);
          if (details) handleAddressPicked(details);
        }}
        onCancel={() => setIsAddingAddress(false)}
      />
      </>
      )}
      </>
      )}

      {/* Estimates Box based on Cart */}
      <View style={styles.estimatesBox}>
        <View style={{ flex: 1 }}>
          <Text style={styles.estimateLabel}>Estimated earnings</Text>
          <View style={styles.estimateValueRow}>
            <KarmaCoin size={24} />
            <Text style={styles.estimateValue}>+{formatNumber(cartCalculations.totalCoins * bonus)}</Text>
            {!officeOn && <FestiveOfferChip style={{ marginLeft: 6, alignSelf: 'center' }} />}
          </View>
          <Text style={styles.estimateNote}>For {cartCalculations.itemsPhrase}{bonus > 1 ? `, including the ${festival()?.name} ${bonus}X bonus` : ''}. Final value credited after verification.</Text>
        </View>
        <View style={styles.estimateBigCoin}><KarmaCoin size={60} glow /></View>
      </View>

      <Text style={[styles.sectionTitle, { marginTop: 24 }]}>Special instructions <Text style={{fontWeight: '400', fontSize: 13, color: colors.textFaint}}>(optional)</Text></Text>
      <TextInput
        style={[styles.inputBox, { color: colors.text }]}
        placeholder="E.g. Ring the bell twice, leave at the door..."
        placeholderTextColor={colors.textFaint}
        value={instructions}
        onChangeText={setInstructions}
        multiline
        maxLength={INSTRUCTIONS_MAX}
      />
      <View style={styles.counterRow}>
        <Text style={[styles.counterHint, instructions.length >= INSTRUCTIONS_MAX && { color: '#dc2626' }]}>
          {instructions.length >= INSTRUCTIONS_MAX ? `You've reached the ${INSTRUCTIONS_MAX}-character limit.` : ''}
        </Text>
        <Text style={[styles.counterText, instructions.length >= INSTRUCTIONS_MAX && { color: '#dc2626' }]}>
          {instructions.length}/{INSTRUCTIONS_MAX}
        </Text>
      </View>

      <TouchableOpacity 
        style={[styles.submitBtn, isLoading && { opacity: 0.7 }]}
        onPress={editing ? handleSaveEdit : handleConfirmPickup}
        disabled={isLoading}
      >
        {isLoading ? <CheckCircle2 size={20} color="transparent" /> : <CheckCircle2 size={20} color="white" />}
        <Text style={styles.submitBtnText}>
          {editing ? (isLoading ? 'Saving...' : 'Save changes') : (isLoading ? 'Scheduling...' : 'Confirm pickup')}
        </Text>
      </TouchableOpacity>
    </ScrollView>
    </KeyboardAvoidingView>
  );

  return (
    <View style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor="#064e3b" />
      <StatusBarFiller color={festiveStatusColor('#064e3b')} />
      
      {/* Dark Green Header Section */}
      <LinearGradient colors={festiveHeaderColors(['#064e3b', '#15803d'])} style={[styles.header, festiveEdge()]}>

        <FestiveHeaderDecor />
        <SafeAreaView>
          <View style={styles.headerRow}>
            <TouchableOpacity 
              style={styles.backBtnInner} 
              onPress={() => {
                if (currentStep === 2) setCurrentStep(1);
                else navigation.goBack();
              }}
            >
              <ChevronLeft size={22} color="white" />
            </TouchableOpacity>
            <View>
              <Text style={styles.headerTitle}>{editing ? 'Edit pickup' : 'Schedule pickup'}</Text>
              <Text style={styles.headerSub}>Step {currentStep} of 2</Text>
            </View>
            <View style={{width: 36}}/>
          </View>
        </SafeAreaView>
      </LinearGradient>
      <FestiveStrip />

      {/* Main Content Router */}
      {currentStep === 1 ? renderCatalogStep() : renderDetailsStep()}

      <PhoneVerificationModal
        visible={showPhoneVerify}
        onClose={() => setShowPhoneVerify(false)}
        onVerified={() => {
          setShowPhoneVerify(false);
          handleConfirmPickup();
        }}
      />
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  container: { flex: 1, backgroundColor: c.bg },
  header: { paddingBottom: 16, borderBottomLeftRadius: 32, borderBottomRightRadius: 32, elevation: 8, shadowColor: '#000', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.15, shadowRadius: 10, zIndex: 10 },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingTop: 10 },
  backBtnInner: { width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.15)', alignItems: 'center', justifyContent: 'center' },
  headerTitle: { fontSize: 20, fontWeight: '900', color: 'white', textAlign: 'center' },
  headerSub: { fontSize: 12, color: '#86efac', fontWeight: '700', textAlign: 'center', marginTop: 2, letterSpacing: 1 },

  stepContainer: { flex: 1 },
  officeSection: { paddingTop: 16, maxWidth: 900, width: '100%', alignSelf: 'center' },
  officeTitle: { fontSize: 13, fontWeight: '800', color: c.text, paddingHorizontal: 20, marginBottom: 8 },
  officeList: { paddingHorizontal: 20, gap: 8 },
  officeChip: { flexDirection: 'row', alignItems: 'center', gap: 6, maxWidth: 220, backgroundColor: c.surface, paddingHorizontal: 14, paddingVertical: 9, borderRadius: 100, borderWidth: 1, borderColor: c.border },
  officeChipOn: { backgroundColor: '#15803d', borderColor: '#15803d' },
  officeChipText: { fontSize: 13, fontWeight: '700', color: c.textMuted, flexShrink: 1 },
  officeChipTextOn: { color: '#fff' },
  officeNote: { fontSize: 12, color: c.textMuted, paddingHorizontal: 20, marginTop: 8, lineHeight: 17 },
  condOnly: { fontSize: 12, fontWeight: '700', color: '#15803d', marginTop: 6 },
  receiverLabel: { fontSize: 14, fontWeight: '700', color: c.text, marginTop: 14, marginBottom: 8 },
  receiverInput: { backgroundColor: c.surface, borderWidth: 1, borderColor: c.border, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, fontSize: 15, marginBottom: 10 },
  filterSection: { paddingTop: 20, paddingBottom: 10, maxWidth: 900, width: '100%', alignSelf: 'center' },
  filterList: { paddingHorizontal: 20, gap: 10 },
  filterChip: { flexDirection: 'row', alignItems: 'center', backgroundColor: c.surface, paddingHorizontal: 16, paddingVertical: 10, borderRadius: 100, borderWidth: 1, borderColor: c.border },
  filterText: { fontSize: 13, color: c.textMuted, fontWeight: '600' },
  filterChipActive: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 18, paddingVertical: 10, borderRadius: 100, elevation: 4 },
  filterTextActive: { fontSize: 13, color: 'white', fontWeight: '800' },

  gridContent: { paddingBottom: 120, maxWidth: 900, width: '100%', alignSelf: 'center' },
  glassNote: { marginHorizontal: 16, marginTop: 12, backgroundColor: '#fffbeb', borderWidth: 1, borderColor: '#fde68a', borderRadius: 12, paddingHorizontal: 14, paddingVertical: 10 },
  glassNoteText: { color: '#92400e', fontSize: 12.5, fontWeight: '600', lineHeight: 18 },
  gridContainer: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: GRID_PAD, marginTop: 10, maxWidth: 900, alignSelf: 'center', width: '100%', justifyContent: 'center' },

  cardContainer: { backgroundColor: c.surface, borderRadius: 18, marginBottom: 10, marginHorizontal: CARD_MARGIN, overflow: 'hidden', elevation: 2, borderWidth: 2, borderColor: 'transparent' },
  cardContainerActive: { borderColor: '#16a34a', backgroundColor: c.primarySoft },
  cardImageArea: { height: 92, width: '100%', alignItems: 'center', justifyContent: 'center', overflow: 'hidden', backgroundColor: c.surfaceAlt, padding: 10 },
  cardImage: { width: '100%', height: '100%' },
  cardInfo: { padding: 10, flex: 1 },
  // Fixed two-line block so a one-line name and a wrapping one push the toggle,
  // rate and button down by the same amount — cards stay aligned across the grid.
  itemName: { fontSize: 15, fontWeight: '800', color: c.text, marginBottom: 2, lineHeight: 19, minHeight: 38 },
  itemUnit: { fontSize: 12, color: c.textMuted, fontWeight: '500', marginBottom: 8 },
  coinPill: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', backgroundColor: '#fef3c7', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 8, gap: 4, marginBottom: 16 },
  coinValue: { fontSize: 12, fontWeight: '800', color: '#d97706' },
  minHint: { fontSize: 11, color: '#dc2626', fontWeight: '700', marginBottom: 8 },
  toggleTrack: {
    flexDirection: 'row', height: 28, borderRadius: 14, marginBottom: 10,
    backgroundColor: c.surfaceAlt, borderWidth: 1, borderColor: c.border,
    position: 'relative', overflow: 'hidden',
  },
  toggleThumb: { position: 'absolute', top: 2, bottom: 2, width: '48%', borderRadius: 12 },
  toggleHalf: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  toggleLabel: { fontSize: 9.5, fontWeight: '800', color: c.textMuted },
  toggleLabelOn: { color: '#ffffff' },
  
  // `marginTop: auto` pins the button to the bottom of the card, so buttons line
  // up across a row even when the content above differs in height. Both states
  // share the same height/radius so a card doesn't shift when it's added.
  addBtn: { marginTop: 'auto', backgroundColor: c.text, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', height: 32, borderRadius: 10, gap: 4, borderWidth: 1, borderColor: 'transparent' },
  addBtnText: { color: c.bg, fontSize: 11, fontWeight: '800' },
  addedBtn: { marginTop: 'auto', backgroundColor: c.primarySoft, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', height: 32, borderRadius: 10, gap: 4, borderWidth: 1, borderColor: '#16a34a' },
  addedBtnText: { color: '#16a34a', fontSize: 12, fontWeight: '800' },
  stepperRow: { marginTop: 'auto', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', height: 32, borderRadius: 10, backgroundColor: c.primarySoft, borderWidth: 1, borderColor: '#16a34a', paddingHorizontal: 3 },
  stepperBtn: { width: 24, height: 26, borderRadius: 8, backgroundColor: '#16a34a', alignItems: 'center', justifyContent: 'center' },
  stepperBtnText: { color: 'white', fontSize: 16, fontWeight: '900', lineHeight: 18 },
  qtyNote: { marginTop: 4, fontSize: 11, fontWeight: '700', color: '#b45309', textAlign: 'center' },
  stepperValue: { flex: 1, minWidth: 0, height: 26, marginHorizontal: 2, paddingVertical: 0, paddingHorizontal: 0, borderRadius: 6, backgroundColor: c.surface, textAlign: 'center', fontSize: 13, fontWeight: '800', color: c.primary },

  floatingCart: { position: 'absolute', bottom: 30, left: 20, right: 20, maxWidth: 860, marginHorizontal: 'auto', backgroundColor: '#1e293b', borderRadius: 24, padding: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', elevation: 10, shadowColor: '#000', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.3, shadowRadius: 10 },
  cartInfo: { flex: 1 },
  cartItemText: { color: 'white', fontSize: 15, fontWeight: '800', marginBottom: 2 },
  cartRewardText: { color: '#fbbf24', fontSize: 12, fontWeight: '700' },
  editInfoBox: { backgroundColor: c.surface, borderRadius: 16, padding: 16, borderWidth: 1, borderColor: c.border, marginBottom: 16, gap: 6 },
  editInfoTitle: { fontSize: 15, fontWeight: '800', color: c.text },
  editInfoLine: { fontSize: 14, fontWeight: '600', color: c.textMuted },
  editInfoNote: { fontSize: 12.5, color: c.textFaint, lineHeight: 18, marginTop: 4 },
  minOrderHint: { color: '#fca5a5', fontSize: 11, fontWeight: '700', marginTop: 4 },
  checkoutBtn: { backgroundColor: '#16a34a', paddingHorizontal: 20, paddingVertical: 12, borderRadius: 16 },
  checkoutBtnDisabled: { backgroundColor: '#3f6f52' },
  checkoutBtnText: { color: 'white', fontWeight: '800', fontSize: 14 },

  /* Step 2 Details Styles */
  scrollContent: { padding: 20, paddingBottom: 80, backgroundColor: c.bg, maxWidth: 900, width: '100%', alignSelf: 'center' },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: 16, marginTop: 12, gap: 10 },
  sectionNum: { width: 24, height: 24, borderRadius: 12, backgroundColor: '#16a34a', alignItems: 'center', justifyContent: 'center' },
  sectionNumText: { color: 'white', fontWeight: '800', fontSize: 14 },
  sectionTitle: { fontSize: 18, fontWeight: '800', color: c.text },

  dateScroller: { gap: 12, paddingBottom: 16, marginBottom: 10 },
  dateBox: { width: 64, height: 80, backgroundColor: c.surface, borderRadius: 16, alignItems: 'center', justifyContent: 'center', elevation: 1, borderWidth: 2, borderColor: 'transparent' },
  dateBoxSelected: { backgroundColor: '#166534', borderColor: '#166534' },
  dateDay: { fontSize: 13, color: c.textMuted, fontWeight: '700', marginBottom: 4 },
  dateDaySelected: { color: 'rgba(255,255,255,0.7)' },
  dateNum: { fontSize: 24, color: c.text, fontWeight: '800' },
  dateNumSelected: { color: 'white' },

  timeScroller: { gap: 12, paddingBottom: 16, marginBottom: 10 },
  timeBox: { paddingHorizontal: 20, paddingVertical: 14, backgroundColor: c.surface, borderRadius: 12, elevation: 1, borderWidth: 2, borderColor: 'transparent' },
  timeBoxSelected: { backgroundColor: c.primarySoft, borderColor: '#16a34a' },
  timeText: { fontSize: 13, color: c.textMuted, fontWeight: '700' },
  timeTextSelected: { color: c.primary, fontWeight: '800' },

  // Saved-address picker
  addrRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, backgroundColor: c.surface, padding: 14, borderRadius: 16, borderWidth: 1.5, borderColor: c.border, marginBottom: 10 },
  addrRowOn: { borderColor: '#16a34a', backgroundColor: c.primarySoft },
  addrRadio: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: c.borderStrong, alignItems: 'center', justifyContent: 'center', marginTop: 1 },
  addrRadioOn: { borderColor: '#16a34a' },
  addrRadioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: '#16a34a' },
  addrLabelRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginBottom: 3 },
  addrLabel: { fontSize: 13, fontWeight: '800', color: c.text },
  addrDefaultTag: { backgroundColor: '#dcfce7', paddingHorizontal: 7, paddingVertical: 2, borderRadius: 100, marginLeft: 4 },
  addrDefaultTagText: { fontSize: 9, fontWeight: '800', color: '#15803d', letterSpacing: 0.4 },
  addrText: { fontSize: 12.5, color: c.textMuted, fontWeight: '500', lineHeight: 18 },
  addrReceiver: { fontSize: 11.5, color: c.textFaint, fontWeight: '600', marginTop: 3 },
  addrEmpty: { fontSize: 13, color: c.textFaint, fontWeight: '500', marginBottom: 10, marginLeft: 4 },
  addrAddBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, borderWidth: 1.5, borderColor: '#bbf7d0', borderStyle: 'dashed', backgroundColor: c.primarySoft, paddingVertical: 12, borderRadius: 16, marginBottom: 24 },
  addrAddText: { color: c.primary, fontSize: 14, fontWeight: '800' },

  estimatesBox: { backgroundColor: '#fffbeb', borderRadius: 16, padding: 20, flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: '#fde68a' },
  estimateLabel: { fontSize: 12, color: '#b45309', fontWeight: '700', marginBottom: 8 },
  estimateValueRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 8 },
  estimateValue: { fontSize: 28, fontWeight: '900', color: '#d97706' },
  estimateNote: { fontSize: 11, color: '#d97706', opacity: 0.8, fontWeight: '600', lineHeight: 16 },
  estimateBigCoin: { opacity: 0.8 },

  inputBox: { backgroundColor: c.inputBg, borderRadius: 16, padding: 16, height: 100, textAlignVertical: 'top', color: c.text, fontSize: 14, fontWeight: '500', marginTop: 12, marginBottom: 6, elevation: 1, borderWidth: 1, borderColor: c.border },
  counterRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 20, paddingHorizontal: 4 },
  counterHint: { flex: 1, fontSize: 12, fontWeight: '600', color: c.textMuted },
  counterText: { fontSize: 12, fontWeight: '700', color: c.textFaint },
  submitBtn: { backgroundColor: '#15803d', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingVertical: 18, borderRadius: 16, gap: 10, elevation: 4 },
  submitBtnText: { color: 'white', fontSize: 16, fontWeight: '900' },

  successContainer: { flex: 1, backgroundColor: c.bg, justifyContent: 'center', alignItems: 'center' },
  successTitle: { fontSize: 24, fontWeight: '900', color: '#16a34a', marginTop: 24, marginBottom: 8 },
  successSub: { fontSize: 16, color: c.primary, fontWeight: '600' },
}));
