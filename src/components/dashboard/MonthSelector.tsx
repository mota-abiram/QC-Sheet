import React from "react";
import { Button } from "@/components/ui/button";
import { ChevronLeft, ChevronRight, Calendar } from "lucide-react";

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
    <div className="inline-flex items-center gap-2 sm:gap-3 bg-white px-3 py-1.5 rounded-full border border-hairline shadow-level1 select-none">
      <Button 
        variant="ghost" 
        size="icon" 
        onClick={handlePrevious}
        className="w-7 h-7 rounded-full text-neutralx-secondary hover:text-ink hover:bg-hover shrink-0"
        title="Previous Month"
      >
        <ChevronLeft className="h-4 w-4" />
      </Button>

      <div className="flex items-center gap-2 px-1 text-center min-w-[150px] justify-center">
        <Calendar className="h-4 w-4 text-gold shrink-0" />
        <span className="text-sm sm:text-base font-bold font-display text-ink whitespace-nowrap tnum">
          {MONTHS[month - 1]} {year}
        </span>
      </div>

      <Button 
        variant="ghost" 
        size="icon" 
        onClick={handleNext}
        className="w-7 h-7 rounded-full text-neutralx-secondary hover:text-ink hover:bg-hover shrink-0"
        title="Next Month"
      >
        <ChevronRight className="h-4 w-4" />
      </Button>
    </div>
  );
};
