interface LoadingSpinnerProps {
  text?: string;
  size?: "sm" | "md" | "lg";
}

// A ring with a rotating arc in the brand colour. The ring keeps a steady
// track so the page doesn't jump, and it fades instead of spinning for people
// who prefer reduced motion.
export const LoadingSpinner = ({ text = "Loading...", size = "md" }: LoadingSpinnerProps) => {
  const sizeClasses = {
    sm: "h-7 w-7 border-[3px]",
    md: "h-10 w-10 border-[3px]",
    lg: "h-14 w-14 border-4",
  };

  return (
    <div className="flex flex-col items-center justify-center gap-4 py-6" role="status" aria-live="polite">
      <div
        className={`${sizeClasses[size]} rounded-full border-muted border-t-primary animate-spin motion-reduce:animate-pulse`}
        aria-hidden="true"
      />
      <p className="text-sm font-medium text-muted-foreground">{text}</p>
    </div>
  );
};
