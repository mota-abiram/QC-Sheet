import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Target } from "lucide-react";
import { ClientScope, EnabledActivities, ContentTargets } from "@/types/dashboard";
import { useToast } from "@/hooks/use-toast";

interface EditScopeDialogProps {
  scope: ClientScope | null;
  month: number;
  year: number;
  onSave: (scope: ClientScope) => Promise<void>;
  enabledActivities: EnabledActivities;
  canEdit?: boolean;
  /** Button text, where several budgets are listed together. */
  label?: string;
}

export const EditScopeDialog = ({ scope, month, year, onSave, enabledActivities, canEdit = true, label = "Edit Monthly Budget" }: EditScopeDialogProps) => {
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [formData, setFormData] = useState<ClientScope>({
    totalScope: 0,
    dailyBudget: 0,
    googleBudget: 0,
    googleBudgetPercentage: 50,
    googleLeads: 0,
    googleCPL: 0,
    metaBudget: 0,
    metaBudgetPercentage: 50,
    metaLeads: 0,
    metaCPL: 0,
    averageCPL: 0,
    target: 0,
    clientChurning: 0,
    valueAdd: 0,
    clientRating: 0,
    contentTargets: {},
    siteVisitTarget: 0,
    costPerSiteVisitTarget: 0,
  });

  useEffect(() => {
    if (scope) {
      const googleLeads = scope.googleCPL > 0 ? Math.round(scope.googleBudget / scope.googleCPL) : 0;
      const metaLeads = scope.metaCPL > 0 ? Math.round(scope.metaBudget / scope.metaCPL) : 0;
      setFormData({
        ...scope,
        googleLeads,
        metaLeads,
        target: googleLeads + metaLeads,
      });
    }
  }, [scope]);

  const handleChange = (field: keyof ClientScope, value: string) => {
    const numValue = parseFloat(value) || 0;
    setFormData((prev) => {
      const updated = { ...prev, [field]: numValue };

      if (field === "totalScope") {
        const daysInMonth = new Date(year, month, 0).getDate();
        updated.dailyBudget = Math.round(numValue / daysInMonth);
        updated.googleBudget = Math.round((numValue * updated.googleBudgetPercentage) / 100);
        updated.metaBudget = Math.round((numValue * updated.metaBudgetPercentage) / 100);
      }

      if (field === "googleBudgetPercentage") {
        updated.metaBudgetPercentage = 100 - numValue;
        updated.googleBudget = Math.round((updated.totalScope * numValue) / 100);
        updated.metaBudget = Math.round((updated.totalScope * updated.metaBudgetPercentage) / 100);
      }

      if (field === "metaBudgetPercentage") {
        updated.googleBudgetPercentage = 100 - numValue;
        updated.metaBudget = Math.round((updated.totalScope * numValue) / 100);
        updated.googleBudget = Math.round((updated.totalScope * updated.googleBudgetPercentage) / 100);
      }

      // Auto-calculate leads from budget/CPL
      if (field === "googleCPL" || (field === "googleBudget" && updated.googleCPL > 0)) {
        updated.googleLeads = updated.googleCPL > 0 ? Math.round(updated.googleBudget / updated.googleCPL) : 0;
      }

      if (field === "metaCPL" || (field === "metaBudget" && updated.metaCPL > 0)) {
        updated.metaLeads = updated.metaCPL > 0 ? Math.round(updated.metaBudget / updated.metaCPL) : 0;
      }

      // Auto-calculate overall target leads
      updated.target = updated.googleLeads + updated.metaLeads;

      return updated;
    });
  };

  const activityLabels: Record<keyof EnabledActivities, string> = {
    fbInsta: "FB & Instagram",
    linkedinBlogs: "LinkedIn Blogs",
    whatsappBlast: "WhatsApp Blast",
    emailMarketing: "Email Marketing",
    website: "Website",
    youtube: "YouTube",
    adroll: "AdRoll",
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await onSave(formData);
      toast({
        title: "Budget Updated",
        description: `Monthly budget for ${month}/${year} has been updated.`,
      });
      setOpen(false);
    } catch (error) {
      toast({
        title: "Error",
        description: "Failed to update budget. Please try again.",
        variant: "destructive",
      });
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" disabled={!canEdit} className="h-9 px-4 rounded-full font-semibold">
          <Target className="h-3.5 w-3.5 mr-1.5 text-neutralx-secondary" />
          {label}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Edit Monthly Budget & Targets</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="totalScope">Total Monthly Scope (₹)</Label>
              <Input
                id="totalScope"
                type="number"
                value={formData.totalScope}
                onChange={(e) => handleChange("totalScope", e.target.value)}
                onWheel={(e) => e.currentTarget.blur()}
                min="0"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="dailyBudget">Daily Budget (Auto-calculated)</Label>
              <Input
                id="dailyBudget"
                type="number"
                value={formData.dailyBudget}
                readOnly
                className="bg-muted"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="googleBudgetPercentage">Google Budget %</Label>
              <Input
                id="googleBudgetPercentage"
                type="number"
                value={formData.googleBudgetPercentage}
                onChange={(e) => handleChange("googleBudgetPercentage", e.target.value)}
                onWheel={(e) => e.currentTarget.blur()}
                min="0"
                max="100"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="googleBudget">Google Budget (₹)</Label>
              <Input
                id="googleBudget"
                type="number"
                value={formData.googleBudget}
                readOnly
                className="bg-muted"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="metaBudgetPercentage">Meta Budget %</Label>
              <Input
                id="metaBudgetPercentage"
                type="number"
                value={formData.metaBudgetPercentage}
                onChange={(e) => handleChange("metaBudgetPercentage", e.target.value)}
                onWheel={(e) => e.currentTarget.blur()}
                min="0"
                max="100"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="metaBudget">Meta Budget (₹)</Label>
              <Input
                id="metaBudget"
                type="number"
                value={formData.metaBudget}
                readOnly
                className="bg-muted"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="googleCPL">Google Target CPL (₹)</Label>
              <Input
                id="googleCPL"
                type="number"
                value={formData.googleCPL || ""}
                onChange={(e) => handleChange("googleCPL", e.target.value)}
                onWheel={(e) => e.currentTarget.blur()}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="googleLeads">Google Target Leads (Auto-calculated)</Label>
              <Input
                id="googleLeads"
                type="number"
                value={formData.googleLeads}
                readOnly
                className="bg-muted"
              />
              <p className="text-xs text-muted-foreground">
                Budget ÷ CPL = {formData.googleLeads} leads
              </p>
            </div>

            <div className="space-y-2">
              <Label htmlFor="metaCPL">Meta Target CPL (₹)</Label>
              <Input
                id="metaCPL"
                type="number"
                value={formData.metaCPL || ""}
                onChange={(e) => handleChange("metaCPL", e.target.value)}
                onWheel={(e) => e.currentTarget.blur()}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="metaLeads">Meta Target Leads (Auto-calculated)</Label>
              <Input
                id="metaLeads"
                type="number"
                value={formData.metaLeads}
                readOnly
                className="bg-muted"
              />
              <p className="text-xs text-muted-foreground">
                Budget ÷ CPL = {formData.metaLeads} leads
              </p>
            </div>

            <div className="space-y-2">
              <Label htmlFor="target">Overall Target Leads (Auto-calculated)</Label>
              <Input
                id="target"
                type="number"
                value={formData.target}
                readOnly
                className="bg-muted"
              />
              <p className="text-xs text-muted-foreground">
                Google + Meta = {formData.target} leads
              </p>
            </div>

            <div className="space-y-2">
              <Label htmlFor="siteVisitTarget">Site Visit Target</Label>
              <Input
                id="siteVisitTarget"
                type="number"
                value={formData.siteVisitTarget || ""}
                onChange={(e) => handleChange("siteVisitTarget" as keyof ClientScope, e.target.value)}
                onWheel={(e) => e.currentTarget.blur()}
                min="0"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="costPerSiteVisitTarget">Cost per Site Visit Target (₹)</Label>
              <Input
                id="costPerSiteVisitTarget"
                type="number"
                value={formData.costPerSiteVisitTarget || ""}
                onChange={(e) => handleChange("costPerSiteVisitTarget" as keyof ClientScope, e.target.value)}
                onWheel={(e) => e.currentTarget.blur()}
                min="0"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="positivePercentageTarget">Positive % Target</Label>
              <Input
                id="positivePercentageTarget"
                type="number"
                value={formData.positivePercentageTarget || ""}
                onChange={(e) => handleChange("positivePercentageTarget" as keyof ClientScope, e.target.value)}
                onWheel={(e) => e.currentTarget.blur()}
                min="0"
                max="100"
              />
              <p className="text-xs text-muted-foreground">Share of leads the client rates as positive</p>
            </div>
          </div>

          <div className="flex gap-2 justify-end">
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit">Save Changes</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
};
