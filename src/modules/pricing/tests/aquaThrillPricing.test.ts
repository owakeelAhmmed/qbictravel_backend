import { describe, it, expect } from "vitest";
import {
  calculateAquaThrillPricing,
  isAquaThrillConfig,
  type AquaThrillConfig,
} from "../aquaThrillPricing.js";

const SAMPLE_CONFIG: AquaThrillConfig = {
  currency: "THB",
  durations: [
    {
      id: "1h",
      label: "1 Hour (Fun & Easy Escape)",
      durationMinutes: 60,
      transferMode: "SELF_TRANSFER",
      isActive: true,
    },
    {
      id: "2h",
      label: "2 Hours (Explore More)",
      durationMinutes: 120,
      transferMode: "SELF_TRANSFER",
      isActive: true,
    },
    {
      id: "4h",
      label: "4 Hours (Adventure / Half Day Trip)",
      durationMinutes: 240,
      transferMode: "HOTEL_TRANSFER",
      isActive: true,
    },
  ],
  boats: [
    {
      id: "1h-12ft",
      durationId: "1h",
      boatModel: "Aquathrill 12 FT",
      boatLengthFt: 12,
      minPax: 1,
      maxPassengers: 2,
      maxWeightKg: 200,
      sellingPrice: 3500,
      netPrice: 2800,
      vatApplicable: true,
      isActive: true,
    },
    {
      id: "2h-12ft",
      durationId: "2h",
      boatModel: "Aquathrill 12 FT",
      boatLengthFt: 12,
      minPax: 1,
      maxPassengers: 2,
      maxWeightKg: 200,
      sellingPrice: 5500,
      netPrice: 4400,
      vatApplicable: true,
      isActive: true,
    },
    {
      id: "4h-12ft",
      durationId: "4h",
      boatModel: "Aquathrill 12 FT",
      boatLengthFt: 12,
      minPax: 1,
      maxPassengers: 2,
      maxWeightKg: 200,
      sellingPrice: 9900,
      discountedPrice: 7900,
      netPrice: 6500,
      vatApplicable: true,
      isActive: true,
    },
    {
      id: "4h-14ft",
      durationId: "4h",
      boatModel: "Aquathrill 14 FT",
      boatLengthFt: 14,
      minPax: 1,
      maxPassengers: 4,
      maxWeightKg: 400,
      sellingPrice: 10900,
      netPrice: 7500,
      vatApplicable: true,
      isActive: true,
    },
    {
      id: "4h-17ft",
      durationId: "4h",
      boatModel: "Aquathrill 17 FT",
      boatLengthFt: 17,
      minPax: 1,
      maxPassengers: 6,
      maxWeightKg: 500,
      sellingPrice: 11900,
      netPrice: 8500,
      vatApplicable: true,
      isActive: true,
    },
  ],
  transferRules: [
    {
      id: "complimentary",
      label: "Complimentary Round-Trip Transfer",
      chargeType: "COMPLIMENTARY",
      amount: 0,
      areas: [
        "Patong",
        "Tri Trang",
        "Kata",
        "Karon",
        "Kedu",
        "Kalim",
        "Phuket Town",
        "Koh Sirey",
        "Laem Hin",
        "Koh Kaew",
        "Sapam",
      ],
      applicableDurationIds: ["4h"],
    },
    {
      id: "per-person-250",
      label: "Additional Per-Person Surcharge",
      chargeType: "PER_PERSON",
      amount: 250,
      areas: [
        "Kamala",
        "Nakalay",
        "Surin",
        "Bang Tao",
        "Laguna",
        "Panwa",
        "Ao Yon",
        "Rawai",
        "Nai Harn",
        "Saiyuan",
        "Chalong",
      ],
      applicableDurationIds: ["4h"],
    },
    {
      id: "per-vehicle-2000",
      label: "Private Vehicle Surcharge",
      chargeType: "PER_VEHICLE",
      amount: 2000,
      areas: ["Nai Yang", "Airport", "Nai Thon", "Layan", "Ao Por", "Mai Khao"],
      applicableDurationIds: ["4h"],
    },
  ],
};

