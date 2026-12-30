export const howOften = (every: number, unit: "week" | "month" | "year") => (every === 1 ? `Every ${unit}` : `Every ${every} ${unit}s`);
