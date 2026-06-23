import { Button } from "@/components/ui/button";
import { ChevronLeft, ChevronRight } from "lucide-react";

interface MonthSelectorProps {
  month: number;
  year: number;
  onMonthChange: (month: number, year: number) => void;
}

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December"
];

export const MonthSelector = ({ month, year, onMonthChange }: MonthSelectorProps) => {
  const handlePrevious = () => {
    if (month === 1) {
      onMonthChange(12, year - 1);
    } else {
      onMonthChange(month - 1, year);
    }
  };

  const handleNext = () => {
    if (month === 12) {
      onMonthChange(1, year + 1);
    } else {
      onMonthChange(month + 1, year);
    }
  };

  return (
    <div className="flex items-center gap-2 sm:gap-4 bg-card p-3 sm:p-4 rounded-lg border">
      <Button 
        variant="outline" 
        size="icon" 
        onClick={handlePrevious}
        className="shrink-0"
      >
        <ChevronLeft className="h-4 w-4" />
      </Button>
      <div className="min-w-[180px] text-center">
        <h2 className="text-lg sm:text-2xl font-bold whitespace-nowrap">
          {MONTHS[month - 1]} {year}
        </h2>
      </div>
      <Button 
        variant="outline" 
        size="icon" 
        onClick={handleNext}
        className="shrink-0"
      >
        <ChevronRight className="h-4 w-4" />
      </Button>
    </div>
  );
};
