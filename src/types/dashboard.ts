export interface ContentTargets {
  fbInsta?: number;
  linkedinBlogs?: number;
  whatsappBlast?: number;
  emailMarketing?: number;
  website?: number;
  youtube?: number;
  adroll?: number;
}

export interface ClientScope {
  totalScope: number;
  dailyBudget: number;
  googleBudget: number;
  googleBudgetPercentage: number;
  googleLeads: number;
  googleCPL: number;
  metaBudget: number;
  metaBudgetPercentage: number;
  metaLeads: number;
  metaCPL: number;
  averageCPL: number;
  target: number;
  clientChurning: number;
  valueAdd: number;
  clientRating: number;
  contentTargets: ContentTargets;
  siteVisitTarget: number;
  costPerSiteVisitTarget: number;
  manualSiteVisits?: number;
  hotstarSpend?: number;
  positivePercentage?: number;
  positivePercentageTarget?: number;
}

export interface DailyPerformance {
  date: string;
  googleSpend: number;
  googleLeads: number;
  googleCPL: number;
  metaSpend: number;
  metaLeads: number;
  metaCPL: number;
  averageCPL: number;
  /** Positive leads recorded in the client's sheet for the day (all channels); null when not recorded. */
  positiveLeads?: number | null;
  /** Leads rated Positive in the client's lead sheet, per channel; null when none rated yet. */
  googlePositiveLeads?: number | null;
  metaPositiveLeads?: number | null;
}

export interface MarketingActivity {
  fbInsta: number;
  linkedinBlogs: number;
  whatsappBlast: number;
  emailMarketing: number;
  website: number;
  youtube: number;
  adroll: number;
}

export interface EnabledActivities {
  fbInsta: boolean;
  linkedinBlogs: boolean;
  whatsappBlast: boolean;
  emailMarketing: boolean;
  website: boolean;
  youtube: boolean;
  adroll: boolean;
}

export type ClientType = 'both' | 'performance' | 'social_media';

export interface Client {
  id: string;
  name: string;
  displayName: string;
  /** false = paused/inactive client; defaults to true. */
  isActive: boolean;
  accountManagerId?: string;
  performanceMarketerId?: string;
  googleSheetsUrl?: string;
  googleAdsCustomerId?: string;
  googleAdsLoginCustomerId?: string;
  metaAdAccountId?: string;
  /** Facebook Page and Instagram account managed in Meta Business Suite; posts are counted from them. */
  facebookPageId?: string;
  instagramAccountId?: string;
  /** Public Instagram username, used when the account is not shared with us. */
  instagramUsername?: string;
  /** Client name in SpendFlow (the funds tracker), when it differs from ours. */
  spendflowName?: string;
  /** Shown on the monthly report header. */
  location?: string;
  configuration?: string;
  metaTokenIndex?: number;
  gaPropertyId?: string;
  /** Google Business Profile account and location IDs (numeric parts). */
  gbpAccountId?: string;
  gbpLocationId?: string;
  clientType?: ClientType;
  enabledActivities: EnabledActivities;
  defaultContentTargets?: ContentTargets;
  scope: ClientScope;
  dailyPerformance: DailyPerformance[];
  marketingActivities: Record<string, MarketingActivity>;
}

export interface CalculatedMetrics {
  amountSpent: number;
  amountLeft: number;
  percentSpent: number;
  percentLeft: number;
  overUnderSpent: number;
  totalLeads: number;
  avgDailyLeads: number;
  targetLeads: number;
  percentLeadsAchieved: number;
  totalCPL: number;
  avgCPL: number;
  projectedSpend: number;
  projectedLeads: number;
  projectedPercentMonthEnd: number;
}
