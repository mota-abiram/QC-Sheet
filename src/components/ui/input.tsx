import * as React from "react";

import { cn } from "@/lib/utils";

const Input = React.forwardRef<HTMLInputElement, React.ComponentProps<"input">>(
  ({ className, type, ...props }, ref) => {
    return (
      <input
        type={type}
        className={cn(
          "flex h-11 w-full rounded-field border border-hairline bg-white px-4 py-2 text-sm text-ink ring-offset-background file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-ink placeholder:text-neutralx-secondary dark:bg-[#131217] dark:border-[#2D2B35] dark:text-[#F5F4F0] dark:placeholder:text-[#797782] transition-shadow focus-visible:outline-none focus-visible:border-ink dark:focus-visible:border-gold focus-visible:ring-2 focus-visible:ring-gold/40 disabled:cursor-not-allowed disabled:opacity-40",
          className,
        )}
        ref={ref}
        {...props}
      />
    );
  },
);
Input.displayName = "Input";

export { Input };