describe("AquaThrill Pricing Engine", () => {
  it("detects valid AquaThrillConfig", () => {
    expect(isAquaThrillConfig(SAMPLE_CONFIG)).toBe(true);
    expect(isAquaThrillConfig(null)).toBe(false);
    expect(isAquaThrillConfig({ durations: [], boats: [] })).toBe(false);
  });

  it("calculates 1-hour 12 FT with self-transfer (even if pickupArea is passed)", () => {
    const { snapshot, internalNetPrice } = calculateAquaThrillPricing(SAMPLE_CONFIG, {
      boatOptionId: "1h-12ft",
      durationId: "1h",
      passengers: 2,
      pickupArea: "Kamala",
    });
    expect(snapshot.sellingPrice).toBe(3500);
    expect(snapshot.effectiveBoatPrice).toBe(3500);
    expect(snapshot.transferType).toBe("SELF_TRANSFER");
    expect(snapshot.transferSurcharge).toBe(0);
    expect(snapshot.subtotal).toBe(3500);
    expect(internalNetPrice).toBe(2800);
    expect((snapshot as any).netPrice).toBeUndefined();
  });

  it("calculates 2-hour 12 FT with self-transfer", () => {
    const { snapshot, internalNetPrice } = calculateAquaThrillPricing(SAMPLE_CONFIG, {
      boatOptionId: "2h-12ft",
      durationId: "2h",
      passengers: 1,
    });
    expect(snapshot.effectiveBoatPrice).toBe(5500);
    expect(snapshot.transferType).toBe("SELF_TRANSFER");
    expect(snapshot.subtotal).toBe(5500);
    expect(internalNetPrice).toBe(4400);
  });

  it("calculates 4-hour 12 FT with discount and complimentary transfer (Patong)", () => {
    const { snapshot, internalNetPrice } = calculateAquaThrillPricing(SAMPLE_CONFIG, {
      boatOptionId: "4h-12ft",
      durationId: "4h",
      passengers: 2,
      pickupArea: "Patong",
    });
    expect(snapshot.sellingPrice).toBe(9900);
    expect(snapshot.discountedPrice).toBe(7900);
    expect(snapshot.discountAmount).toBe(2000);
    expect(snapshot.effectiveBoatPrice).toBe(7900);
    expect(snapshot.transferType).toBe("HOTEL_TRANSFER");
    expect(snapshot.transferSurcharge).toBe(0);
    expect(snapshot.subtotal).toBe(7900);
    expect(internalNetPrice).toBe(6500);
  });

  it("calculates 4-hour 14 FT with THB 250/person surcharge (Kamala, 4 passengers = THB 1,000)", () => {
    const { snapshot, internalNetPrice } = calculateAquaThrillPricing(SAMPLE_CONFIG, {
      boatOptionId: "4h-14ft",
      durationId: "4h",
      passengers: 4,
      pickupArea: "Kamala",
    });
    expect(snapshot.effectiveBoatPrice).toBe(10900);
    expect(snapshot.transferSurcharge).toBe(1000);
    expect(snapshot.subtotal).toBe(11900);
    expect(internalNetPrice).toBe(7500);
  });

  it("calculates 4-hour 17 FT with THB 2,000/vehicle surcharge (Airport, 6 passengers = THB 2,000)", () => {
    const { snapshot, internalNetPrice } = calculateAquaThrillPricing(SAMPLE_CONFIG, {
      boatOptionId: "4h-17ft",
      durationId: "4h",
      passengers: 6,
      pickupArea: "Airport",
    });
    expect(snapshot.effectiveBoatPrice).toBe(11900);
    expect(snapshot.transferSurcharge).toBe(2000);
    expect(snapshot.subtotal).toBe(13900);
    expect(internalNetPrice).toBe(8500);
  });

  it("rejects incompatible duration and boat combination", () => {
    expect(() =>
      calculateAquaThrillPricing(SAMPLE_CONFIG, {
        boatOptionId: "4h-17ft",
        durationId: "1h",
        passengers: 2,
      })
    ).toThrow(/not compatible/i);
  });

  it("rejects passenger count exceeding boat capacity", () => {
    expect(() =>
      calculateAquaThrillPricing(SAMPLE_CONFIG, {
        boatOptionId: "4h-12ft",
        durationId: "4h",
        passengers: 3,
      })
    ).toThrow(/maximum of 2 passenger/i);
  });

  it("rejects total weight exceeding boat maxWeightKg when provided", () => {
    expect(() =>
      calculateAquaThrillPricing(SAMPLE_CONFIG, {
        boatOptionId: "4h-12ft",
        durationId: "4h",
        passengers: 2,
        totalWeightKg: 220,
      })
    ).toThrow(/maximum weight capacity of 200 KG/i);
  });
});
