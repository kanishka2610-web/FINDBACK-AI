import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { MapPin, LocateFixed, Search, Loader2, Shield } from 'lucide-react';
import { DEFAULT_MAP_CENTER } from '@/config/constants';
import type { LocationData } from '@/types/common';

interface MapPinItem {
  id: string;
  title: string;
  lat: number;
  lng: number;
  type: 'lost' | 'found';
  addressLabel: string;
  fuzzyRadiusMeters?: number;
}

interface NominatimResult {
  place_id: number;
  display_name: string;
  lat: string;
  lon: string;
}

interface LocationPickerProps {
  value?: LocationData;
  onChange?: (next: LocationData) => void;
  markers?: MapPinItem[];
  readonly?: boolean;
  heightClassName?: string;
}

function createPinIcon(color: string): L.DivIcon {
  return L.divIcon({
    className: 'findback-custom-pin',
    html: `<div style="width:24px;height:24px;border-radius:9999px;background:${color};border:3px solid #FFFFFF;box-shadow:0 2px 8px rgba(15,23,42,0.35);"></div>`,
    iconSize: [24, 24],
    iconAnchor: [12, 12],
  });
}

export function LocationPicker({
  value,
  onChange,
  markers,
  readonly = false,
  heightClassName = 'h-72',
}: LocationPickerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);
  const onChangeRef = useRef(onChange);
  const addressLabelRef = useRef(value?.addressLabel ?? '');

  const [geocodeQuery, setGeocodeQuery] = useState('');
  const [geocodeResults, setGeocodeResults] = useState<NominatimResult[]>([]);
  const [searchingGeo, setSearchingGeo] = useState(false);
  const [locating, setLocating] = useState(false);
  const [geoMessage, setGeoMessage] = useState<string | null>(null);

  useEffect(() => {
    onChangeRef.current = onChange;
    addressLabelRef.current = value?.addressLabel ?? '';
  }, [onChange, value?.addressLabel]);

  const activeCoords = value ?? {
    ...DEFAULT_MAP_CENTER,
    addressLabel: 'San Francisco Civic Center',
  };

  useEffect(() => {
    const el = containerRef.current;
    if (!el || mapRef.current) return;

    const map = L.map(el, {
      center: [activeCoords.lat, activeCoords.lng],
      zoom: 14,
      scrollWheelZoom: false,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
    }).addTo(map);

    const layerGroup = L.layerGroup().addTo(map);
    mapRef.current = map;
    layerGroupRef.current = layerGroup;

    if (!readonly) {
      map.on('click', (event: L.LeafletMouseEvent) => {
        const { lat, lng } = event.latlng;
        onChangeRef.current?.({
          lat: Number(lat.toFixed(5)),
          lng: Number(lng.toFixed(5)),
          addressLabel:
            addressLabelRef.current || `Selected Area (${lat.toFixed(4)}, ${lng.toFixed(4)})`,
        });
      });
    }

    return () => {
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
    };
    // Initialize map instance once
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const layerGroup = layerGroupRef.current;
    if (!map || !layerGroup) return;

    layerGroup.clearLayers();

    if (markers && markers.length > 0) {
      const bounds: L.LatLngTuple[] = [];
      for (const pin of markers) {
        const color = pin.type === 'lost' ? '#DC2626' : '#0891B2';
        L.circle([pin.lat, pin.lng], {
          radius: pin.fuzzyRadiusMeters ?? 150,
          color,
          weight: 1,
          fillColor: color,
          fillOpacity: 0.14,
        }).addTo(layerGroup);

        L.circleMarker([pin.lat, pin.lng], {
          radius: 7,
          color: '#FFFFFF',
          weight: 2,
          fillColor: color,
          fillOpacity: 0.95,
        })
          .bindPopup(
            `<strong>${pin.title}</strong><br/><span>${pin.type.toUpperCase()} &bull; Approximate area: ${pin.addressLabel}</span>`
          )
          .addTo(layerGroup);
        bounds.push([pin.lat, pin.lng]);
      }
      if (bounds.length > 1) {
        map.fitBounds(bounds, { padding: [36, 36] });
      } else {
        map.setView(bounds[0], 14);
      }
      return;
    }

    // Draggable pin + approximate public privacy circle for interactive reporting
    L.circle([activeCoords.lat, activeCoords.lng], {
      radius: 150,
      color: '#2563EB',
      weight: 1,
      fillColor: '#2563EB',
      fillOpacity: 0.12,
    }).addTo(layerGroup);

    const marker = L.marker([activeCoords.lat, activeCoords.lng], {
      draggable: !readonly,
      icon: createPinIcon('#2563EB'),
    })
      .bindPopup(activeCoords.addressLabel || 'Drag marker to adjust location')
      .addTo(layerGroup);

    if (!readonly) {
      marker.on('dragend', () => {
        const pos = marker.getLatLng();
        onChangeRef.current?.({
          lat: Number(pos.lat.toFixed(5)),
          lng: Number(pos.lng.toFixed(5)),
          addressLabel:
            addressLabelRef.current ||
            `Adjusted Pin (${pos.lat.toFixed(4)}, ${pos.lng.toFixed(4)})`,
        });
      });
    }

    map.setView([activeCoords.lat, activeCoords.lng], map.getZoom());
  }, [activeCoords.lat, activeCoords.lng, activeCoords.addressLabel, markers, readonly]);

  const handleGeocodeSearch = async () => {
    const query = geocodeQuery.trim();
    if (!query || !onChange) return;
    setSearchingGeo(true);
    setGeoMessage(null);
    try {
      const url = `https://nominatim.openstreetmap.org/search?format=json&limit=5&q=${encodeURIComponent(
        query
      )}`;
      const res = await fetch(url, {
        headers: { Accept: 'application/json' },
      });
      if (!res.ok) throw new Error('Geocoding lookup unavailable');
      const results = (await res.json()) as NominatimResult[];
      setGeocodeResults(results);
      if (results.length === 0) {
        setGeoMessage('No matching places found. Try a broader landmark or neighborhood.');
      }
    } catch {
      setGeoMessage('Unable to reach OpenStreetMap geocoding right now. You can click or drag the map pin directly.');
    } finally {
      setSearchingGeo(false);
    }
  };

  const selectGeocodeResult = (item: NominatimResult) => {
    if (!onChange) return;
    const lat = Number(Number(item.lat).toFixed(5));
    const lng = Number(Number(item.lon).toFixed(5));
    const shortLabel = item.display_name.split(',').slice(0, 3).join(',').trim();
    onChange({ lat, lng, addressLabel: shortLabel });
    setGeocodeResults([]);
    setGeoMessage(null);
  };

  const handleUseCurrentLocation = () => {
    if (!navigator.geolocation || !onChange) {
      setGeoMessage('Geolocation is not supported by this browser.');
      return;
    }
    setLocating(true);
    setGeoMessage(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        onChange({
          lat: Number(pos.coords.latitude.toFixed(5)),
          lng: Number(pos.coords.longitude.toFixed(5)),
          addressLabel: value?.addressLabel || 'Current Device Location',
        });
        setLocating(false);
      },
      (err) => {
        setLocating(false);
        setGeoMessage(
          err.code === err.PERMISSION_DENIED
            ? 'Location permission denied. Click the map or search an address instead.'
            : 'Unable to determine current location. Please pin on the map.'
        );
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  return (
    <div className="space-y-3">
      {!readonly && onChange && (
        <div className="space-y-2.5">
          {/* Nominatim Geocoding Search */}
          <div className="flex flex-col gap-2 sm:flex-row">
            <div className="relative flex-1">
              <label htmlFor="geocode-search-input" className="sr-only">
                Search place or address via OpenStreetMap
              </label>
              <Search
                className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                id="geocode-search-input"
                type="text"
                value={geocodeQuery}
                onChange={(e) => setGeocodeQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void handleGeocodeSearch();
                  }
                }}
                placeholder="Search landmark, transit station, or neighborhood..."
                className="min-h-11 w-full rounded-xl border border-slate-200 bg-white pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
            </div>
            <button
              type="button"
              disabled={searchingGeo || !geocodeQuery.trim()}
              onClick={() => void handleGeocodeSearch()}
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-blue-600 dark:hover:bg-blue-700"
            >
              {searchingGeo ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Search className="h-4 w-4" aria-hidden="true" />
              )}
              Find on Map
            </button>
            <button
              type="button"
              disabled={locating}
              onClick={handleUseCurrentLocation}
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:outline-none disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <LocateFixed className="h-4 w-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
              {locating ? 'Locating...' : 'Use My Location'}
            </button>
          </div>

          {geocodeResults.length > 0 && (
            <ul
              aria-label="Geocoding results"
              className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm dark:divide-slate-800 dark:border-slate-700 dark:bg-slate-900"
            >
              {geocodeResults.map((res) => (
                <li key={res.place_id}>
                  <button
                    type="button"
                    onClick={() => selectGeocodeResult(res)}
                    className="flex w-full items-start gap-2 px-3.5 py-2.5 text-left text-xs text-slate-700 hover:bg-blue-50 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-blue-600" aria-hidden="true" />
                    <span>{res.display_name}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}

          {/* Public Location Label */}
          <div className="relative">
            <label
              htmlFor="location-label-input"
              className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Approximate Public Location Label * (avoid entering your exact home street number)
            </label>
            <input
              id="location-label-input"
              type="text"
              required
              value={value?.addressLabel ?? ''}
              onChange={(e) =>
                onChange({
                  lat: activeCoords.lat,
                  lng: activeCoords.lng,
                  addressLabel: e.target.value,
                })
              }
              placeholder="e.g. Main Library South Entrance, Civic Center"
              className="min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
          </div>

          {geoMessage && (
            <p role="status" className="text-xs text-amber-700 dark:text-amber-300">
              {geoMessage}
            </p>
          )}
        </div>
      )}

      <div
        ref={containerRef}
        aria-label="Interactive OpenStreetMap location view"
        className={`${heightClassName} w-full overflow-hidden rounded-2xl border border-slate-200 bg-slate-100 dark:border-slate-700 dark:bg-slate-800`}
      />

      {!readonly && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
          <span className="font-mono-tabular">
            Click map or drag marker &bull; Lat {activeCoords.lat.toFixed(4)}, Lng{' '}
            {activeCoords.lng.toFixed(4)}
          </span>
          <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
            <Shield className="h-3.5 w-3.5" aria-hidden="true" />
            ~150m fuzzy radius shown publicly
          </span>
        </div>
      )}
    </div>
  );
}
