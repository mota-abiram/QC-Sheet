// Integration contract v1, read-only. Keep in step with the Workspace proxy (unified-proxy/contract.ts).
export type Sensitivity = "standard" | "money" | "person";

export type ClientListItem = { id: string; name: string; status?: string; subtitle?: string; updatedAt?: string };
export type ClientListResponse = { items: ClientListItem[]; total: number; page: number; pageSize: number; asOf: string };

export type Metric = {
  key: string;
  label: string;
  value: number | string | null;
  unit?: string;
  target?: number | null;
  better?: "higher" | "lower";
  status?: "good" | "warning" | "critical" | "neutral" | "na";
  window?: "today" | "MTD" | "7d" | "30d" | "latest" | "all";
  asOf: string;
  sensitivity: Sensitivity;
  hint?: string;
};

export type Section =
  | { type: "kv"; title: string; sensitivity: Sensitivity; items: { label: string; value: string }[] }
  | {
      type: "table";
      title: string;
      sensitivity: Sensitivity;
      columns: { key: string; label: string; unit?: string }[];
      rows: Record<string, string | number | null>[];
      rowUrlKey?: string;
    };

export type ClientSummary = {
  client: { id: string; name: string; status?: string };
  period?: { month: string };
  metrics: Metric[];
  sections: Section[];
  sourceUrl?: string;
  asOf: string;
};

export type WorkItem = {
  id: string;
  title: string;
  subtitle?: string;
  status: string;
  priority?: "low" | "medium" | "high" | "urgent";
  dueAt?: string;
  flags?: string[];
  url: string;
};

export type MyWorkResponse = {
  user: { id: string; name: string } | null;
  groups: { key: string; title: string; count: number; items: WorkItem[] }[];
  personMetrics?: Metric[];
  asOf: string;
};
