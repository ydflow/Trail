import { atom } from 'jotai';

// Navigation stores a key only. Never retain source text or a cached method.
export const selectedMethodAtom = atom<string | null>(null);
