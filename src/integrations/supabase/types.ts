export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "13.0.5"
  }
  public: {
    Tables: {
      activity_types: {
        Row: {
          created_at: string
          description: string | null
          display_name: string
          icon: string | null
          id: string
          name: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          description?: string | null
          display_name: string
          icon?: string | null
          id?: string
          name: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          description?: string | null
          display_name?: string
          icon?: string | null
          id?: string
          name?: string
          updated_at?: string
        }
        Relationships: []
      }
      client_activity_types: {
        Row: {
          activity_type_id: string
          client_id: string
          created_at: string
          id: string
          target_count: number
        }
        Insert: {
          activity_type_id: string
          client_id: string
          created_at?: string
          id?: string
          target_count?: number
        }
        Update: {
          activity_type_id?: string
          client_id?: string
          created_at?: string
          id?: string
          target_count?: number
        }
        Relationships: [
          {
            foreignKeyName: "client_activity_types_activity_type_id_fkey"
            columns: ["activity_type_id"]
            isOneToOne: false
            referencedRelation: "activity_types"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_activity_types_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      client_assignments: {
        Row: {
          assigned_at: string | null
          client_id: string
          id: string
          user_id: string
        }
        Insert: {
          assigned_at?: string | null
          client_id: string
          id?: string
          user_id: string
        }
        Update: {
          assigned_at?: string | null
          client_id?: string
          id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "client_assignments_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      client_scopes: {
        Row: {
          average_cpl: number
          client_churning: number
          client_id: string
          client_rating: number
          content_targets: Json | null
          cost_per_site_visit_target: number
          created_at: string
          daily_budget: number
          google_budget: number
          google_budget_percentage: number
          google_cpl: number
          google_leads: number
          hotstar_spend: number | null
          id: string
          manual_site_visits: number | null
          positive_percentage: number | null
          positive_percentage_target: number | null
          meta_budget: number
          meta_budget_percentage: number
          meta_cpl: number
          meta_leads: number
          month: number
          site_visit_target: number
          target: number
          total_scope: number
          updated_at: string
          value_add: number
          year: number
        }
        Insert: {
          average_cpl?: number
          client_churning?: number
          client_id: string
          client_rating?: number
          content_targets?: Json | null
          cost_per_site_visit_target?: number
          created_at?: string
          daily_budget?: number
          google_budget?: number
          google_budget_percentage?: number
          google_cpl?: number
          google_leads?: number
          hotstar_spend?: number | null
          id?: string
          manual_site_visits?: number | null
          positive_percentage?: number | null
          positive_percentage_target?: number | null
          meta_budget?: number
          meta_budget_percentage?: number
          meta_cpl?: number
          meta_leads?: number
          month: number
          site_visit_target?: number
          target?: number
          total_scope?: number
          updated_at?: string
          value_add?: number
          year: number
        }
        Update: {
          average_cpl?: number
          client_churning?: number
          client_id?: string
          client_rating?: number
          content_targets?: Json | null
          cost_per_site_visit_target?: number
          created_at?: string
          daily_budget?: number
          google_budget?: number
          google_budget_percentage?: number
          google_cpl?: number
          google_leads?: number
          hotstar_spend?: number | null
          id?: string
          manual_site_visits?: number | null
          positive_percentage?: number | null
          positive_percentage_target?: number | null
          meta_budget?: number
          meta_budget_percentage?: number
          meta_cpl?: number
          meta_leads?: number
          month?: number
          site_visit_target?: number
          target?: number
          total_scope?: number
          updated_at?: string
          value_add?: number
          year?: number
        }
        Relationships: [
          {
            foreignKeyName: "client_scopes_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      meta_ads_settings: {
        Row: {
          id: number
          access_token: string | null
          connected_at: string | null
          updated_at: string
        }
        Insert: {
          id?: number
          access_token?: string | null
          connected_at?: string | null
          updated_at?: string
        }
        Update: {
          id?: number
          access_token?: string | null
          connected_at?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      meta_post_counts: {
        Row: {
          client_id: string
          year: number
          month: number
          facebook_count: number | null
          instagram_count: number | null
          total_count: number
          synced_at: string
        }
        Insert: {
          client_id: string
          year: number
          month: number
          facebook_count?: number | null
          instagram_count?: number | null
          total_count?: number
          synced_at?: string
        }
        Update: {
          client_id?: string
          year?: number
          month?: number
          facebook_count?: number | null
          instagram_count?: number | null
          total_count?: number
          synced_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "meta_post_counts_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      google_ads_settings: {
        Row: {
          id: number
          refresh_token: string | null
          connected_at: string | null
          updated_at: string
        }
        Insert: {
          id?: number
          refresh_token?: string | null
          connected_at?: string | null
          updated_at?: string
        }
        Update: {
          id?: number
          refresh_token?: string | null
          connected_at?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      clients: {
        Row: {
          client_type: string
          configuration: string | null
          created_at: string
          default_content_targets: Json | null
          display_name: string
          enabled_activities: Json | null
          ga_property_id: string | null
          gbp_account_id: string | null
          gbp_location_id: string | null
          google_ads_customer_id: string | null
          google_ads_login_customer_id: string | null
          google_sheets_api_key: string | null
          google_sheets_url: string | null
          id: string
          is_active: boolean
          location: string | null
          logo_url: string | null
          meta_ad_account_id: string | null
          meta_token_index: number | null
          facebook_page_id: string | null
          instagram_account_id: string | null
          instagram_username: string | null
          name: string
          poc: string
          sheet_column_mappings: Json | null
          spendflow_name: string | null
          updated_at: string
          whatsapp_group_id: string | null
        }
        Insert: {
          client_type?: string
          configuration?: string | null
          created_at?: string
          default_content_targets?: Json | null
          display_name: string
          enabled_activities?: Json | null
          ga_property_id?: string | null
          gbp_account_id?: string | null
          gbp_location_id?: string | null
          google_ads_customer_id?: string | null
          google_ads_login_customer_id?: string | null
          google_sheets_api_key?: string | null
          google_sheets_url?: string | null
          id?: string
          is_active?: boolean
          location?: string | null
          logo_url?: string | null
          meta_ad_account_id?: string | null
          meta_token_index?: number | null
          facebook_page_id?: string | null
          instagram_account_id?: string | null
          instagram_username?: string | null
          name: string
          poc: string
          sheet_column_mappings?: Json | null
          spendflow_name?: string | null
          updated_at?: string
          whatsapp_group_id?: string | null
        }
        Update: {
          client_type?: string
          configuration?: string | null
          created_at?: string
          default_content_targets?: Json | null
          display_name?: string
          enabled_activities?: Json | null
          ga_property_id?: string | null
          gbp_account_id?: string | null
          gbp_location_id?: string | null
          google_ads_customer_id?: string | null
          google_ads_login_customer_id?: string | null
          google_sheets_api_key?: string | null
          google_sheets_url?: string | null
          id?: string
          is_active?: boolean
          location?: string | null
          logo_url?: string | null
          meta_ad_account_id?: string | null
          meta_token_index?: number | null
          facebook_page_id?: string | null
          instagram_account_id?: string | null
          instagram_username?: string | null
          name?: string
          poc?: string
          sheet_column_mappings?: Json | null
          spendflow_name?: string | null
          updated_at?: string
          whatsapp_group_id?: string | null
        }
        Relationships: []
      }
      daily_performance: {
        Row: {
          average_cpl: number
          client_id: string
          created_at: string
          date: string
          google_cpl: number
          google_positive_leads: number | null
          google_leads: number
          google_spend: number
          id: string
          meta_cpl: number
          meta_positive_leads: number | null
          meta_leads: number
          meta_spend: number
          month: number
          positive_leads: number | null
          updated_at: string
          year: number
        }
        Insert: {
          average_cpl?: number
          client_id: string
          created_at?: string
          date: string
          google_cpl?: number
          google_positive_leads?: number | null
          google_leads?: number
          google_spend?: number
          id?: string
          meta_cpl?: number
          meta_positive_leads?: number | null
          meta_leads?: number
          meta_spend?: number
          month: number
          positive_leads?: number | null
          updated_at?: string
          year: number
        }
        Update: {
          average_cpl?: number
          client_id?: string
          created_at?: string
          date?: string
          google_cpl?: number
          google_positive_leads?: number | null
          google_leads?: number
          google_spend?: number
          id?: string
          meta_cpl?: number
          meta_positive_leads?: number | null
          meta_leads?: number
          meta_spend?: number
          month?: number
          positive_leads?: number | null
          updated_at?: string
          year?: number
        }
        Relationships: [
          {
            foreignKeyName: "daily_performance_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      daily_tasks: {
        Row: {
          assigned_user_id: string
          carried_forward_from: string | null
          category: string
          client_id: string
          completed_at: string | null
          created_at: string
          created_by: string
          id: string
          is_completed: boolean
          task_date: string
          task_description: string
          updated_at: string
        }
        Insert: {
          assigned_user_id: string
          carried_forward_from?: string | null
          category: string
          client_id: string
          completed_at?: string | null
          created_at?: string
          created_by: string
          id?: string
          is_completed?: boolean
          task_date: string
          task_description: string
          updated_at?: string
        }
        Update: {
          assigned_user_id?: string
          carried_forward_from?: string | null
          category?: string
          client_id?: string
          completed_at?: string | null
          created_at?: string
          created_by?: string
          id?: string
          is_completed?: boolean
          task_date?: string
          task_description?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "daily_tasks_carried_forward_from_fkey"
            columns: ["carried_forward_from"]
            isOneToOne: false
            referencedRelation: "daily_tasks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "daily_tasks_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      ga4_daily_metrics: {
        Row: {
          avg_session_duration: number | null
          bounce_rate: number | null
          client_id: string
          created_at: string
          date: string
          id: string
          month: number
          new_users: number | null
          organic_sessions: number | null
          pageviews: number | null
          sessions: number | null
          updated_at: string
          users: number | null
          year: number
        }
        Insert: {
          avg_session_duration?: number | null
          bounce_rate?: number | null
          client_id: string
          created_at?: string
          date: string
          id?: string
          month: number
          new_users?: number | null
          organic_sessions?: number | null
          pageviews?: number | null
          sessions?: number | null
          updated_at?: string
          users?: number | null
          year: number
        }
        Update: {
          avg_session_duration?: number | null
          bounce_rate?: number | null
          client_id?: string
          created_at?: string
          date?: string
          id?: string
          month?: number
          new_users?: number | null
          organic_sessions?: number | null
          pageviews?: number | null
          sessions?: number | null
          updated_at?: string
          users?: number | null
          year?: number
        }
        Relationships: [
          {
            foreignKeyName: "ga4_daily_metrics_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      marketing_activities: {
        Row: {
          adroll: number
          client_id: string
          created_at: string
          date: string
          email_marketing: number
          fb_insta: number
          id: string
          linkedin_blogs: number
          month: number
          updated_at: string
          website: number
          whatsapp_blast: number
          year: number
          youtube: number
        }
        Insert: {
          adroll?: number
          client_id: string
          created_at?: string
          date: string
          email_marketing?: number
          fb_insta?: number
          id?: string
          linkedin_blogs?: number
          month: number
          updated_at?: string
          website?: number
          whatsapp_blast?: number
          year: number
          youtube?: number
        }
        Update: {
          adroll?: number
          client_id?: string
          created_at?: string
          date?: string
          email_marketing?: number
          fb_insta?: number
          id?: string
          linkedin_blogs?: number
          month?: number
          updated_at?: string
          website?: number
          whatsapp_blast?: number
          year?: number
          youtube?: number
        }
        Relationships: [
          {
            foreignKeyName: "marketing_activities_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      marketing_activity_entries: {
        Row: {
          activity_type_id: string
          client_id: string
          count: number
          created_at: string
          date: string
          id: string
          month: number
          updated_at: string
          year: number
        }
        Insert: {
          activity_type_id: string
          client_id: string
          count?: number
          created_at?: string
          date: string
          id?: string
          month: number
          updated_at?: string
          year: number
        }
        Update: {
          activity_type_id?: string
          client_id?: string
          count?: number
          created_at?: string
          date?: string
          id?: string
          month?: number
          updated_at?: string
          year?: number
        }
        Relationships: [
          {
            foreignKeyName: "marketing_activity_entries_activity_type_id_fkey"
            columns: ["activity_type_id"]
            isOneToOne: false
            referencedRelation: "activity_types"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "marketing_activity_entries_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      monthly_snapshots: {
        Row: {
          client_id: string
          created_at: string | null
          id: string
          month: number
          pdf_url: string
          snapshot_data: Json
          year: number
        }
        Insert: {
          client_id: string
          created_at?: string | null
          id?: string
          month: number
          pdf_url: string
          snapshot_data: Json
          year: number
        }
        Update: {
          client_id?: string
          created_at?: string | null
          id?: string
          month?: number
          pdf_url?: string
          snapshot_data?: Json
          year?: number
        }
        Relationships: [
          {
            foreignKeyName: "monthly_snapshots_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      pod_clients: {
        Row: {
          client_id: string
          created_at: string
          id: string
          pod_id: string
        }
        Insert: {
          client_id: string
          created_at?: string
          id?: string
          pod_id: string
        }
        Update: {
          client_id?: string
          created_at?: string
          id?: string
          pod_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "pod_clients_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pod_clients_pod_id_fkey"
            columns: ["pod_id"]
            isOneToOne: false
            referencedRelation: "pods"
            referencedColumns: ["id"]
          },
        ]
      }
      pod_member_client_exclusions: {
        Row: {
          client_id: string
          created_at: string
          id: string
          pod_id: string
          user_id: string
        }
        Insert: {
          client_id: string
          created_at?: string
          id?: string
          pod_id: string
          user_id: string
        }
        Update: {
          client_id?: string
          created_at?: string
          id?: string
          pod_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "pod_member_client_exclusions_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pod_member_client_exclusions_pod_id_fkey"
            columns: ["pod_id"]
            isOneToOne: false
            referencedRelation: "pods"
            referencedColumns: ["id"]
          },
        ]
      }
      pod_users: {
        Row: {
          created_at: string
          id: string
          pod_id: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          pod_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          pod_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "pod_users_pod_id_fkey"
            columns: ["pod_id"]
            isOneToOne: false
            referencedRelation: "pods"
            referencedColumns: ["id"]
          },
        ]
      }
      pods: {
        Row: {
          created_at: string
          description: string | null
          id: string
          manager_user_id: string | null
          name: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          description?: string | null
          id?: string
          manager_user_id?: string | null
          name: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          description?: string | null
          id?: string
          manager_user_id?: string | null
          name?: string
          updated_at?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          created_at: string | null
          email: string
          full_name: string | null
          id: string
          updated_at: string | null
        }
        Insert: {
          created_at?: string | null
          email: string
          full_name?: string | null
          id: string
          updated_at?: string | null
        }
        Update: {
          created_at?: string | null
          email?: string
          full_name?: string | null
          id?: string
          updated_at?: string | null
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          created_at: string | null
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Insert: {
          created_at?: string | null
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at?: string | null
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      weekly_meetings: {
        Row: {
          client_id: string
          cost_per_site_visit_actual: number | null
          cost_per_site_visit_target: number | null
          cpl_actual: number | null
          cpm: number | null
          created_at: string
          ctr_actual: number | null
          engagement_actual: number | null
          engagement_rate: number | null
          hold_rate_actual: number | null
          hook_rate_actual: number | null
          id: string
          leads_achieved: number | null
          leads_target: number | null
          month: number
          notes: string | null
          positive_leads_google: number | null
          positive_leads_meta: number | null
          quality_percent_actual: number | null
          scope_vs_deliverable_actual: number | null
          seo_overview: number | null
          site_visit_target: number | null
          site_visits_actual: number | null
          traffic_movement_actual: number | null
          updated_at: string
          week_end_date: string
          week_number: number
          week_start_date: string
          weekly_seo_rankings_actual: number | null
          year: number
        }
        Insert: {
          client_id: string
          cost_per_site_visit_actual?: number | null
          cost_per_site_visit_target?: number | null
          cpl_actual?: number | null
          cpm?: number | null
          created_at?: string
          ctr_actual?: number | null
          engagement_actual?: number | null
          engagement_rate?: number | null
          hold_rate_actual?: number | null
          hook_rate_actual?: number | null
          id?: string
          leads_achieved?: number | null
          leads_target?: number | null
          month: number
          notes?: string | null
          positive_leads_google?: number | null
          positive_leads_meta?: number | null
          quality_percent_actual?: number | null
          scope_vs_deliverable_actual?: number | null
          seo_overview?: number | null
          site_visit_target?: number | null
          site_visits_actual?: number | null
          traffic_movement_actual?: number | null
          updated_at?: string
          week_end_date: string
          week_number: number
          week_start_date: string
          weekly_seo_rankings_actual?: number | null
          year: number
        }
        Update: {
          client_id?: string
          cost_per_site_visit_actual?: number | null
          cost_per_site_visit_target?: number | null
          cpl_actual?: number | null
          cpm?: number | null
          created_at?: string
          ctr_actual?: number | null
          engagement_actual?: number | null
          engagement_rate?: number | null
          hold_rate_actual?: number | null
          hook_rate_actual?: number | null
          id?: string
          leads_achieved?: number | null
          leads_target?: number | null
          month?: number
          notes?: string | null
          positive_leads_google?: number | null
          positive_leads_meta?: number | null
          quality_percent_actual?: number | null
          scope_vs_deliverable_actual?: number | null
          seo_overview?: number | null
          site_visit_target?: number | null
          site_visits_actual?: number | null
          traffic_movement_actual?: number | null
          updated_at?: string
          week_end_date?: string
          week_number?: number
          week_start_date?: string
          weekly_seo_rankings_actual?: number | null
          year?: number
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      carry_forward_client_scopes: {
        Args: {
          p_client_id?: string | null
          p_month?: number | null
          p_year?: number | null
        }
        Returns: number
      }
      has_client_access: {
        Args: { _client_id: string; _user_id: string }
        Returns: boolean
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      is_admin: { Args: { _user_id: string }; Returns: boolean }
      is_pod_manager: {
        Args: { _pod_id: string; _user_id: string }
        Returns: boolean
      }
      is_pod_manager_of_client: {
        Args: { _client_id: string; _user_id: string }
        Returns: boolean
      }
    }
    Enums: {
      app_role:
        | "admin"
        | "team_lead"
        | "performance_team"
        | "account_manager"
        | "pod_manager"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      app_role: [
        "admin",
        "team_lead",
        "performance_team",
        "account_manager",
        "pod_manager",
      ],
    },
  },
} as const
