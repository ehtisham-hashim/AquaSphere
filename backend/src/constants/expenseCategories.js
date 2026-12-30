/** Expense categories that belong to vehicles; Transport may only log these */
export const VEHICLE_COST_CATEGORIES = ['Fuel / Transport', 'Fuel', 'Vehicle Repairs', 'Vehicle Repair', 'Maintenance'];

/** Vehicle costs: anything logged against a vehicle, or in a vehicle category */
export const VEHICLE_COST_FILTER = { OR: [{ vehicleId: { not: null } }, { category: { in: VEHICLE_COST_CATEGORIES } }] };
