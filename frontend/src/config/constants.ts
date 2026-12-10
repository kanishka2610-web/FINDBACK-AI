import type { ItemCategory } from '@/types/item';
import type { Coordinates } from '@/types/common';

export const ITEM_CATEGORIES: Array<{ value: ItemCategory; label: string }> = [
  { value: 'electronics', label: 'Electronics' },
  { value: 'mobile_phones', label: 'Mobile phones' },
  { value: 'wallets', label: 'Wallets' },
  { value: 'documents', label: 'Documents' },
  { value: 'bags', label: 'Bags' },
  { value: 'jewellery', label: 'Jewellery' },
  { value: 'clothing', label: 'Clothing' },
  { value: 'keys', label: 'Keys' },
  { value: 'accessories', label: 'Accessories' },
  { value: 'other', label: 'Other' },
];

export const DEFAULT_MAP_CENTER: Coordinates = {
  lat: 37.7749,
  lng: -122.4194,
};

export const SAFE_MEETUP_ZONES: Array<{
  id: string;
  name: string;
  address: string;
  coords: Coordinates;
}> = [
  {
    id: 'zone_civic',
    name: 'Civic Center Transit Security Desk',
    address: '1155 Market St, San Francisco, CA',
    coords: { lat: 37.7795, lng: -122.4141 },
  },
  {
    id: 'zone_library',
    name: 'Main Library Security & Lost Property Desk',
    address: '100 Larkin St, San Francisco, CA',
    coords: { lat: 37.7791, lng: -122.4158 },
  },
  {
    id: 'zone_station',
    name: 'Central Police Station Lobby Safe-Exchange',
    address: '766 Vallejo St, San Francisco, CA',
    coords: { lat: 37.7986, lng: -122.4101 },
  },
];
