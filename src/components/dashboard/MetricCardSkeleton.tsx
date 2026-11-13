import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

// Mirrors MetricCard's layout so switching months doesn't cause layout shift
// while the new data loads.
export const MetricCardSkeleton = () => (
  <Card className="rounded-card border border-hairline bg-white dark:bg-[#17161D] dark:border-[#2D2B35] shadow-level1">
    <CardHeader className="p-5 pb-2 flex flex-row items-center justify-between space-y-0">
      <Skeleton className="h-3.5 w-24 rounded" />
      <Skeleton className="w-7 h-7 rounded-full" />
    </CardHeader>
    <CardContent className="p-5 pt-0">
      <Skeleton className="h-7 w-28 mb-3 rounded-md" />
      <div className="pt-2 border-t border-hairline/60 dark:border-[#2D2B35]/60 space-y-2">
        <Skeleton className="h-2.5 w-3/4 rounded" />
        <Skeleton className="h-1.5 w-full rounded" />
      </div>
    </CardContent>
  </Card>
);

interface MetricCardSkeletonGridProps {
  count?: number;
}

export const MetricCardSkeletonGrid = ({ count = 8 }: MetricCardSkeletonGridProps) => (
  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
    {Array.from({ length: count }).map((_, i) => (
      <MetricCardSkeleton key={i} />
    ))}
  </div>
);
