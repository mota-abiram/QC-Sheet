import { useState } from "react";
import { MarketingActivity, EnabledActivities } from "@/types/dashboard";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

interface MarketingActivitiesProps {
  activities: Record<string, MarketingActivity>;
  dates: string[];
  enabledActivities?: EnabledActivities;
  onUpdate?: (date: string, activity: MarketingActivity) => void;
  canEdit?: boolean;
}

export const MarketingActivities = ({ 
  activities, 
  dates, 
  enabledActivities,
  onUpdate,
  canEdit = true 
}: MarketingActivitiesProps) => {
  const activityLabels = {
    fbInsta: "FB & Instagram",
    linkedinBlogs: "LinkedIn Blogs",
    whatsappBlast: "WhatsApp Blast",
    emailMarketing: "Email Marketing",
    website: "Website",
    youtube: "YouTube",
    adroll: "AdRoll",
  };

  const formatDate = (dateString: string) => {
    const date = new Date(dateString);
    return date.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
    });
  };

  const handleChange = (date: string, activityKey: keyof MarketingActivity, value: string) => {
    if (!onUpdate) return;
    
    const currentActivity = activities[date] || {
      fbInsta: 0,
      linkedinBlogs: 0,
      whatsappBlast: 0,
      emailMarketing: 0,
      website: 0,
      youtube: 0,
      adroll: 0,
    };

    onUpdate(date, {
      ...currentActivity,
      [activityKey]: parseInt(value) || 0,
    });
  };

  // Filter activities based on enabled activities
  const filteredActivityKeys = Object.entries(activityLabels).filter(
    ([key]) => !enabledActivities || enabledActivities[key as keyof EnabledActivities]
  );

  return (
    <Card>
      <CardHeader>
        <CardTitle>Marketing Activities</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="border-b">
                <th className="text-left py-2 px-4 font-medium text-muted-foreground min-w-[150px]">
                  Activity
                </th>
                {dates.map((date) => (
                  <th
                    key={date}
                    className="text-center py-2 px-4 font-medium text-muted-foreground min-w-[100px]"
                  >
                    {formatDate(date)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filteredActivityKeys.map(([key, label]) => (
                <tr key={key} className="border-b hover:bg-muted/50">
                  <td className="py-3 px-4 font-medium">{label}</td>
                  {dates.map((date) => {
                    const activity = activities[date];
                    const count = activity?.[key as keyof MarketingActivity] || 0;
                    return (
                      <td key={date} className="text-center py-3 px-4">
                        <Input
                          type="number"
                          min="0"
                          value={count}
                          onChange={(e) => handleChange(date, key as keyof MarketingActivity, e.target.value)}
                          onWheel={(e) => e.currentTarget.blur()}
                          className="w-16 mx-auto text-center"
                          disabled={!canEdit}
                        />
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </CardContent>
    </Card>
  );
};
