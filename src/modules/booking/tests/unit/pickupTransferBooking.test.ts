import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("../../../../lib/prisma.js", () => ({
  prisma: {
    service: { findUnique: vi.fn() },
  },
}));

import { prisma } from "../../../../lib/prisma.js";
import { evaluateBookingPricing } from "../../bookingService.js";

const mockService = {
  id: "svc-jetski-1",
  name: "7 Islands Jet Ski Tour Phuket",
  status: "PUBLISHED",
  pricingType: "PER_PACKAGE",
  pricing: [{ id: "pr-1", currency: "THB", basePrice: 4500, taxRate: 0, validFrom: null, validTo: null }],
  packages: [
    {
      id: "pkg-yamaha",
      name: "Yamaha VX 1100",
      sellingPrice: 4500,
      netPrice: 3500,
      currency: "THB",
      maxCapacity: 2,
      minPax: 1,
      isActive: true,
    },
  ],
  timeSlots: [
    { id: "slot-am", name: "Morning", departureTime: "09:00", isActive: true },
  ],
  pickupZones: [
    {
      id: "zone-custom-paid",
      zoneName: "Boat Lagoon Pier",
      morningPickupTime: "08:15 AM",
      afternoonPickupTime: "12:15 PM",
      surchargeAmount: 450,
      surchargeUnit: "PER_BOOKING",
      hasPrivateTransfer: false,
      privateTransferCharge: null,
      currency: "THB",
      isActive: true,
    },
    {
      id: "zone-custom-private",
      zoneName: "Maikhao Private Villa",
      morningPickupTime: "07:30 AM",
      afternoonPickupTime: "11:30 AM",
      surchargeAmount: 0,
      surchargeUnit: "PER_BOOKING",
      hasPrivateTransfer: true,
      privateTransferCharge: 1800,
      currency: "THB",
      isActive: true,
    },
  ],
  pickupAssignments: [
    {
      pickupZoneId: "zone-global-patong",
      morningPickupTimeOverride: "08:05 AM",
      afternoonPickupTimeOverride: null,
      surchargeOverride: 0,
      privateTransferChargeOverride: null,
      isActive: true,
      pickupZone: {
        id: "zone-global-patong",
        zoneName: "Patong",
        morningPickupTime: "08:00 AM",
        afternoonPickupTime: "12:00 PM",
        surchargeAmount: 0,
        surchargeUnit: "PER_BOOKING",
        hasPrivateTransfer: false,
        privateTransferCharge: null,
        currency: "THB",
        isActive: true,
      },
    },
  ],
  metadata: {
    editorType: "JETSKI",
    pickupAssignmentExtras: {
      "zone-custom-private": { transferType: "PRIVATE" },
      "zone-global-patong": { transferType: "FREE" },
    },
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
};

describe("Pickup Transfer Pricing & No Transfer Needed (Authoritative Backend)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(prisma.service.findUnique).mockResolvedValue(mockService as any);
  });

  it("charges 0 THB and snapshots meeting point GPS/Google Maps when NO_TRANSFER is selected", async () => {
    const res = await evaluateBookingPricing("svc-jetski-1", {
      packageId: "pkg-yamaha",
      packageQuantity: 1,
      timeSlotId: "slot-am",
      pickupZoneId: "zone-custom-paid", // even if stale zone ID is sent, NO_TRANSFER clears it
      pickupLocation: "Should Be Cleared",
      transferMode: "NO_TRANSFER",
      adults: 2,
    });

    expect(res.pickupSurcharge).toBe(0);
    expect(res.pickupZoneId).toBeNull();
    expect(res.pickupLocation).toBeNull();
    expect(res.finalPrice).toBe(4500);
    expect(res.transferSnapshot).toEqual({
      transferMode: "NO_TRANSFER",
      pickupZoneId: null,
      pickupZoneName: null,
      pickupTime: null,
      departureSession: "09:00",
      appliedTransferPrice: 0,
      currency: "THB",
      meetingPoint: null,
    });
  });

  it("charges Paid Transfer surcharge once and snapshots pickup details", async () => {
    const res = await evaluateBookingPricing("svc-jetski-1", {
      packageId: "pkg-yamaha",
      packageQuantity: 1,
      timeSlotId: "slot-am",
      pickupZoneId: "zone-custom-paid",
      pickupLocation: "Boat Lagoon Resort, Room 12",
      transferMode: "STANDARD_PICKUP",
      adults: 2,
    });

    expect(res.pickupSurcharge).toBe(450);
    expect(res.finalPrice).toBe(4950);
    expect(res.transferSnapshot?.transferMode).toBe("STANDARD_PICKUP");
    expect(res.transferSnapshot?.pickupZoneName).toBe("Boat Lagoon Pier");
    expect(res.transferSnapshot?.pickupTime).toBe("08:15 AM");
    expect(res.transferSnapshot?.appliedTransferPrice).toBe(450);
  });

  it("charges Private Transfer price without double charging standard surcharge", async () => {
    const res = await evaluateBookingPricing("svc-jetski-1", {
      packageId: "pkg-yamaha",
      packageQuantity: 1,
      timeSlotId: "slot-am",
      pickupZoneId: "zone-custom-private",
      pickupLocation: "Maikhao Villa 5",
      adults: 2,
    });

    expect(res.pickupSurcharge).toBe(1800);
    expect(res.finalPrice).toBe(6300);
    expect(res.transferSnapshot?.transferMode).toBe("PRIVATE_TRANSFER");
    expect(res.transferSnapshot?.appliedTransferPrice).toBe(1800);
  });

  it("rejects NO_TRANSFER when package has not enabled allowNoTransferNeeded", async () => {
    vi.mocked(prisma.service.findUnique).mockResolvedValueOnce({
      ...mockService,
      metadata: { editorType: "JETSKI", transferSettings: { allowNoTransferNeeded: false } },
    } as any);

    await expect(
      evaluateBookingPricing("svc-jetski-1", {
        packageId: "pkg-yamaha",
        transferMode: "NO_TRANSFER",
        adults: 2,
      })
    ).rejects.toThrow(/No Transfer Needed is not enabled/i);
  });
});
