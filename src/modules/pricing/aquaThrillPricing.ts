import AppError from "../../shared/utils/AppError.js";

export type AquaThrillTransferMode = "SELF_TRANSFER" | "HOTEL_TRANSFER";
export type AquaThrillTransferChargeType = "COMPLIMENTARY" | "PER_PERSON" | "PER_VEHICLE";

export interface AquaThrillDurationOption {
  id: string;
  label: string;
  durationMinutes: number;
  transferMode: AquaThrillTransferMode;
  isActive: boolean;
}

export interface AquaThrillBoatOption {
  id: string;
  durationId: string;
  boatModel: string;
  boatLengthFt: number;
  minPax: number;
  maxPassengers: number;
  maxWeightKg: number;
  sellingPrice: number;
  discountedPrice?: number | null;
  netPrice?: number | null;
  currency?: string;
  vatApplicable?: boolean;
  isActive: boolean;
}

export interface AquaThrillTransferRule {
  id: string;
  label: string;
  chargeType: AquaThrillTransferChargeType;
  amount: number;
  areas: string[];
  applicableDurationIds?: string[];
}

export interface AquaThrillPolicyConfig {
  reschedulingBefore5pm?: string;
  reschedulingAfter5pmFeePerBoat?: number;
  cancellationBefore5pm?: string;
  cancellationAfter5pmNetPercent?: number;
  noShowNetPercent?: number;
  illnessPolicy?: string;
  paymentPolicy?: string;
  weatherDisclaimer?: string;
}

export interface AquaThrillConfig {
  durations: AquaThrillDurationOption[];
  boats: AquaThrillBoatOption[];
  transferRules: AquaThrillTransferRule[];
  includedServices?: string[];
  policies?: AquaThrillPolicyConfig;
  currency?: string;
}

export interface AquaThrillPricingInput {
  boatOptionId?: string | null;
  durationId?: string | null;
  passengers?: number;
  totalWeightKg?: number | null;
  transferType?: "SELF_TRANSFER" | "HOTEL_TRANSFER" | null;
  pickupArea?: string | null;
  currency?: string;
}

export interface AquaThrillPricingSnapshot {
  currency: string;
  durationId: string;
  durationLabel: string;
  durationMinutes: number;
  boatOptionId: string;
  boatModel: string;
  boatLengthFt: number;
  passengers: number;
  maxPassengers: number;
  maxWeightKg: number;
  sellingPrice: number;
  discountedPrice: number | null;
  discountAmount: number;
  effectiveBoatPrice: number;
  transferType: AquaThrillTransferMode;
  transferRuleLabel: string | null;
  pickupArea: string | null;
  transferSurcharge: number;
  vatApplicable: boolean;
  subtotal: number;
}

const round2 = (n: number): number => Math.round(n * 100) / 100;

export function isAquaThrillConfig(value: unknown): value is AquaThrillConfig {
  if (!value || typeof value !== "object") return false;
  const v = value as Record<string, unknown>;
  return (
    Array.isArray(v.durations) &&
    v.durations.length > 0 &&
    Array.isArray(v.boats) &&
    v.boats.length > 0
  );
}

/**
 * Shared backend AquaThrill pricing & validation engine.
 * - Validates duration & boat compatibility and active status.
 * - Validates passenger count against boat maxPassengers (and minPax).
 * - Validates total weight against maxWeightKg if weight data is provided.
 * - Uses Selling Price (or valid Discounted Price); NEVER exposes or uses Net Price for customer totals.
 * - Computes transfer surcharge from AquaThrill transfer rules:
 *   - Self-transfer durations (e.g. 1h, 2h) => 0 surcharge, SELF_TRANSFER.
 *   - Complimentary area => 0 surcharge.
 *   - PER_PERSON area => amount * passengers.
 *   - PER_VEHICLE area => amount (per vehicle, not per passenger).
 */
