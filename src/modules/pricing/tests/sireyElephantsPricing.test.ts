import { describe, it, expect } from "vitest";
import {
  calculateSireyElephantsPricing,
  isSireyElephantsConfig,
  type SireyElephantsConfig,
} from "../sireyElephantsPricing.js";

const SAMPLE_CONFIG: SireyElephantsConfig = {
  currency: "THB",
  programs: [
    {
      id: "prog-a",
      name: "Program A — Feed and Care",
      duration: "45 minutes – 1 hour",
      availability: "Daily, 09:00 AM – 05:00 PM",
      activities: [
        "Make vitamin balls",
        "Feed elephants",
        "Walk alongside elephants",
        "Enjoy the sea view",
      ],
      adultSellingPrice: 800,
      childSellingPrice: 900,
      adultNetPrice: 600,
      childNetPrice: 600,
    },
    {
      id: "prog-b",
      name: "Program B — Feed and Bathe at the Private Beach",
      duration: "2.5 hours",
      availability: "Daily, 09:30 AM – 01:30 PM",
      activities: [
        "Make vitamin balls",
        "Feed elephants",
        "Private beach access",
        "Bathe and play with elephants",
      ],
      adultSellingPrice: 2900,
      childSellingPrice: 2500,
      adultNetPrice: 1500,
      childNetPrice: 1200,
    },
  ],
  photography: {
    enabled: true,
    startingPrice: 300,
    price: 500,
  },
};

describe("Sirey Elephants Pricing Engine (calculateSireyElephantsPricing)", () => {
  it("validates Sirey Elephants config structure", () => {
    expect(isSireyElephantsConfig(SAMPLE_CONFIG)).toBe(true);
    expect(isSireyElephantsConfig({ programs: [] })).toBe(false);
    expect(isSireyElephantsConfig(null)).toBe(false);
  });

  it("calculates Program A adult-only, child-only, mixed, and free infants", () => {
    const adultOnly = calculateSireyElephantsPricing(SAMPLE_CONFIG, {
      programId: "prog-a",
      adults: 2,
      children: 0,
      infants: 1,
    });
    expect(adultOnly.subtotal).toBe(1600);
    expect(adultOnly.infantSubtotal).toBe(0);

    const childOnly = calculateSireyElephantsPricing(SAMPLE_CONFIG, {
      programId: "prog-a",
      adults: 0,
      children: 2,
      infants: 0,
    });
    expect(childOnly.subtotal).toBe(1800);

    const infantOnly = calculateSireyElephantsPricing(SAMPLE_CONFIG, {
      programId: "prog-a",
      adults: 0,
      children: 0,
      infants: 1,
    });
    expect(infantOnly.subtotal).toBe(0);
    expect(infantOnly.infantQuantity).toBe(1);
  });

  it("uses separate prices for Program B and includes photography only when selected", () => {
    const withoutPhoto = calculateSireyElephantsPricing(SAMPLE_CONFIG, {
      programId: "prog-b",
      adults: 2,
      children: 1,
      infants: 1,
      includePhotography: false,
    });
    // (2 × 2900) + (1 × 2500) + 0 = 8300
    expect(withoutPhoto.subtotal).toBe(8300);
    expect(withoutPhoto.photographySelected).toBe(false);
    expect(withoutPhoto.photographyPrice).toBe(0);

    const withPhoto = calculateSireyElephantsPricing(SAMPLE_CONFIG, {
      programId: "prog-b",
      adults: 2,
      children: 1,
      infants: 1,
      includePhotography: true,
    });
    expect(withPhoto.photographySelected).toBe(true);
    expect(withPhoto.photographyPrice).toBe(500);
    expect(withPhoto.subtotal).toBe(8800);
  });

  it("rejects unknown program IDs and 0 total guests", () => {
    expect(() =>
      calculateSireyElephantsPricing(SAMPLE_CONFIG, {
        programId: "unknown",
        adults: 1,
      })
    ).toThrow(/does not exist/i);

    expect(() =>
      calculateSireyElephantsPricing(SAMPLE_CONFIG, {
        programId: "prog-a",
        adults: 0,
        children: 0,
        infants: 0,
      })
    ).toThrow(/at least 1 guest/i);
  });
});
