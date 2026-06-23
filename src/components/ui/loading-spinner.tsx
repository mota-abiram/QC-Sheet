import loadingCat from "@/assets/loading-cat.gif";

interface LoadingSpinnerProps {
  text?: string;
  size?: "sm" | "md" | "lg";
}

export const LoadingSpinner = ({ text = "Loading...", size = "md" }: LoadingSpinnerProps) => {
  const sizeClasses = {
    sm: "w-12 h-12",
    md: "w-20 h-20",
    lg: "w-32 h-32",
  };

  return (
    <div className="flex flex-col items-center justify-center gap-3 py-6">
      <img 
        src={loadingCat} 
        alt="Loading" 
        className={`${sizeClasses[size]} object-contain`}
      />
      <p className="text-muted-foreground text-sm animate-pulse">{text}</p>
    </div>
  );
};
