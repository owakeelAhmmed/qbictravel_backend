import AppError from "../../shared/utils/AppError.js";

export interface SireyProgramConfig {
  id: string;
  name: string;
  duration: string;
  availability: string;
  activities: string[];
  adultSellingPrice: number;
  childSellingPrice: number;
  adultNetPrice?: number | null;
  childNetPrice?: number | null;
}

export interface SireyPhotographyConfig {
  enabled: boolean;
  startingPrice: number;
  price: number;
}

export interface SireyElephantsConfig {
  programs: SireyProgramConfig[];
  photography?: SireyPhotographyConfig;
  privateVanPriceRange?: string;
  privateVanPrice?: number | null;
  privateVanMaxCapacity?: number;
  currency?: string;
}

export interface SireyElephantsPricingInput {
  programId?: string | null;
  adults?: number;
  children?: number;
  infants?: number;
  includePhotography?: boolean;
  currency?: string;
}

export interface SireyElephantsPricingSnapshot {
  currency: string;
  programId: string;
  programName: string;
  programDuration: string;
  adultQuantity: number;
  adultPrice: number;
  adultSubtotal: number;
  childQuantity: number;
  childPrice: number;
  childSubtotal: number;
  infantQuantity: number;
  infantPrice: 0;
  infantSubtotal: 0;
  photographySelected: boolean;
  photographyPrice: number;
  subtotal: number;
}

const round2 = (n: number): number => Math.round(n * 100) / 100;

export function isSireyElephantsConfig(value: unknown): value is SireyElephantsConfig {
  if (!value || typeof value !== "object") return false;
  const v = value as Record<string, unknown>;
  return Array.isArray(v.programs) && v.programs.length > 0;
}

/**
 * Shared backend Sirey Elephants pricing engine.
 * Formula:
 *   Total = (Adult Quantity × Adult Selling Price)
 *         + (Child Quantity × Child Selling Price)
 *         + (Infant Quantity × 0)
 *         + (Photography Selected ? Photography Price : 0)
 *
 * Net prices are internal only and never used in customer-facing totals.
 */
export function calculateSireyElephantsPricing(
  config: SireyElephantsConfig,
  input: SireyElephantsPricingInput
): SireyElephantsPricingSnapshot {
  const program = input.programId
    ? config.programs.find((p) => p.id === input.programId)
    : config.programs[0];

  if (!program) {
    throw new AppError("Selected Sirey Elephants program does not exist on this package", 400);
  }

  const currency = config.currency || input.currency || "THB";
  const adultPrice = Number(program.adultSellingPrice ?? 0);
  const childPrice = Number(program.childSellingPrice ?? 0);

  if (!Number.isFinite(adultPrice) || adultPrice < 0) {
    throw new AppError("Adult Selling Price cannot be negative", 400);
  }
  if (!Number.isFinite(childPrice) || childPrice < 0) {
    throw new AppError("Child Selling Price cannot be negative", 400);
  }

  const adultQuantity = Math.max(0, Math.floor(Number(input.adults ?? 0)));
  const childQuantity = Math.max(0, Math.floor(Number(input.children ?? 0)));
  const infantQuantity = Math.max(0, Math.floor(Number(input.infants ?? 0)));

  if (adultQuantity + childQuantity + infantQuantity < 1) {
    throw new AppError("At least 1 guest is required", 400);
  }

  const adultSubtotal = round2(adultQuantity * adultPrice);
  const childSubtotal = round2(childQuantity * childPrice);
  const photographySelected = Boolean(
    input.includePhotography && config.photography?.enabled
  );
  const photographyPrice = photographySelected
    ? Math.max(0, Number(config.photography?.price ?? config.photography?.startingPrice ?? 0))
    : 0;

  const subtotal = round2(adultSubtotal + childSubtotal + photographyPrice);

  return {
    currency,
    programId: program.id,
    programName: program.name,
    programDuration: program.duration,
    adultQuantity,
    adultPrice,
    adultSubtotal,
    childQuantity,
    childPrice,
    childSubtotal,
    infantQuantity,
    infantPrice: 0,
    infantSubtotal: 0,
    photographySelected,
    photographyPrice,
    subtotal,
  };
}
