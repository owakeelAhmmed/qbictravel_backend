import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("../../../../lib/prisma.js", () => ({
  prisma: {
    service: { findUnique: vi.fn() },
    booking: { findUnique: vi.fn() },
  },
}));

vi.mock("../../bookingRepository.js", () => ({
  findBookingForAmendment: vi.fn(),
  amendBookingRecord: vi.fn(),
  findAvailabilityByServiceAndDate: vi.fn(),
}));

vi.mock("../../../notification/notificationService.js", () => ({
  notifyBookingAmended: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("../../../event/eventEmitter.js", () => ({
  emitBookingEvent: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("../../../payment/paymentRepository.js", () => ({
  findBookingForPayment: vi.fn(),
  createOrUpdatePaymentLink: vi.fn(),
}));

vi.mock("../../../../shared/utils/mailer.js", () => ({
  sendEmail: vi.fn().mockResolvedValue({ messageId: "msg-1" }),
}));

import { prisma } from "../../../../lib/prisma.js";
import * as bookingRepository from "../../bookingRepository.js";
import * as paymentRepository from "../../../payment/paymentRepository.js";
import * as mailer from "../../../../shared/utils/mailer.js";
import { amendStaffBooking, evaluateBookingPricing } from "../../bookingService.js";
import { generateStaffPaymentLink } from "../../../payment/paymentService.js";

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
    { id: "slot-pm", name: "Afternoon", departureTime: "13:30", isActive: true },
  ],
  pickupZones: [
    {
      id: "zone-paid-boat-lagoon",
      zoneName: "Boat Lagoon Pier",
      morningPickupTime: "08:15 AM",
      afternoonPickupTime: "12:15 PM",
      surchargeAmount: 450,
      surchargeUnit: "PER_BOOKING",
      hasPrivateTransfer: true,
      privateTransferCharge: 1800,
      currency: "THB",
      isActive: true,
    },
    {
      id: "zone-free-patong",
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
  ],
  pickupAssignments: [],
  metadata: {
    editorType: "JETSKI",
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

function makeExistingNoTransferBooking() {
  return {
    id: "booking-nt-1",
    serviceId: "svc-jetski-1",
    customerId: "cust-1",
    availabilityId: "avail-1",
    packageId: "pkg-yamaha",
    packageQuantity: 1,
    timeSlotId: "slot-am",
    pickupZoneId: null,
    pickupLocation: null,
    departureTime: "09:00",
    basePrice: 4500,
    finalPrice: 4500,
    pickupSurcharge: 0,
    currency: "THB",
    status: "CONFIRMED",
    paymentStatus: "PAID",
    notes: "Travel Date: 2026-12-20 | Guests: 2 Adults",
    customer: { id: "cust-1", name: "Alice Guest", email: "alice@example.com", phone: "+66811111111" },
    availability: { id: "avail-1", date: new Date("2026-12-20T00:00:00.000Z") },
    payments: [{ id: "pay-1", amount: 4500, currency: "THB", status: "VERIFIED", method: "STRIPE" }],
    service: mockService,
    metadata: {
      transferSnapshot: {
        transferMode: "NO_TRANSFER",
        pickupZoneId: null,
        pickupZoneName: null,
        pickupTime: null,
        departureSession: "09:00",
        appliedTransferPrice: 0,
        currency: "THB",
        meetingPoint: mockService.metadata.transferSettings.meetingPoint,
      },
    },
  };
}

describe("Post-Booking Transfer Management (All 12 Scenarios)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(prisma.service.findUnique).mockResolvedValue(mockService as any);
    vi.mocked(bookingRepository.amendBookingRecord).mockImplementation(async (params: any) => ({
      ...params.previousBooking,
      basePrice: params.newBasePrice,
      finalPrice: params.newFinalPrice,
      pickupZoneId: params.pickupZoneId,
      pickupLocation: params.pickupLocation,
      pickupSurcharge: params.pickupSurcharge,
      paymentStatus: params.newFinalPrice > 4500 ? "PARTIALLY_PAID" : "PAID",
      metadata: params.metadata,
    }) as any);
  });

  it("Scenarios 1, 2, 4, 9, 12: Customer books No Transfer Needed; Admin adds Paid Transfer, preserving original snapshot & payment history", async () => {
    // 1. Initial booking evaluation with NO_TRANSFER
    const initialEval = await evaluateBookingPricing("svc-jetski-1", {
      packageId: "pkg-yamaha",
      packageQuantity: 1,
      timeSlotId: "slot-am",
      transferMode: "NO_TRANSFER",
      adults: 2,
    });
    expect(initialEval.finalPrice).toBe(4500);
    expect(initialEval.pickupSurcharge).toBe(0);
    expect(initialEval.transferSnapshot?.transferMode).toBe("NO_TRANSFER");

    // 2. Admin adds Paid Transfer afterward
    vi.mocked(prisma.booking.findUnique).mockResolvedValueOnce(
      makeExistingNoTransferBooking() as any
    );

    const amended = await amendStaffBooking(
      "booking-nt-1",
      {
        transferMode: "STANDARD_PICKUP",
        pickupZoneId: "zone-paid-boat-lagoon",
        pickupLocation: "Boat Lagoon Resort (Room 204)",
      } as any,
      "admin-1",
      "admin"
    );

    expect(amended.finalPrice).toBe(4950);
    expect((amended as any).paymentStatus).toBe("PARTIALLY_PAID");
    const callArg = vi.mocked(bookingRepository.amendBookingRecord).mock.calls[0]![0] as any;
    expect(callArg.pickupSurcharge).toBe(450);
    expect(callArg.metadata.originalFinalPrice).toBe(4500);
    expect(callArg.metadata.originalTransferSnapshot.transferMode).toBe("NO_TRANSFER");
    expect(callArg.metadata.transferSnapshot.transferMode).toBe("STANDARD_PICKUP");
    expect(callArg.metadata.transferSnapshot.pickupZoneName).toBe("Boat Lagoon Pier");
    expect(callArg.metadata.transferSnapshot.appliedTransferPrice).toBe(450);
    expect(callArg.metadata.lastTransferAmendment.previous.transferMode).toBe("NO_TRANSFER");
    expect(callArg.metadata.lastTransferAmendment.updated.transferMode).toBe("STANDARD_PICKUP");
  });

  it("Scenario 3: Staff adds Paid Transfer afterward with full authorization", async () => {
    vi.mocked(prisma.booking.findUnique).mockResolvedValueOnce(
      makeExistingNoTransferBooking() as any
    );

    const amended = await amendStaffBooking(
      "booking-nt-1",
      {
        transferMode: "PRIVATE_TRANSFER",
        pickupZoneId: "zone-paid-boat-lagoon",
        isPrivateTransfer: true,
        pickupLocation: "Boat Lagoon Villa 8",
      } as any,
      "staff-1",
      "staff"
    );

    expect(amended.finalPrice).toBe(6300); // 4500 + 1800 private transfer
    const callArg = vi.mocked(bookingRepository.amendBookingRecord).mock.calls[0]![0] as any;
    expect(callArg.metadata.lastTransferAmendment.amendedByRole).toBe("staff");
    expect(callArg.metadata.transferSnapshot.transferMode).toBe("PRIVATE_TRANSFER");
  });

  it("Scenarios 5, 6, 7, 8: Admin & Staff send payment link for 450 THB balance, email delivered, and paid booking blocks duplicate links", async () => {
    const partiallyPaidBooking = {
      ...makeExistingNoTransferBooking(),
      finalPrice: 4950,
      paymentStatus: "PARTIALLY_PAID",
      metadata: {
        transferSnapshot: {
          transferMode: "STANDARD_PICKUP",
          pickupZoneName: "Boat Lagoon Pier",
          pickupTime: "08:15 AM",
          appliedTransferPrice: 450,
          currency: "THB",
          meetingPoint: null,
        },
      },
    };
    vi.mocked(paymentRepository.findBookingForPayment).mockResolvedValue(partiallyPaidBooking as any);
    vi.mocked(paymentRepository.createOrUpdatePaymentLink).mockResolvedValue({
      id: "plink-1",
      bookingId: "booking-nt-1",
      status: "ACTIVE",
      expiresAt: new Date("2026-12-27T00:00:00.000Z"),
    } as any);

    // 4b. When sendEmail is false, no email is sent
    const silentLink = await generateStaffPaymentLink({ id: "admin-1", role: "admin" }, "booking-nt-1", 7, false);
    expect(silentLink.remainingBalance).toBe(450);
    expect(silentLink.emailSent).toBe(false);
    expect(mailer.sendEmail).not.toHaveBeenCalled();

    // 5. Admin sends payment link
    const adminLink = await generateStaffPaymentLink({ id: "admin-1", role: "admin" }, "booking-nt-1", 7, true);
    expect(adminLink.remainingBalance).toBe(450);
    expect(adminLink.previouslyPaid).toBe(4500);
    expect(adminLink.totalAmount).toBe(4950);
    expect(adminLink.emailSent).toBe(true);
    expect(adminLink.sentToEmail).toBe("alice@example.com");
    expect(mailer.sendEmail).toHaveBeenCalledTimes(1);
    expect(vi.mocked(mailer.sendEmail).mock.calls[0]![0].text).toContain("Additional Amount Due: THB 450");

    // 6. Staff sends payment link
    const staffLink = await generateStaffPaymentLink({ id: "staff-1", role: "staff" }, "booking-nt-1", 7, true);
    expect(staffLink.remainingBalance).toBe(450);
    expect(staffLink.emailSent).toBe(true);

    // Unauthorized role rejected
    await expect(
      generateStaffPaymentLink({ id: "cust-1", role: "customer" }, "booking-nt-1", 7, true)
    ).rejects.toThrow(/not authorized/i);

    // 7 & 8. After customer completes 450 THB payment, balance is 0 and duplicate link is blocked
    vi.mocked(paymentRepository.findBookingForPayment).mockResolvedValueOnce({
      ...partiallyPaidBooking,
      paymentStatus: "PAID",
      payments: [
        { id: "pay-1", amount: 4500, currency: "THB", status: "VERIFIED" },
        { id: "pay-2", amount: 450, currency: "THB", status: "VERIFIED" },
      ],
    } as any);
    await expect(
      generateStaffPaymentLink({ id: "admin-1", role: "admin" }, "booking-nt-1", 7, true)
    ).rejects.toThrow(/already paid in full/i);
  });

  it("Scenarios 10 & 11: Admin removes transfer (switches back to No Transfer Needed) and changes pickup location/time", async () => {
    const withPaidPickup = {
      ...makeExistingNoTransferBooking(),
      pickupZoneId: "zone-paid-boat-lagoon",
      pickupLocation: "Boat Lagoon Resort",
      pickupSurcharge: 450,
      basePrice: 4950,
      finalPrice: 4950,
      metadata: {
        transferSnapshot: {
          transferMode: "STANDARD_PICKUP",
          pickupZoneId: "zone-paid-boat-lagoon",
          pickupZoneName: "Boat Lagoon Pier",
          pickupTime: "08:15 AM",
          appliedTransferPrice: 450,
          currency: "THB",
          meetingPoint: null,
        },
      },
    };

    // 10. Remove transfer -> NO_TRANSFER
    vi.mocked(prisma.booking.findUnique).mockResolvedValueOnce(withPaidPickup as any);
    const removed = await amendStaffBooking(
      "booking-nt-1",
      { transferMode: "NO_TRANSFER", pickupZoneId: null } as any,
      "admin-1",
      "admin"
    );
    expect(removed.finalPrice).toBe(4500);
    const removeArg = vi.mocked(bookingRepository.amendBookingRecord).mock.calls[0]![0] as any;
    expect(removeArg.pickupZoneId).toBeNull();
    expect(removeArg.pickupLocation).toBeNull();
    expect(removeArg.pickupSurcharge).toBe(0);
    expect(removeArg.metadata.transferSnapshot.transferMode).toBe("NO_TRANSFER");

    // 11. Change pickup location & afternoon time
    vi.mocked(prisma.booking.findUnique).mockResolvedValueOnce(withPaidPickup as any);
    const changed = await amendStaffBooking(
      "booking-nt-1",
      {
        transferMode: "STANDARD_PICKUP",
        pickupZoneId: "zone-free-patong",
        timeSlotId: "slot-pm",
        departureTime: "13:30",
        pickupLocation: "Patong Beach Hotel (Room 101)",
      } as any,
      "admin-1",
      "admin"
    );
    expect(changed.finalPrice).toBe(4500);
    const changeArg = vi.mocked(bookingRepository.amendBookingRecord).mock.calls[1]![0] as any;
    expect(changeArg.pickupZoneId).toBe("zone-free-patong");
    expect(changeArg.pickupSurcharge).toBe(0);
    expect(changeArg.metadata.transferSnapshot.pickupZoneName).toBe("Patong");
    expect(changeArg.metadata.transferSnapshot.pickupTime).toBe("12:00 PM");
  });
});
