import { describe, it, expect } from "vitest";
import {
  calculateTourPackagePricing,
  isTourPackagePricingConfig,
  isTourPackagePickupConfig,
  type TourPackagePricingConfig,
  type TourPackagePickupConfig,
} from "../tourPackagePricing.js";

const SAMPLE_CONFIG: TourPackagePricingConfig = {
  currency: "THB",
  adultPrice: 2000,
  childPrice: 1600,
  freeInfant: true,
  childAgeRange: "3-10",
  infantAgeRange: "0-2",
  minGuests: 1,
  maxGuests: 20,
  languageGuidePrice: 1500,
};

const SAMPLE_PICKUP: TourPackagePickupConfig = {
  locations: [
    { id: "loc-1", location: "Patong", pickupTime: "07:30 - 07:45" },
    { id: "loc-2", location: "Kata / Karon", pickupTime: "07:15 - 07:30" },
  ],
  freeTransferPiers: ["Royal Phuket Marina", "Ao Po Pier"],
  privateTransferPrice: 1500,
  privateTransferMaxPassengers: 8,
  currency: "THB",
};

describe("Tour Package Pricing Engine", () => {
  it("detects valid TourPackagePricingConfig", () => {
    expect(isTourPackagePricingConfig(SAMPLE_CONFIG)).toBe(true);
    expect(isTourPackagePricingConfig(null)).toBe(false);
    expect(isTourPackagePricingConfig({ adultPrice: 0 })).toBe(false);
  });

  it("calculates mixed adult, child, and free infant booking", () => {
    const snap = calculateTourPackagePricing(SAMPLE_CONFIG, {
      adults: 2,
      children: 1,
      infants: 1,
    });
    expect(snap.adultSubtotal).toBe(4000);
    expect(snap.childSubtotal).toBe(1600);
    expect(snap.infantSubtotal).toBe(0);
    expect(snap.subtotal).toBe(5600);
    expect(snap.childAgeRange).toBe("3-10");
  });

  it("applies optional discounted adult price and optional language guide", () => {
    const snap = calculateTourPackagePricing(
      { ...SAMPLE_CONFIG, discountedPrice: 1800 },
      { adults: 2, children: 0, infants: 0, includeLanguageGuide: true }
    );
    expect(snap.adultPrice).toBe(1800);
    expect(snap.adultSubtotal).toBe(3600);
    expect(snap.languageGuideSelected).toBe(true);
    expect(snap.languageGuidePrice).toBe(1500);
    expect(snap.subtotal).toBe(5100);
  });

  it("enforces minGuests and maxGuests limits", () => {
    expect(() =>
      calculateTourPackagePricing(
        { ...SAMPLE_CONFIG, minGuests: 2 },
        { adults: 1, children: 0, infants: 0 }
      )
    ).toThrow(/at least 2 guest/i);

    expect(() =>
      calculateTourPackagePricing(
        { ...SAMPLE_CONFIG, maxGuests: 4 },
        { adults: 3, children: 2, infants: 0 }
      )
    ).toThrow(/maximum of 4 guest/i);

    expect(() =>
      calculateTourPackagePricing(SAMPLE_CONFIG, { adults: 0, children: 0, infants: 0 })
    ).toThrow(/at least 1 guest/i);
  });

  it("supports paid infants when freeInfant is false", () => {
    const snap = calculateTourPackagePricing(
      { ...SAMPLE_CONFIG, freeInfant: false, infantPrice: 500 },
      { adults: 1, children: 0, infants: 2 }
    );
    expect(snap.freeInfant).toBe(false);
    expect(snap.infantPrice).toBe(500);
    expect(snap.infantSubtotal).toBe(1000);
    expect(snap.subtotal).toBe(3000);
  });

  it("calculates private transfer surcharge, multi-van capacity, pickup resolution, and VAT", () => {
    expect(isTourPackagePickupConfig(SAMPLE_PICKUP)).toBe(true);
    expect(isTourPackagePickupConfig(null)).toBe(false);

    // 1-8 passengers -> 1 van (1500 THB) + 7% VAT
    const snap1 = calculateTourPackagePricing(SAMPLE_CONFIG, {
      adults: 2,
      children: 1,
      infants: 0,
      includeLanguageGuide: true,
      isPrivateTransfer: true,
      pickupLocation: "Patong",
      pickupConfig: SAMPLE_PICKUP,
      packageName: "Phi Phi Island Premium",
      taxRate: 7,
    });
    // Adult 4000 + Child 1600 + Guide 1500 = 7100; Private Transfer = 1500 -> taxable 8600; 7% VAT = 602 -> 9202
    expect(snap1.packageName).toBe("Phi Phi Island Premium");
    expect(snap1.pickupLocation).toBe("Patong");
    expect(snap1.pickupTime).toBe("07:30 - 07:45");
    expect(snap1.isPrivateTransfer).toBe(true);
    expect(snap1.privateTransferVans).toBe(1);
    expect(snap1.privateTransferPrice).toBe(1500);
    expect(snap1.taxRate).toBe(7);
    expect(snap1.taxAmount).toBe(602);
    expect(snap1.finalTotal).toBe(9202);

    // 9 passengers -> 2 vans (3000 THB)
    const snap2 = calculateTourPackagePricing(SAMPLE_CONFIG, {
      adults: 9,
      children: 0,
      infants: 0,
      isPrivateTransfer: true,
      pickupConfig: SAMPLE_PICKUP,
    });
    expect(snap2.privateTransferVans).toBe(2);
    expect(snap2.privateTransferPrice).toBe(3000);
    expect(snap2.finalTotal).toBe(21000);
  });
});
