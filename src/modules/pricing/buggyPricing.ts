import AppError from "../../shared/utils/AppError.js";

export interface BuggyPricingConfig {
  riderPrice: number;
  adultPassengerPrice: number;
  childPassengerPrice: number;
  currency?: string;
}

export interface BuggyPricingInput {
  buggyQuantity?: number;
  riders?: number;
  adultPassengers?: number;
  childPassengers?: number;
  maxCapacityPerBuggy?: number;
  currency?: string;
}

export interface BuggyPricingSnapshot {
  currency: string;
  buggyQuantity: number;
  maxCapacityPerBuggy: number;
  riderQuantity: number;
  riderPrice: number;
  adultPassengerQuantity: number;
  adultPassengerPrice: number;
  childPassengerQuantity: number;
  childPassengerPrice: number;
  riderSubtotal: number;
  adultPassengerSubtotal: number;
  childPassengerSubtotal: number;
  totalOccupants: number;
  subtotal: number;
}

const round2 = (n: number): number => Math.round(n * 100) / 100;

export function isBuggyPricingConfig(value: unknown): value is BuggyPricingConfig {
  if (!value || typeof value !== "object") return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.riderPrice === "number" ||
    typeof v.adultPassengerPrice === "number" ||
    typeof v.childPassengerPrice === "number"
  );
}

/**
 * Shared backend Buggy pricing & occupancy calculation engine.
 * Formula:
 *   Total = (Rider Quantity × Rider Price)
 *         + (Adult Passenger Quantity × Adult Passenger Price)
 *         + (Child Passenger Quantity × Child Passenger Price)
 *
 * Occupancy rules:
 * - Rider quantity can be 0 (not mandatory).
 * - Passenger quantities can be 0.
 * - At least 1 occupant is required.
 * - Total occupants must not exceed buggyQuantity × maxCapacityPerBuggy.
 */
export function calculateBuggyPricing(
  config: BuggyPricingConfig,
  input: BuggyPricingInput
): BuggyPricingSnapshot {
  const currency = config.currency || input.currency || "THB";
  const riderPrice = Number(config.riderPrice ?? 0);
  const adultPassengerPrice = Number(config.adultPassengerPrice ?? 0);
  const childPassengerPrice = Number(config.childPassengerPrice ?? 0);

  if (!Number.isFinite(riderPrice) || riderPrice < 0) {
    throw new AppError("Rider Price cannot be negative", 400);
  }
  if (!Number.isFinite(adultPassengerPrice) || adultPassengerPrice < 0) {
    throw new AppError("Adult Passenger Price cannot be negative", 400);
  }
  if (!Number.isFinite(childPassengerPrice) || childPassengerPrice < 0) {
    throw new AppError("Child Passenger Price cannot be negative", 400);
  }

  const buggyQuantity = Math.max(1, Math.floor(Number(input.buggyQuantity ?? 1)));
  const maxCapacityPerBuggy = Math.max(1, Math.floor(Number(input.maxCapacityPerBuggy ?? 2)));
  const riderQuantity = Math.max(0, Math.floor(Number(input.riders ?? 0)));
  const adultPassengerQuantity = Math.max(0, Math.floor(Number(input.adultPassengers ?? 0)));
  const childPassengerQuantity = Math.max(0, Math.floor(Number(input.childPassengers ?? 0)));

  const totalOccupants = riderQuantity + adultPassengerQuantity + childPassengerQuantity;
  if (totalOccupants < 1) {
    throw new AppError("At least 1 occupant (rider or passenger) is required", 400);
  }

  const maxAllowedOccupants = buggyQuantity * maxCapacityPerBuggy;
  if (totalOccupants > maxAllowedOccupants) {
    throw new AppError(
      `Selected ${buggyQuantity} buggy unit(s) accommodate a maximum of ${maxAllowedOccupants} occupants (${totalOccupants} requested)`,
      400
    );
  }

  const riderSubtotal = round2(riderQuantity * riderPrice);
  const adultPassengerSubtotal = round2(adultPassengerQuantity * adultPassengerPrice);
  const childPassengerSubtotal = round2(childPassengerQuantity * childPassengerPrice);
  const subtotal = round2(riderSubtotal + adultPassengerSubtotal + childPassengerSubtotal);

  return {
    currency,
    buggyQuantity,
    maxCapacityPerBuggy,
    riderQuantity,
    riderPrice,
    adultPassengerQuantity,
    adultPassengerPrice,
    childPassengerQuantity,
    childPassengerPrice,
    riderSubtotal,
    adultPassengerSubtotal,
    childPassengerSubtotal,
    totalOccupants,
    subtotal,
  };
}
