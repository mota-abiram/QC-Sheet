import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-full text-sm font-semibold transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-40 active:scale-[0.98] [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0 select-none",
  {
    variants: {
      variant: {
        default: "bg-gold text-[#111013] font-bold shadow-level1 hover:bg-gold-bright dark:text-[#111013]",
        destructive: "bg-danger text-white shadow-level1 hover:bg-danger/90 dark:bg-rose-600 dark:hover:bg-rose-500",
        outline: "border border-hairline bg-white text-ink shadow-level1 hover:bg-hover dark:bg-[#17161D] dark:border-[#2D2B35] dark:text-[#F5F4F0] dark:hover:bg-[#222028]",
        secondary: "bg-hover text-ink border border-hairline hover:bg-white shadow-level1 dark:bg-[#222028] dark:border-[#2D2B35] dark:text-[#F5F4F0] dark:hover:bg-[#2A2833]",
        ghost: "hover:bg-hover text-ink dark:text-[#F5F4F0] dark:hover:bg-[#222028]",
        dark: "bg-ink text-white hover:bg-ink-soft shadow-level1 dark:bg-[#26242F] dark:border dark:border-[#3A3845] dark:text-[#F5F4F0] dark:hover:bg-[#32303D]",
        link: "text-ink underline-offset-4 hover:underline hover:text-gold-deep dark:text-[#F5F4F0] dark:hover:text-gold",
      },
      size: {
        default: "h-10 px-5 py-2",
        sm: "h-8 px-3.5 text-xs",
        lg: "h-11 px-7 text-base",
        icon: "h-10 w-10 p-0",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : "button";
    return <Comp className={cn(buttonVariants({ variant, size, className }))} ref={ref} {...props} />;
  },
);
Button.displayName = "Button";

export { Button, buttonVariants };
