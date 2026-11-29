import { describe, it, expect } from "vitest";
import { calculateAtvPricing, isAtvPricingConfig } from "../atvPricing.js";

describe("ATV Fixed Pricing Engine (calculateAtvPricing)", () => {
  it("recognizes valid ATV pricing configs", () => {
    expect(
      isAtvPricingConfig({
        atvCharterPrice: 1800,
        adultPrice: 1800,
        childPrice: 1300,
      })
    ).toBe(true);
    expect(isAtvPricingConfig(null)).toBe(false);
    expect(isAtvPricingConfig({})).toBe(false);
  });

  it("calculates (ATV Qty × Charter) + (Adults × Adult Price) + (Children × Child Price) = 6,700", () => {
    const result = calculateAtvPricing(
      {
        atvCharterPrice: 1800,
        adultPrice: 1800,
        childPrice: 1300,
        currency: "THB",
      },
      { atvQuantity: 1, adults: 2, children: 1 }
    );

    expect(result.currency).toBe("THB");
    expect(result.atvQuantity).toBe(1);
    expect(result.atvCharterPrice).toBe(1800);
    expect(result.atvSubtotal).toBe(1800);
    expect(result.adultQuantity).toBe(2);
    expect(result.adultPrice).toBe(1800);
    expect(result.adultSubtotal).toBe(3600);
    expect(result.childQuantity).toBe(1);
    expect(result.childPrice).toBe(1300);
    expect(result.childSubtotal).toBe(1300);
    expect(result.subtotal).toBe(6700);
  });

  it("calculates ATV charter only when adult and child quantities are 0", () => {
    const result = calculateAtvPricing(
      {
        atvCharterPrice: 1800,
        adultPrice: 1800,
        childPrice: 1300,
        currency: "THB",
      },
      { atvQuantity: 2, adults: 0, children: 0 }
    );

    expect(result.atvSubtotal).toBe(3600);
    expect(result.adultSubtotal).toBe(0);
    expect(result.childSubtotal).toBe(0);
    expect(result.subtotal).toBe(3600);
  });

  it("rejects negative prices and zero total quantities", () => {
    expect(() =>
      calculateAtvPricing(
        { atvCharterPrice: -100, adultPrice: 1800, childPrice: 1300 },
        { atvQuantity: 1, adults: 1, children: 0 }
      )
    ).toThrow(/negative/i);

    expect(() =>
      calculateAtvPricing(
        { atvCharterPrice: 1800, adultPrice: 1800, childPrice: 1300 },
        { atvQuantity: 0, adults: 0, children: 0 }
      )
    ).toThrow(/at least 1/i);
  });
});
