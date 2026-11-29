import AppError from "../../shared/utils/AppError.js";

export interface AtvPricingConfig {
  atvCharterPrice: number;
  adultPrice: number;
  childPrice: number;
  currency?: string;
}

export interface AtvPricingInput {
  atvQuantity?: number;
  adults?: number;
  children?: number;
  infants?: number;
  fallbackAtvCharterPrice?: number;
  maxCapacityPerAtv?: number;
  currency?: string;
}

export interface AtvPricingSnapshot {
  currency: string;
  atvQuantity: number;
  atvCharterPrice: number;
  adultQuantity: number;
  adultPrice: number;
  childQuantity: number;
  childPrice: number;
  atvSubtotal: number;
  adultSubtotal: number;
  childSubtotal: number;
  subtotal: number;
}

const round2 = (n: number): number => Math.round(n * 100) / 100;

export function isAtvPricingConfig(value: unknown): value is AtvPricingConfig {
  if (!value || typeof value !== "object") return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.atvCharterPrice === "number" ||
    typeof v.adultPrice === "number" ||
    typeof v.childPrice === "number"
  );
}

/**
 * Shared backend ATV pricing calculation engine.
 * Fixed formula:
 *   Total = (ATV Quantity × ATV Charter Price)
 *         + (Adult Quantity × Adult Price)
 *         + (Child Quantity × Child Price)
 */
export function calculateAtvPricing(
  config: AtvPricingConfig,
  input: AtvPricingInput
): AtvPricingSnapshot {
  const currency = config.currency || input.currency || "THB";
  const atvCharterPrice = Number(
    config.atvCharterPrice !== undefined && config.atvCharterPrice !== null
      ? config.atvCharterPrice
      : (input.fallbackAtvCharterPrice ?? 0)
  );
  const adultPrice = Number(config.adultPrice ?? 0);
  const childPrice = Number(config.childPrice ?? 0);

  if (!Number.isFinite(atvCharterPrice) || atvCharterPrice < 0) {
    throw new AppError("ATV Charter Price cannot be negative", 400);
  }
  if (!Number.isFinite(adultPrice) || adultPrice < 0) {
    throw new AppError("Adult Price cannot be negative", 400);
  }
  if (!Number.isFinite(childPrice) || childPrice < 0) {
    throw new AppError("Child Price cannot be negative", 400);
  }

  const rawAtvQty = Math.floor(Number(input.atvQuantity ?? 1));
  if (!Number.isFinite(rawAtvQty) || rawAtvQty < 1) {
    throw new AppError("ATV quantity must be at least 1", 400);
  }
  const atvQuantity = rawAtvQty;
  const adultQuantity = Math.max(0, Math.floor(Number(input.adults ?? 0)));
  const childQuantity = Math.max(0, Math.floor(Number(input.children ?? 0)));
  const maxCapacityPerAtv = Math.max(1, Math.floor(Number(input.maxCapacityPerAtv ?? 2)));
  const maxAllowedGuests = atvQuantity * maxCapacityPerAtv;
  const totalPassengers = adultQuantity + childQuantity;

  if (totalPassengers > maxAllowedGuests) {
    throw new AppError(
      `Selected ${atvQuantity} ATV unit(s) accommodate a maximum of ${maxAllowedGuests} passengers (${totalPassengers} requested)`,
      400
    );
  }

  const atvSubtotal = round2(atvQuantity * atvCharterPrice);
  const adultSubtotal = round2(adultQuantity * adultPrice);
  const childSubtotal = round2(childQuantity * childPrice);
  const subtotal = round2(atvSubtotal + adultSubtotal + childSubtotal);

  return {
    currency,
    atvQuantity,
    atvCharterPrice,
    adultQuantity,
    adultPrice,
    childQuantity,
    childPrice,
    atvSubtotal,
    adultSubtotal,
    childSubtotal,
    subtotal,
  };
}
