import React from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { BrandLockup } from "./BrandMark";
import { Button } from "./ui/button";
import { ThemeToggle } from "./ThemeToggle";
import {
  LayoutDashboard,
  Building2,
  Users,
  Megaphone,
  UserCog,
  LogOut,
  Plus,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

interface NavbarProps {
  onAddClient?: () => void;
  extraActions?: React.ReactNode;
}

export const Navbar = ({ onAddClient, extraActions }: NavbarProps) => {
  const navigate = useNavigate();
  const location = useLocation();
  const { user, signOut, isAdmin, isPodManager, userRoles } = useAuth();
  const canCreateClient = isAdmin() || isPodManager() || userRoles.includes("pod_manager");

  const handleLogout = async () => {
    const { error } = await signOut();
    if (error) {
      toast.error("Failed to sign out");
    } else {
      toast.success("Signed out successfully");
      navigate("/login");
    }
  };

  const currentPath = location.pathname;

  const navItems = [
    {
      label: "Dashboards",
      path: "/",
      icon: LayoutDashboard,
      show: true,
      exact: true,
    },
    {
      label: "Clients",
      path: "/client-management",
      icon: Building2,
      show: true,
    },
    {
      label: "PODs",
      path: "/pod-management",
      icon: Users,
      show: isAdmin() || isPodManager() || userRoles.includes("pod_manager"),
    },
    {
      label: "Activities",
      path: "/activity-management",
      icon: Megaphone,
      show: isAdmin() || isPodManager() || userRoles.includes("pod_manager"),
    },
    {
      label: "Users",
      path: "/user-management",
      icon: UserCog,
      show: isAdmin() || isPodManager() || userRoles.includes("pod_manager"),
    },
  ];

  const getRoleLabel = () => {
    if (isAdmin()) return "Admin";
    if (isPodManager()) return "POD Manager";
    if (userRoles.includes("account_manager")) return "Account Manager";
    if (userRoles.includes("team_lead")) return "Team Lead";
    if (userRoles.includes("performance_team")) return "Performance";
    return "Member";
  };

  return (
    <header className="sticky top-0 z-40 w-full border-b border-hairline dark:border-[#2D2B35] bg-white/95 dark:bg-[#111013]/95 backdrop-blur-md transition-all">
      <div className="w-full px-4 sm:px-8 h-16 flex items-center justify-between gap-6">
        {/* Left: Brand Lockup completely to the left + Nav items with clean spacing */}
        <div className="flex items-center gap-8 lg:gap-10">
          <BrandLockup
            subtitle="Quality Check Gateway"
            badgeSize="md"
            onClick={() => navigate("/")}
          />

          {/* Navigation Pills with spacing */}
          <nav className="hidden md:flex items-center gap-2">
            {navItems
              .filter((item) => item.show)
              .map((item) => {
                const isActive = item.exact
                  ? currentPath === item.path
                  : currentPath.startsWith(item.path);
                const Icon = item.icon;
                return (
                  <button
                    key={item.path}
                    onClick={() => navigate(item.path)}
                    className={cn(
                      "inline-flex items-center gap-2 px-4 py-2 rounded-full text-xs font-semibold transition-all select-none",
                      isActive
                        ? "bg-ink text-white dark:bg-gold dark:text-[#111013] dark:font-bold shadow-level1"
                        : "text-neutralx-secondary hover:text-ink hover:bg-hover dark:text-[#9E9CA7] dark:hover:text-[#F5F4F0] dark:hover:bg-[#222028]"
                    )}
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
          </nav>
        </div>

        {/* Right: Actions & User Menu with generous spacing */}
        <div className="flex items-center gap-4 sm:gap-5">
          {extraActions}

          {canCreateClient && onAddClient && (
            <Button
              onClick={onAddClient}
              size="sm"
              className="h-9 px-4 rounded-full bg-gold text-ink hover:bg-gold-bright font-semibold shadow-level1"
            >
              <Plus className="h-3.5 w-3.5 mr-1.5" />
              <span>Add Client</span>
            </Button>
          )}

          {/* Night Mode Toggle */}
          <ThemeToggle />

          {/* User Role Tag */}
          {user && (
            <div className="hidden sm:flex items-center gap-2.5 pl-4 border-l border-hairline dark:border-[#2D2B35]">
              <div className="flex flex-col text-right">
                <span className="text-xs font-bold text-ink dark:text-[#F5F4F0] leading-tight truncate max-w-[140px]">
                  {user.email?.split("@")[0]}
                </span>
                <span className="text-[10px] font-semibold text-neutralx-secondary dark:text-[#9E9CA7] uppercase tracking-wider mt-0.5">
                  {getRoleLabel()}
                </span>
              </div>
            </div>
          )}

          {/* Logout Button */}
          <Button
            variant="outline"
            size="sm"
            onClick={handleLogout}
            className="h-9 px-4 rounded-full text-neutralx-secondary dark:text-[#9E9CA7] hover:text-danger dark:hover:text-danger hover:border-danger/30 font-semibold"
            title="Sign Out"
          >
            <LogOut className="h-4 w-4 sm:mr-1.5 shrink-0" />
            <span className="hidden sm:inline">Logout</span>
          </Button>
        </div>
      </div>
    </header>
  );
};
