import type { City } from "./types";

export const CITY_COORDINATES: Record<
  City,
  { lat: number; lng: number; defaultAddress: string }
> = {
  Bengaluru: {
    lat: 12.9716,
    lng: 77.5946,
    defaultAddress: "MG Road, Bengaluru 560001",
  },
  Mumbai: {
    lat: 19.076,
    lng: 72.8777,
    defaultAddress: "Bandra West, Mumbai 400050",
  },
  Delhi: {
    lat: 28.6139,
    lng: 77.209,
    defaultAddress: "Connaught Place, New Delhi 110001",
  },
  Hyderabad: {
    lat: 17.385,
    lng: 78.4867,
    defaultAddress: "Jubilee Hills, Hyderabad 500033",
  },
  Pune: {
    lat: 18.5204,
    lng: 73.8567,
    defaultAddress: "Koregaon Park, Pune 411001",
  },
  Chennai: {
    lat: 13.0827,
    lng: 80.2707,
    defaultAddress: "T. Nagar, Chennai 600017",
  },
};

function toRadians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

export function haversineKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const earthRadiusKm = 6371;
  const dLat = toRadians(lat2 - lat1);
  const dLng = toRadians(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRadians(lat1)) *
      Math.cos(toRadians(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Number((earthRadiusKm * c).toFixed(2));
}

export function calculateTravelMinutes(distanceKm: number): number {
  // ~20 km/h urban rider speed (3 min/km), bounded to 5..45 min
  const estimated = Math.round(distanceKm * 3);
  return Math.max(5, Math.min(45, estimated));
}

export function calculateEta(params: {
  prepMinutes: number;
  restaurantLat: number;
  restaurantLng: number;
  userLat: number;
  userLng: number;
}): {
  distance_km: number;
  travel_minutes: number;
  prep_minutes: number;
  eta_minutes: number;
} {
  const distance_km = haversineKm(
    params.restaurantLat,
    params.restaurantLng,
    params.userLat,
    params.userLng
  );
  const travel_minutes = calculateTravelMinutes(distance_km);
  const prep_minutes = Math.max(1, Math.round(params.prepMinutes));
  return {
    distance_km,
    travel_minutes,
    prep_minutes,
    eta_minutes: prep_minutes + travel_minutes,
  };
}