export function calculateAquaThrillPricing(
  config: AquaThrillConfig,
  input: AquaThrillPricingInput
): { snapshot: AquaThrillPricingSnapshot; internalNetPrice: number | null } {
  const boat = input.boatOptionId
    ? config.boats.find((b) => b.id === input.boatOptionId)
    : config.boats.find((b) => b.isActive) ?? config.boats[0];

  if (!boat) {
    throw new AppError("Selected AquaThrill boat option does not exist on this package", 400);
  }
  if (!boat.isActive) {
    throw new AppError(`Selected boat option (${boat.boatModel}) is currently inactive`, 400);
  }

  const duration = config.durations.find((d) => d.id === boat.durationId);
  if (!duration) {
    throw new AppError("Selected AquaThrill boat option is not linked to a valid duration", 400);
  }
  if (!duration.isActive) {
    throw new AppError(`Selected duration (${duration.label}) is currently inactive`, 400);
  }
  if (input.durationId && input.durationId !== boat.durationId) {
    throw new AppError(
      `Boat ${boat.boatModel} is not compatible with the selected duration`,
      400
    );
  }

  const passengers = Math.floor(Number(input.passengers ?? 1));
  const minPax = Math.max(1, Math.floor(Number(boat.minPax ?? 1)));
  const maxPassengers = Math.max(minPax, Math.floor(Number(boat.maxPassengers ?? 2)));

  if (!Number.isFinite(passengers) || passengers < minPax) {
    throw new AppError(
      `${boat.boatModel} requires at least ${minPax} passenger(s) (${passengers} requested)`,
      400
    );
  }
  if (passengers > maxPassengers) {
    throw new AppError(
      `${boat.boatModel} accommodates a maximum of ${maxPassengers} passenger(s) (${passengers} requested)`,
      400
    );
  }

  const maxWeightKg = Math.max(0, Number(boat.maxWeightKg ?? 0));
  if (
    input.totalWeightKg !== undefined &&
    input.totalWeightKg !== null &&
    maxWeightKg > 0
  ) {
    const weight = Number(input.totalWeightKg);
    if (!Number.isFinite(weight) || weight < 0) {
      throw new AppError("Total passenger weight must be a valid positive number", 400);
    }
    if (weight > maxWeightKg) {
      throw new AppError(
        `${boat.boatModel} has a maximum weight capacity of ${maxWeightKg} KG (${weight} KG requested)`,
        400
      );
    }
  }

  const sellingPrice = Number(boat.sellingPrice ?? 0);
  if (!Number.isFinite(sellingPrice) || sellingPrice < 0) {
    throw new AppError("Boat selling price cannot be negative", 400);
  }

  const rawDiscounted =
    boat.discountedPrice !== undefined && boat.discountedPrice !== null
      ? Number(boat.discountedPrice)
      : null;
  const hasValidDiscount =
    rawDiscounted !== null &&
    Number.isFinite(rawDiscounted) &&
    rawDiscounted >= 0 &&
    rawDiscounted < sellingPrice;

  const effectiveBoatPrice = round2(hasValidDiscount ? rawDiscounted! : sellingPrice);
  const discountAmount = round2(hasValidDiscount ? sellingPrice - rawDiscounted! : 0);

  // Transfer calculation
  let resolvedTransferType: AquaThrillTransferMode = duration.transferMode;
  let resolvedPickupArea: string | null = input.pickupArea?.trim() || null;
  let transferRuleLabel: string | null = null;
  let transferSurcharge = 0;

  if (duration.transferMode === "SELF_TRANSFER" || input.transferType === "SELF_TRANSFER") {
    resolvedTransferType = "SELF_TRANSFER";
    resolvedPickupArea = null;
    transferRuleLabel = "Self-transfer to the pier";
    transferSurcharge = 0;
  } else if (resolvedPickupArea) {
    resolvedTransferType = "HOTEL_TRANSFER";
    const normalizedArea = resolvedPickupArea.toLowerCase();
    const matchedRule = (config.transferRules || []).find((rule) => {
      if (
        Array.isArray(rule.applicableDurationIds) &&
        rule.applicableDurationIds.length > 0 &&
        !rule.applicableDurationIds.includes(duration.id)
      ) {
        return false;
      }
      return rule.areas.some((a) => a.trim().toLowerCase() === normalizedArea);
    });

    if (matchedRule) {
      transferRuleLabel = matchedRule.label;
      if (matchedRule.chargeType === "COMPLIMENTARY") {
        transferSurcharge = 0;
      } else if (matchedRule.chargeType === "PER_PERSON") {
        transferSurcharge = round2(Math.max(0, Number(matchedRule.amount ?? 0)) * passengers);
      } else if (matchedRule.chargeType === "PER_VEHICLE") {
        transferSurcharge = round2(Math.max(0, Number(matchedRule.amount ?? 0)));
      }
    }
  } else {
    // Hotel transfer supported, but no area selected yet -> self-transfer / 0 surcharge
    resolvedTransferType = input.transferType === "HOTEL_TRANSFER" ? "HOTEL_TRANSFER" : "SELF_TRANSFER";
    transferRuleLabel =
      resolvedTransferType === "SELF_TRANSFER" ? "Self-transfer to the pier" : null;
    transferSurcharge = 0;
  }

  const currency = boat.currency || config.currency || input.currency || "THB";
  const vatApplicable = boat.vatApplicable !== false;
  const subtotal = round2(effectiveBoatPrice + transferSurcharge);
  const internalNetPrice =
    boat.netPrice !== undefined && boat.netPrice !== null && Number.isFinite(Number(boat.netPrice))
      ? round2(Number(boat.netPrice))
      : null;

  return {
    snapshot: {
      currency,
      durationId: duration.id,
      durationLabel: duration.label,
      durationMinutes: duration.durationMinutes,
      boatOptionId: boat.id,
      boatModel: boat.boatModel,
      boatLengthFt: boat.boatLengthFt,
      passengers,
      maxPassengers,
      maxWeightKg,
      sellingPrice: round2(sellingPrice),
      discountedPrice: hasValidDiscount ? round2(rawDiscounted!) : null,
      discountAmount,
      effectiveBoatPrice,
      transferType: resolvedTransferType,
      transferRuleLabel,
      pickupArea: resolvedPickupArea,
      transferSurcharge,
      vatApplicable,
      subtotal,
    },
    internalNetPrice,
  };
}
