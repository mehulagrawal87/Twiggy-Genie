import { describe, expect, it } from "vitest";
import { calculateEta, calculateTravelMinutes, haversineKm } from "@/lib/eta";

describe("ETA distance and prep calculation", () => {
  it("calculates non-negative distance, bounded travel time, and total ETA", () => {
    const sameSpot = haversineKm(12.9716, 77.5946, 12.9716, 77.5946);
    expect(sameSpot).toBe(0);
    expect(calculateTravelMinutes(sameSpot)).toBe(5);

    const farSpot = calculateTravelMinutes(30);
    expect(farSpot).toBe(45);

    const eta = calculateEta({
      prepMinutes: 18,
      restaurantLat: 12.99,
      restaurantLng: 77.61,
      userLat: 12.9716,
      userLng: 77.5946,
    });

    expect(eta.distance_km).toBeGreaterThan(0);
    expect(eta.travel_minutes).toBeGreaterThanOrEqual(5);
    expect(eta.eta_minutes).toBe(eta.prep_minutes + eta.travel_minutes);
  });
});
