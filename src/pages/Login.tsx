import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent } from "@/components/ui/card";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { MojoMark } from "@/components/BrandMark";

const Login = () => {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const navigate = useNavigate();
  const { signIn, user, loading: authLoading } = useAuth();

  useEffect(() => {
    if (!authLoading && user) {
      navigate("/");
    }
  }, [user, authLoading, navigate]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);

    try {
      const { error } = await signIn(email, password);

      if (error) {
        toast.error(error.message || "Failed to sign in");
      } else {
        toast.success("Signed in successfully");
        navigate("/");
      }
    } catch (error) {
      toast.error("An unexpected error occurred");
    } finally {
      setIsLoading(false);
    }
  };

  if (authLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center app-bg p-4 select-none">
        <div className="w-full max-w-md animate-pulse">
          <div className="flex flex-col items-center text-center mb-8 space-y-3">
            <Skeleton className="w-16 h-16 rounded-[20px]" />
            <Skeleton className="h-7 w-36 rounded-md" />
            <Skeleton className="h-3 w-56 rounded" />
          </div>
          <div className="rounded-card bg-white dark:bg-[#17161D] border border-hairline dark:border-[#2D2B35] shadow-level2 p-6 sm:p-8 space-y-5">
            <div className="space-y-2">
              <Skeleton className="h-3 w-20 rounded" />
              <Skeleton className="h-11 w-full rounded-field" />
            </div>
            <div className="space-y-2">
              <Skeleton className="h-3 w-20 rounded" />
              <Skeleton className="h-11 w-full rounded-field" />
            </div>
            <Skeleton className="h-11 w-full rounded-full" />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center app-bg p-4 select-none">
      <div className="w-full max-w-md">
        {/* Brand Lockup Hero */}
        <div className="flex flex-col items-center text-center mb-8">
          <div className="relative mb-4">
            <div className="absolute inset-0 rounded-[24px] bg-gold/25 blur-xl animate-pulse" />
            <div className="relative w-16 h-16 rounded-[20px] bg-ink flex items-center justify-center shadow-level3 border border-hairline/20">
              <MojoMark size={32} color="#FFE95C" />
            </div>
          </div>
          <h1 className="font-display font-extrabold text-2xl sm:text-3xl tracking-tight text-ink">
            MOJO <span className="text-gold">QC</span>
          </h1>
          <p className="text-xs font-semibold uppercase tracking-[0.08em] text-neutralx-secondary mt-1">
            Quality Check Gateway · Performance Intelligence
          </p>
        </div>

        {/* Login Card */}
        <Card className="rounded-card bg-white border border-hairline shadow-level2 p-6 sm:p-8">
          <CardContent className="p-0">
            <form onSubmit={handleSubmit} className="space-y-5">
              <div className="space-y-1.5">
                <Label htmlFor="email" className="text-xs font-bold uppercase tracking-wider text-neutralx-secondary">
                  Work Email
                </Label>
                <Input
                  id="email"
                  type="email"
                  placeholder="name@digitalmojo.in"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  disabled={isLoading}
                  className="h-11 rounded-field text-sm font-medium"
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <Label htmlFor="password" className="text-xs font-bold uppercase tracking-wider text-neutralx-secondary">
                    Password
                  </Label>
                </div>
                <Input
                  id="password"
                  type="password"
                  placeholder="Enter your account password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  disabled={isLoading}
                  className="h-11 rounded-field text-sm font-medium"
                />
              </div>

              <Button
                type="submit"
                className="w-full h-11 rounded-full bg-gold text-ink font-bold hover:bg-gold-bright shadow-level1 transition-all mt-2"
                disabled={isLoading}
              >
                {isLoading ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Signing In...
                  </>
                ) : (
                  "Sign In to QC Gateway"
                )}
              </Button>
            </form>
          </CardContent>
        </Card>

        {/* Footer Note */}
        <p className="text-center text-[11px] text-neutralx-secondary font-medium mt-6">
          Editorial Workspace · Built for Digital Mojo
        </p>
      </div>
    </div>
  );
};

export default Login;
