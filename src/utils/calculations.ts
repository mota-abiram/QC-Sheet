import { Client, CalculatedMetrics, DailyPerformance } from "@/types/dashboard";

export const calculateMetrics = (
  client: Client,
  daysInMonth: number = 31
): CalculatedMetrics => {
  const { scope, dailyPerformance } = client;
  
  // Only consider days with actual data (any spend or leads > 0)
  const daysWithData = dailyPerformance.filter(
    day => day.googleSpend > 0 || day.metaSpend > 0 || day.googleLeads > 0 || day.metaLeads > 0
  );
  
  // Calculate totals from days with actual data only
  const amountSpent = daysWithData.reduce(
    (sum, day) => sum + day.googleSpend + day.metaSpend,
    0
  );
  
  const totalLeads = daysWithData.reduce(
    (sum, day) => sum + day.googleLeads + day.metaLeads,
    0
  );
  
  const amountLeft = scope.totalScope - amountSpent;
  const percentSpent = scope.totalScope > 0 ? (amountSpent / scope.totalScope) * 100 : 0;
  const percentLeft = 100 - percentSpent;
  
  // Days elapsed = number of days with actual data (not zero entries)
  const daysElapsed = daysWithData.length;
  
  // Average daily spend based on actual data
  const avgDailySpend = daysElapsed > 0 ? amountSpent / daysElapsed : 0;
  
  // Over/Under Spent = Amount Spent - (Daily Budget × Days Elapsed)
  // Positive = OVER budget (spent more than should have)
  // Negative = UNDER budget (spent less than should have)
  // Example: 439066 - (20968 × 14) = 439066 - 293552 = 145514 (OVERSPENT)
  const expectedSpendTillDate = scope.dailyBudget * daysElapsed;
  const overUnderSpent = amountSpent - expectedSpendTillDate;
  
  // Projected Spend = (Amount Spent / Days Elapsed) × Days in Month
  // Example: (439066 / 14) × 31 = 31362 × 31 = 972,222
  const projectedSpend = daysElapsed > 0 ? (amountSpent / daysElapsed) * daysInMonth : 0;
  
  console.log('METRICS DEBUG:', {
    amountSpent,
    dailyBudget: scope.dailyBudget,
    daysElapsed,
    daysInMonth,
    expectedSpendTillDate,
    overUnderSpent,
    projectedSpend,
    formula: `${amountSpent} - (${scope.dailyBudget} × ${daysElapsed}) = ${overUnderSpent}`,
    projectedFormula: `(${amountSpent} / ${daysElapsed}) × ${daysInMonth} = ${projectedSpend}`
  });
  
  // Average daily leads and projected leads
  const avgDailyLeads = daysElapsed > 0 ? totalLeads / daysElapsed : 0;
  const projectedLeads = Math.round(avgDailyLeads * daysInMonth);

  // Projected percentage of budget at month end
  const projectedPercentMonthEnd = scope.totalScope > 0 ? (projectedSpend / scope.totalScope) * 100 : 0;

  // Target leads = the scope's Google + Meta lead targets for the month
  const targetLeads = scope.googleLeads + scope.metaLeads;
  const percentLeadsAchieved = targetLeads > 0 ? (totalLeads / targetLeads) * 100 : 0;

  // Total CPL = blended cost per lead across the whole month (spend ÷ leads)
  const totalCPL = totalLeads > 0 ? amountSpent / totalLeads : 0;

  // Avg CPL = mean of each day's own CPL (shows day-to-day CPL volatility,
  // as opposed to totalCPL which is a single blended figure)
  const avgCPL = daysElapsed > 0
    ? daysWithData.reduce((sum, day) => sum + day.averageCPL, 0) / daysElapsed
    : 0;

  return {
    amountSpent,
    amountLeft,
    percentSpent,
    percentLeft,
    overUnderSpent,
    totalLeads,
    avgDailyLeads,
    targetLeads,
    percentLeadsAchieved,
    totalCPL,
    avgCPL,
    projectedSpend,
    projectedLeads,
    projectedPercentMonthEnd,
  };
};

/**
 * Calendar days elapsed in the selected month, not counting today (today's
 * spend/leads are usually still incomplete). 0 for a future month, the whole
 * month for a past one. `month` is 1-based.
 */
export const getDaysTillYesterday = (month: number, year: number, today: Date = new Date()): number => {
  const daysInMonth = new Date(year, month, 0).getDate();
  if (new Date(year, month - 1, 1) > today) return 0;
  if (year === today.getFullYear() && month === today.getMonth() + 1) {
    return Math.max(0, today.getDate() - 1);
  }
  return daysInMonth;
};

/**
 * Month-to-date targets and over/under. The home cards and the client dashboard
 * both use this, so they cannot show different figures for the same client.
 * Targets are prorated to yesterday; positive means above target.
 */
export const getPace = (input: {
  spend: number;
  leads: number;
  dailyBudget: number;
  leadTarget: number;
  month: number;
  year: number;
  today?: Date;
}) => {
  const daysInMonth = new Date(input.year, input.month, 0).getDate();
  const daysElapsed = getDaysTillYesterday(input.month, input.year, input.today);
  const budgetMTDTarget = input.dailyBudget * daysElapsed;
  const leadMTDTarget = (input.leadTarget / daysInMonth) * daysElapsed;
  return {
    daysElapsed,
    daysInMonth,
    budgetMTDTarget,
    leadMTDTarget,
    spendOverUnder: input.spend - budgetMTDTarget,
    leadOverUnder: input.leads - leadMTDTarget,
  };
};

export const formatCurrency = (amount: number | null | undefined): string => {
  const val = typeof amount === "number" && !isNaN(amount) ? amount : 0;
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(val);
};

export const formatPercent = (percent: number | null | undefined): string => {
  const val = typeof percent === "number" && !isNaN(percent) ? percent : 0;
  return `${val.toFixed(0)}%`;
};

export const getPerformanceColor = (value: number, isNegativeBad: boolean = true): string => {
  if (isNegativeBad) {
    if (value < 0) return "text-success";
    if (value > 0) return "text-destructive";
  } else {
    if (value < 0) return "text-destructive";
    if (value > 0) return "text-success";
  }
  return "text-foreground";
};

export const getPercentageColor = (percent: number): string => {
  if (percent < 90) return "bg-success";
  if (percent < 100) return "bg-warning";
  return "bg-destructive";
};
