import { useSyncExternalStore } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Line, maxQty, productById } from '../services/haat';

// Karma Haat cart, kept on the device and shared by every store screen.
const KEY = 'haatCart';
let cart: Line[] = [];
let loaded = false;
const listeners = new Set<() => void>();

const emit = () => listeners.forEach((l) => l());
const save = () => { AsyncStorage.setItem(KEY, JSON.stringify(cart)).catch(() => {}); };

function load() {
  if (loaded) return;
  loaded = true;
  AsyncStorage.getItem(KEY)
    .then((raw) => {
      const list = raw ? JSON.parse(raw) : [];
      if (Array.isArray(list) && !cart.length) { cart = list.filter((l) => l && l.id && l.qty > 0); emit(); }
    })
    .catch(() => {});
}

const subscribe = (fn: () => void) => { load(); listeners.add(fn); return () => { listeners.delete(fn); }; };

export function useHaatCart() {
  return useSyncExternalStore(subscribe, () => cart, () => cart);
}

export const haatCart = {
  get: () => cart,
  qty: (id: string) => cart.find((l) => l.id === id)?.qty || 0,
  // Sets the quantity of one product; 0 removes it. Returns the removed line and its place, for Undo.
  set(id: string, qty: number): { line: Line; index: number } | null {
    const i = cart.findIndex((l) => l.id === id);
    let removed: { line: Line; index: number } | null = null;
    if (qty <= 0) {
      if (i >= 0) removed = { line: cart[i], index: i };
      cart = cart.filter((l) => l.id !== id);
    } else {
      const n = Math.min(maxQty(productById(id)), qty);
      cart = i >= 0 ? cart.map((l) => (l.id === id ? { ...l, qty: n } : l)) : [...cart, { id, qty: n }];
    }
    save();
    emit();
    return removed;
  },
  restore(r: { line: Line; index: number }) {
    const next = cart.filter((l) => l.id !== r.line.id);
    next.splice(Math.min(r.index, next.length), 0, r.line);
    cart = next;
    save();
    emit();
  },
  clear() {
    cart = [];
    save();
    emit();
  },
};
