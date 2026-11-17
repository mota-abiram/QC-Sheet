import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-medium ring-offset-background transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      // 3D "key" buttons: a dark translucent bottom edge (works under any bg a
      // page passes in) that shrinks on press. No transform on press, so the
      // click target never moves out from under the cursor.
      variant: {
        default:
          "bg-primary text-primary-foreground font-semibold shadow-[inset_0_1px_0_hsl(45_100%_82%),0_3px_0_hsl(30_60%_20%/0.35),0_10px_18px_-8px_hsl(46_100%_40%/0.5)] hover:brightness-105 active:brightness-95 active:shadow-[inset_0_1px_0_hsl(45_100%_82%),0_1px_0_hsl(30_60%_20%/0.35)]",
        destructive:
          "bg-destructive text-destructive-foreground font-semibold shadow-[inset_0_1px_0_hsl(0_0%_100%/0.3),0_3px_0_hsl(0_60%_20%/0.4)] hover:brightness-105 active:brightness-95 active:shadow-[inset_0_1px_0_hsl(0_0%_100%/0.3),0_1px_0_hsl(0_60%_20%/0.4)]",
        outline:
          "border border-input bg-card shadow-[inset_0_1px_0_hsl(0_0%_100%),0_2px_0_hsl(var(--border))] hover:bg-accent hover:text-accent-foreground hover:border-primary/40 active:shadow-[inset_0_1px_0_hsl(0_0%_100%)]",
        secondary: "bg-secondary text-secondary-foreground hover:bg-secondary/80",
        ghost: "hover:bg-accent hover:text-accent-foreground",
        link: "text-primary underline-offset-4 hover:underline",
      },
      size: {
        default: "h-10 px-4 py-2",
        sm: "h-9 rounded-md px-3",
        lg: "h-11 rounded-md px-8",
        icon: "h-10 w-10",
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
