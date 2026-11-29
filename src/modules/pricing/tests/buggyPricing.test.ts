import { describe, it, expect } from "vitest";
import { calculateBuggyPricing, isBuggyPricingConfig } from "../buggyPricing.js";

describe("Buggy Pricing & Occupancy Engine (calculateBuggyPricing)", () => {
  const sampleConfig = {
    riderPrice: 1300,
    adultPassengerPrice: 1200,
    childPassengerPrice: 1000,
    currency: "THB",
  };

  it("recognizes valid Buggy pricing configs", () => {
    expect(isBuggyPricingConfig(sampleConfig)).toBe(true);
    expect(isBuggyPricingConfig(null)).toBe(false);
    expect(isBuggyPricingConfig({})).toBe(false);
  });

  it("supports Rider-only booking (0 passengers)", () => {
    const res = calculateBuggyPricing(sampleConfig, {
      buggyQuantity: 1,
      riders: 1,
      adultPassengers: 0,
      childPassengers: 0,
      maxCapacityPerBuggy: 2,
    });
    expect(res.riderSubtotal).toBe(1300);
    expect(res.adultPassengerSubtotal).toBe(0);
    expect(res.childPassengerSubtotal).toBe(0);
    expect(res.subtotal).toBe(1300);
  });

  it("supports Adult Passenger-only booking (0 riders — rider not mandatory)", () => {
    const res = calculateBuggyPricing(sampleConfig, {
      buggyQuantity: 1,
      riders: 0,
      adultPassengers: 2,
      childPassengers: 0,
      maxCapacityPerBuggy: 2,
    });
    expect(res.riderQuantity).toBe(0);
    expect(res.adultPassengerSubtotal).toBe(2400);
    expect(res.subtotal).toBe(2400);
  });

  it("supports Child Passenger booking (0 riders)", () => {
    const res = calculateBuggyPricing(sampleConfig, {
      buggyQuantity: 1,
      riders: 0,
      adultPassengers: 0,
      childPassengers: 1,
      maxCapacityPerBuggy: 2,
    });
    expect(res.childPassengerSubtotal).toBe(1000);
    expect(res.subtotal).toBe(1000);
  });

  it("supports Rider + Adult Passenger + Child Passenger across multiple Buggies", () => {
    const res = calculateBuggyPricing(sampleConfig, {
      buggyQuantity: 2,
      riders: 1,
      adultPassengers: 2,
      childPassengers: 1,
      maxCapacityPerBuggy: 2,
    });
    // (1 × 1300) + (2 × 1200) + (1 × 1000) = 4,700
    expect(res.totalOccupants).toBe(4);
    expect(res.subtotal).toBe(4700);
  });

  it("rejects over-capacity bookings and zero-occupant bookings", () => {
    expect(() =>
      calculateBuggyPricing(sampleConfig, {
        buggyQuantity: 1,
        riders: 1,
        adultPassengers: 2,
        childPassengers: 0,
        maxCapacityPerBuggy: 2,
      })
    ).toThrow(/maximum of 2 occupants/i);

    expect(() =>
      calculateBuggyPricing(sampleConfig, {
        buggyQuantity: 1,
        riders: 0,
        adultPassengers: 0,
        childPassengers: 0,
      })
    ).toThrow(/at least 1 occupant/i);
  });
});
