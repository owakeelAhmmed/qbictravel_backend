import { describe, it, expect } from "vitest";
import { calculateAtvPricing, isAtvPricingConfig } from "../atvPricing.js";

describe("ATV Pricing & Occupancy Engine (calculateAtvPricing)", () => {
  const sampleConfig = {
    atvCharterPrice: 1800,
    adultPrice: 1800,
    childPrice: 1300,
    currency: "THB",
  };

  it("recognizes valid ATV pricing configs", () => {
    expect(isAtvPricingConfig(sampleConfig)).toBe(true);
    expect(isAtvPricingConfig(null)).toBe(false);
    expect(isAtvPricingConfig({})).toBe(false);
  });

  it("calculates (ATV Qty × Charter) + (Adults × Adult Price) + (Children × Child Price) for 2 ATVs", () => {
    // 2 ATVs (max 4 pax), 2 adults + 1 child = 3 pax <= 4
    const result = calculateAtvPricing(sampleConfig, {
      atvQuantity: 2,
      adults: 2,
      children: 1,
      maxCapacityPerAtv: 2,
    });

    expect(result.currency).toBe("THB");
    expect(result.atvQuantity).toBe(2);
    expect(result.atvSubtotal).toBe(3600);
    expect(result.adultQuantity).toBe(2);
    expect(result.adultSubtotal).toBe(3600);
    expect(result.childQuantity).toBe(1);
    expect(result.childSubtotal).toBe(1300);
    expect(result.subtotal).toBe(8500);
  });

  it("allows exactly 2 passengers per ATV (1 ATV, 1 adult + 1 child)", () => {
    const result = calculateAtvPricing(sampleConfig, {
      atvQuantity: 1,
      adults: 1,
      children: 1,
      maxCapacityPerAtv: 2,
    });
    expect(result.subtotal).toBe(1800 + 1800 + 1300);
  });

  it("supports ATV charter only, adult-only, and child-only passengers", () => {
    const charterOnly = calculateAtvPricing(sampleConfig, {
      atvQuantity: 2,
      adults: 0,
      children: 0,
    });
    expect(charterOnly.subtotal).toBe(3600);

    const adultOnly = calculateAtvPricing(sampleConfig, {
      atvQuantity: 1,
      adults: 2,
      children: 0,
    });
    expect(adultOnly.subtotal).toBe(1800 + 3600);

    const childOnly = calculateAtvPricing(sampleConfig, {
      atvQuantity: 1,
      adults: 0,
      children: 2,
    });
    expect(childOnly.subtotal).toBe(1800 + 2600);
  });

  it("rejects over-capacity bookings (Adults + Children > ATV Quantity × 2)", () => {
    expect(() =>
      calculateAtvPricing(sampleConfig, {
        atvQuantity: 1,
        adults: 2,
        children: 1,
        maxCapacityPerAtv: 2,
      })
    ).toThrow(/maximum of 2 passengers/i);
  });

  it("rejects negative prices and zero/invalid ATV quantity", () => {
    expect(() =>
      calculateAtvPricing(
        { atvCharterPrice: -100, adultPrice: 1800, childPrice: 1300 },
        { atvQuantity: 1, adults: 1, children: 0 }
      )
    ).toThrow(/negative/i);

    expect(() =>
      calculateAtvPricing(sampleConfig, { atvQuantity: 0, adults: 1, children: 0 })
    ).toThrow(/at least 1/i);
  });
});
