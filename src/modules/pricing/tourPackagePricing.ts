import AppError from "../../shared/utils/AppError.js";

export interface TourPackagePricingConfig {
  adultPrice: number;
  childPrice: number;
  infantPrice?: number;
  freeInfant?: boolean;
  discountedPrice?: number | null;
  originalPrice?: number | null;
  childAgeRange?: string;
  infantAgeRange?: string;
  minGuests?: number | null;
  maxGuests?: number | null;
  languageGuidePrice?: number | null;
  currency?: string;
}

export interface TourPackagePickupLocation {
  id: string;
  location: string;
  pickupTime: string;
}

export interface TourPackagePickupConfig {
  locations: TourPackagePickupLocation[];
  freeTransferPiers: string[];
  privateTransferPrice: number;
  privateTransferMaxPassengers: number;
  currency?: string;
}

export interface TourPackagePricingInput {
  adults?: number;
  children?: number;
  infants?: number;
  includeLanguageGuide?: boolean;
  isPrivateTransfer?: boolean;
  pickupLocation?: string | null;
  pickupTime?: string | null;
  pickupConfig?: TourPackagePickupConfig | null;
  packageName?: string;
  taxRate?: number;
  currency?: string;
}

export interface TourPackagePricingSnapshot {
  packageName?: string;
  currency: string;
  adultQuantity: number;
  adultPrice: number;
  adultOriginalPrice?: number;
  adultSubtotal: number;
  discountPerAdult?: number;
  discountAmount?: number;
  childQuantity: number;
  childPrice: number;
  childSubtotal: number;
  infantQuantity: number;
  infantPrice: number;
  infantSubtotal: number;
  freeInfant?: boolean;
  childAgeRange?: string;
  infantAgeRange?: string;
  languageGuideSelected: boolean;
  languageGuidePrice: number;
  pickupLocation?: string | null;
  pickupTime?: string | null;
  isPrivateTransfer?: boolean;
  privateTransferPrice?: number;
  privateTransferMaxPassengers?: number;
  privateTransferVans?: number;
  taxRate?: number;
  taxAmount?: number;
  subtotal: number;
  finalTotal?: number;
}

const round2 = (n: number): number => Math.round(n * 100) / 100;

export function isTourPackagePricingConfig(value: unknown): value is TourPackagePricingConfig {
  if (!value || typeof value !== "object") return false;
  const v = value as Record<string, unknown>;
  return typeof v.adultPrice === "number" && Number.isFinite(v.adultPrice) && v.adultPrice > 0;
}

export function isTourPackagePickupConfig(value: unknown): value is TourPackagePickupConfig {
  if (!value || typeof value !== "object") return false;
  const v = value as Record<string, unknown>;
  return (
    Array.isArray(v.locations) ||
    Array.isArray(v.freeTransferPiers) ||
    (typeof v.privateTransferPrice === "number" && Number.isFinite(v.privateTransferPrice))
  );
}

