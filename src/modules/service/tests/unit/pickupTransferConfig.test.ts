import { describe, it, expect } from "vitest";
import {
  validatePickupAndTransferConfig,
  resolveTransferTypeForZone,
  formatMeetingPointEmailText,
  formatMeetingPointEmailHtml,
  isValidPickupTimeString,
} from "../../../../shared/utils/pickupTransferConfig.js";

describe("pickupTransferConfig", () => {
  it("validates pickup time strings cleanly", () => {
    expect(isValidPickupTimeString("08:00 AM")).toBe(true);
    expect(isValidPickupTimeString("07:40 - 08:00")).toBe(true);
    expect(isValidPickupTimeString("13:30")).toBe(true);
    expect(isValidPickupTimeString("invalid-time")).toBe(false);
  });

  it("resolves transferType explicitly and falls back cleanly", () => {
    expect(resolveTransferTypeForZone({ transferType: "FREE", surchargeAmount: 500 })).toBe("FREE");
    expect(resolveTransferTypeForZone({ transferType: "PAID", surchargeAmount: 500 })).toBe("PAID");
    expect(resolveTransferTypeForZone({ transferType: "PRIVATE", privateTransferCharge: 1800 })).toBe("PRIVATE");
    expect(resolveTransferTypeForZone({ surchargeAmount: 0, hasPrivateTransfer: false })).toBe("FREE");
    expect(resolveTransferTypeForZone({ surchargeAmount: 400, hasPrivateTransfer: false })).toBe("PAID");
    // Legacy zone with free standard pickup + optional private upgrade defaults to FREE unless transferType === "PRIVATE"
    expect(resolveTransferTypeForZone({ surchargeAmount: 0, hasPrivateTransfer: true, privateTransferCharge: 1600 })).toBe("FREE");
  });

  it("rejects negative transfer prices, Paid with 0, Private with 0, and invalid time formats", () => {
    const errors = validatePickupAndTransferConfig(
      {
        pickupZones: [
          { zoneName: "Custom Zone A", transferType: "PAID", surchargeAmount: 0 },
          { zoneName: "Custom Zone B", transferType: "PRIVATE", privateTransferCharge: -100 },
          { zoneName: "Custom Zone C", morningPickupTime: "not-a-time", surchargeAmount: -50 },
        ],
      },
      { strictForPublish: true }
    );
    expect(errors.some((e) => /Paid Transfer requires/i.test(e))).toBe(true);
    expect(errors.some((e) => /private transfer price cannot be negative/i.test(e))).toBe(true);
    expect(errors.some((e) => /invalid morning pickup time/i.test(e))).toBe(true);
  });

  it("accepts valid No Transfer Needed meeting point config and formats confirmation email", () => {
    const errors = validatePickupAndTransferConfig(
      {
        pickupZones: [
          {
            zoneName: "Boat Lagoon Pier",
            morningPickupTime: "08:15 AM",
            afternoonPickupTime: "12:15 PM",
            transferType: "PAID",
            surchargeAmount: 500,
            isActive: true,
          },
        ],
        metadata: {
          transferSettings: {
            allowNoTransferNeeded: true,
            meetingPoint: {
              name: "AA Marina Pier",
              address: "77/14 Moo 7, Ratsada, Mueang Phuket 83000",
              googleMapsUrl: "https://maps.google.com/?q=7.9214,98.4142",
              latitude: 7.9214,
              longitude: 98.4142,
            },
          },
        },
      },
      { strictForPublish: true }
    );
    expect(errors).toEqual([]);

    const snapshot = {
      transferMode: "NO_TRANSFER" as const,
      pickupZoneId: null,
      pickupZoneName: null,
      pickupTime: null,
      appliedTransferPrice: 0,
      currency: "THB",
      meetingPoint: {
        name: "AA Marina Pier",
        address: "77/14 Moo 7, Ratsada, Mueang Phuket 83000",
        googleMapsUrl: "https://maps.google.com/?q=7.9214,98.4142",
        latitude: 7.9214,
        longitude: 98.4142,
      },
    };
    const text = formatMeetingPointEmailText(snapshot);
    const html = formatMeetingPointEmailHtml(snapshot);
    expect(text).toContain("No Transfer Needed");
    expect(text).toContain("AA Marina Pier");
    expect(text).toContain("https://maps.google.com/?q=7.9214,98.4142");
    expect(text).toContain("7.9214, 98.4142");
    expect(html).toContain('href="https://maps.google.com/?q=7.9214,98.4142"');
    expect(html).toContain("Open Meeting Point in Google Maps");
  });
});
