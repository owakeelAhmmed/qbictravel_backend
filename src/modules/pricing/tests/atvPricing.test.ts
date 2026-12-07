import { describe, it, expect } from "vitest";
import {
  calculateAtvPricing,
  isAtvPricingConfig,
  validateAtvPickupSelection,
} from "../atvPricing.js";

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

  it("resolves active durationOptionId for Driver/Passenger pricing and rejects inactive/invalid options", () => {
    const configWithDurations = {
      ...sampleConfig,
      durationOptions: [
        { id: "d-30m", durationValue: 30, durationUnit: "MINUTES" as const, driverPrice: 1200, passengerPrice: 900, routeDescription: "Sea View + Jungle", isActive: true },
        { id: "d-60m", durationValue: 60, durationUnit: "MINUTES" as const, driverPrice: 1800, passengerPrice: 1300, routeDescription: "Big Buddha + Sea View + Jungle", isActive: true },
        { id: "d-90m", durationValue: 1.5, durationUnit: "HOURS" as const, driverPrice: 2200, passengerPrice: 1600, routeDescription: "Big Buddha + Sea View + Jungle", isActive: true },
        { id: "d-120m", durationValue: 2, durationUnit: "HOURS" as const, driverPrice: 2500, passengerPrice: 2200, routeDescription: "Big Buddha + Sea View + Jungle", isActive: true },
        { id: "d-off", durationValue: 3, durationUnit: "HOURS" as const, driverPrice: 3000, passengerPrice: 2500, routeDescription: "Inactive", isActive: false },
      ],
    };

    const snap = calculateAtvPricing(configWithDurations, {
      atvQuantity: 1,
      adults: 1,
      children: 0,
      durationOptionId: "d-90m",
    });
    expect(snap.atvCharterPrice).toBe(2200);
    expect(snap.adultPrice).toBe(1600);
    expect(snap.subtotal).toBe(3800);
    expect(snap.durationLabel).toBe("1.5 Hours");
    expect(snap.routeDescription).toBe("Big Buddha + Sea View + Jungle");

    expect(() =>
      calculateAtvPricing(configWithDurations, { atvQuantity: 1, adults: 1, durationOptionId: "d-off" })
    ).toThrow(/invalid or inactive/i);

    expect(() =>
      calculateAtvPricing(configWithDurations, { atvQuantity: 1, adults: 1, durationOptionId: "missing" })
    ).toThrow(/invalid or inactive/i);

    expect(() =>
      calculateAtvPricing(configWithDurations, { atvQuantity: 1, adults: 1 })
    ).toThrow(/select an ATV duration option/i);

    const allInactiveConfig = {
      ...sampleConfig,
      durationOptions: [
        { id: "d-off", durationValue: 30, durationUnit: "MINUTES" as const, driverPrice: 1200, passengerPrice: 900, isActive: false },
      ],
    };
    expect(() =>
      calculateAtvPricing(allInactiveConfig, { atvQuantity: 1, adults: 1, durationOptionId: "d-off" })
    ).toThrow(/no active ATV duration options/i);

    // Explicit Driver/Rider & Passenger quantities across all 4 durations (1D+1P, 2D+1P, 1D+2P)
    const cases = [
      { id: "d-30m", rider: 1200, passenger: 900, t11: 2100, t21: 3300, t12: 3000 },
      { id: "d-60m", rider: 1800, passenger: 1300, t11: 3100, t21: 4900, t12: 4400 },
      { id: "d-90m", rider: 2200, passenger: 1600, t11: 3800, t21: 6000, t12: 5400 },
      { id: "d-120m", rider: 2500, passenger: 2200, t11: 4700, t21: 7200, t12: 6900 },
    ];
    for (const tc of cases) {
      const s11 = calculateAtvPricing(configWithDurations, {
        durationOptionId: tc.id,
        riderQuantity: 1,
        passengerQuantity: 1,
      });
      expect(s11.driverQuantity).toBe(1);
      expect(s11.driverUnitPrice).toBe(tc.rider);
      expect(s11.riderQuantity).toBe(1);
      expect(s11.riderUnitPrice).toBe(tc.rider);
      expect(s11.passengerQuantity).toBe(1);
      expect(s11.passengerUnitPrice).toBe(tc.passenger);
      expect(s11.subtotal).toBe(tc.t11);

      const s21 = calculateAtvPricing(configWithDurations, {
        durationOptionId: tc.id,
        riderQuantity: 2,
        passengerQuantity: 1,
      });
      expect(s21.subtotal).toBe(tc.t21);

      const s12 = calculateAtvPricing(configWithDurations, {
        durationOptionId: tc.id,
        riderQuantity: 1,
        passengerQuantity: 2,
      });
      expect(s12.subtotal).toBe(tc.t12);
    }

    // Rider-only (0 Passengers)
    const riderOnly = calculateAtvPricing(configWithDurations, {
      durationOptionId: "d-60m",
      riderQuantity: 2,
      passengerQuantity: 0,
    });
    expect(riderOnly.subtotal).toBe(3600);
    expect(riderOnly.passengerQuantity).toBe(0);

    // Rejects children > 0 and negative passengerQuantity on duration-based ATV
    expect(() =>
      calculateAtvPricing(configWithDurations, {
        durationOptionId: "d-60m",
        riderQuantity: 1,
        passengerQuantity: 0,
        children: 1,
      })
    ).toThrow(/child pricing is not supported/i);

    expect(() =>
      calculateAtvPricing(configWithDurations, {
        durationOptionId: "d-60m",
        riderQuantity: 1,
        passengerQuantity: -1,
      })
    ).toThrow(/cannot be negative/i);
  });

  it("validates ATV pickup area & time against atvPickupSchedule, rejects mismatches, and allows direct arrival", () => {
    const schedule = {
      sessions: [
        { area: "Patong", firstPickup: "08:30 AM", secondPickup: "12:00 PM", thirdPickup: "02:30 PM" },
        { area: "Kata–Karon", firstPickup: "08:45 AM", secondPickup: "12:15 PM", thirdPickup: "02:45 PM" },
        { area: "Rawai–Chalong–Nai Harn", firstPickup: "08:30 AM", secondPickup: "11:00 AM", thirdPickup: "01:30 PM" },
      ],
    };

    expect(validateAtvPickupSelection(schedule, "Patong", "12:00 PM")).toEqual({
      pickupArea: "Patong",
      pickupTime: "12:00 PM",
    });
    expect(validateAtvPickupSelection(schedule, "Kata–Karon", "02:45 PM")).toEqual({
      pickupArea: "Kata–Karon",
      pickupTime: "02:45 PM",
    });
    expect(validateAtvPickupSelection(schedule, "Rawai–Chalong–Nai Harn", "11:00 AM")).toEqual({
      pickupArea: "Rawai–Chalong–Nai Harn",
      pickupTime: "11:00 AM",
    });
    // Direct arrival (no pickup selected) remains allowed
    expect(validateAtvPickupSelection(schedule, undefined, undefined)).toEqual({});

    // Mismatched area/time and missing time rejected
    expect(() => validateAtvPickupSelection(schedule, "Patong", "08:45 AM")).toThrow(/not valid/i);
    expect(() => validateAtvPickupSelection(schedule, "Patong", "")).toThrow(/both ATV pickup area and pickup time/i);
    expect(() => validateAtvPickupSelection(schedule, "Unknown", "08:30 AM")).toThrow(/not in the configured pickup schedule/i);
  });
});