export function calculateTourPackagePricing(
  config: TourPackagePricingConfig,
  input: TourPackagePricingInput
): TourPackagePricingSnapshot {
  const adultQuantity = Math.max(0, Math.floor(Number(input.adults ?? 0)));
  const childQuantity = Math.max(0, Math.floor(Number(input.children ?? 0)));
  const infantQuantity = Math.max(0, Math.floor(Number(input.infants ?? 0)));
  const totalGuests = adultQuantity + childQuantity + infantQuantity;

  if (totalGuests < 1) {
    throw new AppError("At least 1 guest is required", 400);
  }
  if (config.minGuests && totalGuests < config.minGuests) {
    throw new AppError(
      `This tour requires at least ${config.minGuests} guest(s) (${totalGuests} requested)`,
      400
    );
  }
  if (config.maxGuests && totalGuests > config.maxGuests) {
    throw new AppError(
      `This tour accommodates a maximum of ${config.maxGuests} guest(s) (${totalGuests} requested)`,
      400
    );
  }

  const baseAdultPrice = round2(Number(config.adultPrice ?? 0));
  const rawDiscounted =
    config.discountedPrice !== undefined && config.discountedPrice !== null
      ? Number(config.discountedPrice)
      : null;
  const hasAdultDiscount =
    rawDiscounted !== null &&
    Number.isFinite(rawDiscounted) &&
    rawDiscounted > 0 &&
    rawDiscounted < baseAdultPrice;
  const adultPrice = hasAdultDiscount ? round2(rawDiscounted!) : baseAdultPrice;
  const discountPerAdult = hasAdultDiscount ? round2(baseAdultPrice - adultPrice) : 0;
  const discountAmount = hasAdultDiscount ? round2(discountPerAdult * adultQuantity) : 0;

  const childPrice = round2(Math.max(0, Number(config.childPrice ?? 0)));
  const freeInfant = config.freeInfant !== false;
  const infantPrice = freeInfant ? 0 : round2(Math.max(0, Number(config.infantPrice ?? 0)));

  const adultSubtotal = round2(adultQuantity * adultPrice);
  const childSubtotal = round2(childQuantity * childPrice);
  const infantSubtotal = round2(infantQuantity * infantPrice);

  const languageGuideSelected = Boolean(
    input.includeLanguageGuide && config.languageGuidePrice && config.languageGuidePrice > 0
  );
  const languageGuidePrice = languageGuideSelected
    ? round2(Number(config.languageGuidePrice ?? 0))
    : 0;

  const isPrivateTransfer = Boolean(input.isPrivateTransfer);
  let privateTransferPrice = 0;
  let privateTransferVans = 0;
  let privateTransferMaxPassengers: number | undefined;

  if (isPrivateTransfer && input.pickupConfig) {
    const unitPrice = Number(input.pickupConfig.privateTransferPrice ?? 0);
    const maxPax = Math.max(1, Math.floor(Number(input.pickupConfig.privateTransferMaxPassengers ?? 8)));
    if (Number.isFinite(unitPrice) && unitPrice > 0) {
      privateTransferVans = Math.max(1, Math.ceil(totalGuests / maxPax));
      privateTransferPrice = round2(unitPrice * privateTransferVans);
      privateTransferMaxPassengers = maxPax;
    }
  }

  let resolvedPickupTime = input.pickupTime?.trim() || null;
  const resolvedPickupLocation = input.pickupLocation?.trim() || null;
  if (!resolvedPickupTime && resolvedPickupLocation && input.pickupConfig?.locations?.length) {
    const matched = input.pickupConfig.locations.find(
      (loc) => loc.location.trim().toLowerCase() === resolvedPickupLocation.toLowerCase()
    );
    if (matched?.pickupTime) {
      resolvedPickupTime = matched.pickupTime;
    }
  }

  const subtotal = round2(adultSubtotal + childSubtotal + infantSubtotal + languageGuidePrice);
  const taxRate =
    typeof input.taxRate === "number" && Number.isFinite(input.taxRate) && input.taxRate > 0
      ? round2(input.taxRate)
      : 0;
  const taxableSubtotal = round2(subtotal + privateTransferPrice);
  const taxAmount = taxRate > 0 ? round2((taxableSubtotal * taxRate) / 100) : 0;
  const finalTotal = round2(taxableSubtotal + taxAmount);

  return {
    ...(input.packageName ? { packageName: input.packageName } : {}),
    currency: config.currency || input.currency || "THB",
    adultQuantity,
    adultPrice,
    ...(hasAdultDiscount ? { adultOriginalPrice: baseAdultPrice, discountPerAdult, discountAmount } : {}),
    adultSubtotal,
    childQuantity,
    childPrice,
    childSubtotal,
    infantQuantity,
    infantPrice,
    infantSubtotal,
    freeInfant,
    ...(config.childAgeRange ? { childAgeRange: config.childAgeRange } : {}),
    ...(config.infantAgeRange ? { infantAgeRange: config.infantAgeRange } : {}),
    languageGuideSelected,
    languageGuidePrice,
    ...(resolvedPickupLocation ? { pickupLocation: resolvedPickupLocation } : {}),
    ...(resolvedPickupTime ? { pickupTime: resolvedPickupTime } : {}),
    isPrivateTransfer,
    privateTransferPrice,
    ...(privateTransferMaxPassengers !== undefined
      ? { privateTransferMaxPassengers, privateTransferVans }
      : {}),
    taxRate,
    taxAmount,
    subtotal,
    finalTotal,
  };
}
