import AppError from "../../shared/utils/AppError.js";

export interface AtvDurationOption {
  id: string;
  durationValue: number;
  durationUnit: "MINUTES" | "HOURS";
  label?: string;
  driverPrice: number;
  passengerPrice: number;
  routeDescription?: string;
  isActive: boolean;
}

export interface AtvPricingConfig {
  atvCharterPrice: number;
  adultPrice: number;
  childPrice: number;
  currency?: string;
  durationOptions?: AtvDurationOption[];
}

export interface AtvPricingInput {
  atvQuantity?: number;
  riderQuantity?: number;
  passengerQuantity?: number;
  adults?: number;
  children?: number;
  infants?: number;
  durationOptionId?: string;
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
  riderQuantity?: number;
  riderUnitPrice?: number;
  riderSubtotal?: number;
  driverQuantity?: number;
  driverUnitPrice?: number;
  passengerQuantity?: number;
  passengerUnitPrice?: number;
  passengerSubtotal?: number;
  durationOptionId?: string;
  durationLabel?: string;
  routeDescription?: string;
  pickupArea?: string;
  pickupTime?: string;
}

export interface AtvPickupSessionSchedule {
  area?: string;
  firstPickup?: string;
  secondPickup?: string;
  thirdPickup?: string;
}

export interface AtvPickupSchedule {
  sessions?: AtvPickupSessionSchedule[];
}

export function validateAtvPickupSelection(
  schedule: unknown,
  pickupArea?: string | null,
  pickupTime?: string | null
): { pickupArea?: string; pickupTime?: string } {
  const sessions = Array.isArray((schedule as AtvPickupSchedule | null | undefined)?.sessions)
    ? ((schedule as AtvPickupSchedule).sessions || [])
    : [];
  const configured = sessions
    .map((s) => ({
      area: String(s?.area || "").trim(),
      times: [s?.firstPickup, s?.secondPickup, s?.thirdPickup]
        .map((t) => String(t || "").trim())
        .filter((t) => t.length > 0),
    }))
    .filter((s) => s.area.length > 0 && s.times.length > 0);

  const areaStr = String(pickupArea || "").trim();
  const timeStr = String(pickupTime || "").trim();

  if (configured.length === 0) {
    return {
      ...(areaStr ? { pickupArea: areaStr } : {}),
      ...(timeStr ? { pickupTime: timeStr } : {}),
    };
  }

  // Allow direct arrival / no-pickup when neither area nor time is selected
  if (!areaStr && !timeStr) {
    return {};
  }

  if (!areaStr || !timeStr) {
    throw new AppError(
      "Both ATV pickup area and pickup time must be selected from the configured schedule",
      400
    );
  }

  const matchedSession = configured.find(
    (s) => s.area.toLowerCase() === areaStr.toLowerCase()
  );
  if (!matchedSession) {
    throw new AppError(
      "Selected ATV pickup area is not in the configured pickup schedule",
      400
    );
  }

  const matchedTime = matchedSession.times.find(
    (t) => t.toLowerCase() === timeStr.toLowerCase()
  );
  if (!matchedTime) {
    throw new AppError(
      "Selected ATV pickup time is not valid for the selected pickup area",
      400
    );
  }

  return { pickupArea: matchedSession.area, pickupTime: matchedTime };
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

  let selectedOption: AtvDurationOption | undefined;
  const durationOptions = Array.isArray(config.durationOptions) ? config.durationOptions : [];
  if (durationOptions.length > 0) {
    const activeOptions = durationOptions.filter((o) => o.isActive);
    if (activeOptions.length === 0) {
      throw new AppError("No active ATV duration options are configured", 400);
    }
    if (!input.durationOptionId) {
      throw new AppError("Please select an ATV duration option", 400);
    }
    selectedOption = durationOptions.find((o) => o.id === input.durationOptionId);
    if (!selectedOption || !selectedOption.isActive) {
      throw new AppError("Selected ATV duration option is invalid or inactive", 400);
    }
  } else if (input.durationOptionId) {
    throw new AppError("Selected ATV duration option is invalid or inactive", 400);
  }

  if (selectedOption) {
    const rawChildren = Number(input.children ?? 0);
    if (Number.isFinite(rawChildren) && rawChildren > 0) {
      throw new AppError("Child pricing is not supported for duration-based ATV bookings; please use Rider and Passenger quantities", 400);
    }
    const rawRiders = input.riderQuantity !== undefined ? Number(input.riderQuantity) : Number(input.atvQuantity ?? 1);
    if (!Number.isFinite(rawRiders) || !Number.isInteger(rawRiders) || rawRiders < 1) {
      throw new AppError("Rider quantity must be at least 1", 400);
    }
    const rawPassengers = input.passengerQuantity !== undefined ? Number(input.passengerQuantity) : Number(input.adults ?? 0);
    if (!Number.isFinite(rawPassengers) || !Number.isInteger(rawPassengers) || rawPassengers < 0) {
      throw new AppError("Passenger quantity cannot be negative", 400);
    }
    const riderQuantity = rawRiders;
    const passengerQuantity = rawPassengers;
    const maxCapacityPerAtv = Math.max(1, Math.floor(Number(input.maxCapacityPerAtv ?? 2)));
    const maxAllowedPassengers = riderQuantity * maxCapacityPerAtv;
    if (passengerQuantity > maxAllowedPassengers) {
      throw new AppError(
        `Selected ${riderQuantity} Rider(s) accommodate a maximum of ${maxAllowedPassengers} passenger(s) (${passengerQuantity} requested)`,
        400
      );
    }
    const riderUnitPrice = Number(selectedOption.driverPrice ?? 0);
    const passengerUnitPrice = Number(selectedOption.passengerPrice ?? 0);
    if (!Number.isFinite(riderUnitPrice) || riderUnitPrice < 0) {
      throw new AppError("Rider Price cannot be negative", 400);
    }
    if (!Number.isFinite(passengerUnitPrice) || passengerUnitPrice < 0) {
      throw new AppError("Passenger Price cannot be negative", 400);
    }
    const riderSubtotal = round2(riderQuantity * riderUnitPrice);
    const passengerSubtotal = round2(passengerQuantity * passengerUnitPrice);
    const subtotal = round2(riderSubtotal + passengerSubtotal);
    const durationLabel =
      selectedOption.label ||
      `${selectedOption.durationValue} ${selectedOption.durationUnit === "HOURS" ? (selectedOption.durationValue === 1 ? "Hour" : "Hours") : "Minutes"}`;

    return {
      currency,
      atvQuantity: riderQuantity,
      atvCharterPrice: riderUnitPrice,
      adultQuantity: passengerQuantity,
      adultPrice: passengerUnitPrice,
      childQuantity: 0,
      childPrice: 0,
      atvSubtotal: riderSubtotal,
      adultSubtotal: passengerSubtotal,
      childSubtotal: 0,
      subtotal,
      riderQuantity,
      riderUnitPrice,
      riderSubtotal,
      driverQuantity: riderQuantity,
      driverUnitPrice: riderUnitPrice,
      passengerQuantity,
      passengerUnitPrice,
      passengerSubtotal,
      durationOptionId: selectedOption.id,
      durationLabel,
      routeDescription: selectedOption.routeDescription,
    };
  }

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
