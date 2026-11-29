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
    PostgrestVersion: "14.4"
  }
  public: {
    Tables: {
      ai_call_log: {
        Row: {
          created_at: string
          estimated_cost_usd: number | null
          function_name: string
          id: string
          input_tokens: number | null
          model: string
          output_tokens: number | null
        }
        Insert: {
          created_at?: string
          estimated_cost_usd?: number | null
          function_name: string
          id?: string
          input_tokens?: number | null
          model: string
          output_tokens?: number | null
        }
        Update: {
          created_at?: string
          estimated_cost_usd?: number | null
          function_name?: string
          id?: string
          input_tokens?: number | null
          model?: string
          output_tokens?: number | null
        }
        Relationships: []
      }
      ai_daily_budget: {
        Row: {
          call_count: number
          daily_limit_usd: number
          date: string
          total_cost_usd: number
          updated_at: string
        }
        Insert: {
          call_count?: number
          daily_limit_usd?: number
          date?: string
          total_cost_usd?: number
          updated_at?: string
        }
        Update: {
          call_count?: number
          daily_limit_usd?: number
          date?: string
          total_cost_usd?: number
          updated_at?: string
        }
        Relationships: []
      }
      ai_gateway_state: {
        Row: {
          error_type: string
          id: boolean
          message: string
          paused: boolean
          status: number
          updated_at: string
        }
        Insert: {
          error_type?: string
          id?: boolean
          message?: string
          paused?: boolean
          status?: number
          updated_at?: string
        }
        Update: {
          error_type?: string
          id?: boolean
          message?: string
          paused?: boolean
          status?: number
          updated_at?: string
        }
        Relationships: []
      }
      archiles_autonomy: {
        Row: {
          auto_delete_dead: boolean
          auto_publish_threshold: number
          auto_recategorize: boolean
          auto_source_add: boolean
          autonomy_level: number
          id: number
          updated_at: string
        }
        Insert: {
          auto_delete_dead?: boolean
          auto_publish_threshold?: number
          auto_recategorize?: boolean
          auto_source_add?: boolean
          autonomy_level?: number
          id?: number
          updated_at?: string
        }
        Update: {
          auto_delete_dead?: boolean
          auto_publish_threshold?: number
          auto_recategorize?: boolean
          auto_source_add?: boolean
          autonomy_level?: number
          id?: number
          updated_at?: string
        }
        Relationships: []
      }
      archiles_autonomy_log: {
        Row: {
          changed_by: string | null
          created_at: string
          id: string
          new_values: Json
          old_values: Json
        }
        Insert: {
          changed_by?: string | null
          created_at?: string
          id?: string
          new_values?: Json
          old_values?: Json
        }
        Update: {
          changed_by?: string | null
          created_at?: string
          id?: string
          new_values?: Json
          old_values?: Json
        }
        Relationships: []
      }
      archiles_chat_history: {
        Row: {
          admin_id: string
          created_at: string
          id: string
          message_content: string
          message_role: string
          tool_calls: Json | null
        }
        Insert: {
          admin_id: string
          created_at?: string
          id?: string
          message_content?: string
          message_role: string
          tool_calls?: Json | null
        }
        Update: {
          admin_id?: string
          created_at?: string
          id?: string
          message_content?: string
          message_role?: string
          tool_calls?: Json | null
        }
        Relationships: []
      }
      archiles_decisions: {
        Row: {
          admin_choice: Json | null
          admin_id: string | null
          archiles_choice: Json
          confidence: number
          created_at: string
          decision_type: string
          id: string
          job_id: string | null
          resolved_at: string | null
        }
        Insert: {
          admin_choice?: Json | null
          admin_id?: string | null
          archiles_choice: Json
          confidence: number
          created_at?: string
          decision_type: string
          id?: string
          job_id?: string | null
          resolved_at?: string | null
        }
        Update: {
          admin_choice?: Json | null
          admin_id?: string | null
          archiles_choice?: Json
          confidence?: number
          created_at?: string
          decision_type?: string
          id?: string
          job_id?: string | null
          resolved_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "archiles_decisions_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: false
            referencedRelation: "public_jobs"
            referencedColumns: ["id"]
          },
        ]
      }
      cached_matches: {
        Row: {
          category: string | null
          company_signal: string | null
          created_at: string
          id: string
          is_active: boolean
          is_seasonal: boolean | null
          job_country: string | null
          job_location: string | null
          job_salary: string | null
          job_title: string
          job_url: string
          preset_id: string | null
          reasons: Json
          score: number
          score_dimensions: Json
          scored_at: string
          source_portal: string | null
          user_id: string
          warnings: Json
        }
        Insert: {
          category?: string | null
          company_signal?: string | null
          created_at?: string
          id?: string
          is_active?: boolean
          is_seasonal?: boolean | null
          job_country?: string | null
          job_location?: string | null
          job_salary?: string | null
          job_title?: string
          job_url: string
          preset_id?: string | null
          reasons?: Json
          score?: number
          score_dimensions?: Json
          scored_at?: string
          source_portal?: string | null
          user_id: string
          warnings?: Json
        }
        Update: {
          category?: string | null
          company_signal?: string | null
          created_at?: string
          id?: string
          is_active?: boolean
          is_seasonal?: boolean | null
          job_country?: string | null
          job_location?: string | null
          job_salary?: string | null
          job_title?: string
          job_url?: string
          preset_id?: string | null
          reasons?: Json
          score?: number
          score_dimensions?: Json
          scored_at?: string
          source_portal?: string | null
          user_id?: string
          warnings?: Json
        }
        Relationships: []
      }
      chat_extractions: {
        Row: {
          confidence: string
          created_at: string
          extracted_data: Json
          id: string
          raw_message: string
          routed_to: string
          user_id: string
        }
        Insert: {
          confidence?: string
          created_at?: string
          extracted_data?: Json
          id?: string
          raw_message?: string
          routed_to?: string
          user_id: string
        }
        Update: {
          confidence?: string
          created_at?: string
          extracted_data?: Json
          id?: string
          raw_message?: string
          routed_to?: string
          user_id?: string
        }
        Relationships: []
      }
      cnb_fetch_state: {
        Row: {
          id: boolean
          last_error: string | null
          last_parsed_at: string | null
          request_id: number | null
          requested_at: string | null
        }
        Insert: {
          id?: boolean
          last_error?: string | null
          last_parsed_at?: string | null
          request_id?: number | null
          requested_at?: string | null
        }
        Update: {
          id?: boolean
          last_error?: string | null
          last_parsed_at?: string | null
          request_id?: number | null
          requested_at?: string | null
        }
        Relationships: []
      }
      companies: {
        Row: {
          approved_at: string | null
          approved_jobs_count: number
          contact_email: string | null
          country: string | null
          created_at: string
          description: string | null
          id: string
          instagram_url: string | null
          logo_url: string | null
          name: string
          registration_number: string | null
          rejection_note: string | null
          show_contact_email: boolean
          slug: string
          status: Database["public"]["Enums"]["company_status"]
          trust_level: Database["public"]["Enums"]["company_trust_level"]
          updated_at: string
          user_id: string | null
          website_url: string | null
        }
        Insert: {
          approved_at?: string | null
          approved_jobs_count?: number
          contact_email?: string | null
          country?: string | null
          created_at?: string
          description?: string | null
          id?: string
          instagram_url?: string | null
          logo_url?: string | null
          name: string
          registration_number?: string | null
          rejection_note?: string | null
          show_contact_email?: boolean
          slug: string
          status?: Database["public"]["Enums"]["company_status"]
          trust_level?: Database["public"]["Enums"]["company_trust_level"]
          updated_at?: string
          user_id?: string | null
          website_url?: string | null
        }
        Update: {
          approved_at?: string | null
          approved_jobs_count?: number
          contact_email?: string | null
          country?: string | null
          created_at?: string
          description?: string | null
          id?: string
          instagram_url?: string | null
          logo_url?: string | null
          name?: string
          registration_number?: string | null
          rejection_note?: string | null
          show_contact_email?: boolean
          slug?: string
          status?: Database["public"]["Enums"]["company_status"]
          trust_level?: Database["public"]["Enums"]["company_trust_level"]
          updated_at?: string
          user_id?: string | null
          website_url?: string | null
        }
        Relationships: []
      }
      country_context: {
        Row: {
          avg_salary_eur: number
          continent: string
          cost_of_living_index: number
          country_code: string
          country_name: string
          expat_friendliness: number
          languages_spoken: Json
          region: string
          updated_at: string
          work_visa_difficulty: string
        }
        Insert: {
          avg_salary_eur: number
          continent: string
          cost_of_living_index: number
          country_code: string
          country_name: string
          expat_friendliness: number
          languages_spoken?: Json
          region: string
          updated_at?: string
          work_visa_difficulty: string
        }
        Update: {
          avg_salary_eur?: number
          continent?: string
          cost_of_living_index?: number
          country_code?: string
          country_name?: string
          expat_friendliness?: number
          languages_spoken?: Json
          region?: string
          updated_at?: string
          work_visa_difficulty?: string
        }
        Relationships: []
      }
      display_categories: {
        Row: {
          color: string
          icon: string
          id: string
          label_cs: string
          label_en: string
          sort_order: number
        }
        Insert: {
          color: string
          icon: string
          id: string
          label_cs: string
          label_en: string
          sort_order: number
        }
        Update: {
          color?: string
          icon?: string
          id?: string
          label_cs?: string
          label_en?: string
          sort_order?: number
        }
        Relationships: []
      }
      employer_job_email_reveals: {
        Row: {
          company_id: string
          employer_job_id: string
          id: string
          revealed_at: string
          user_id: string
        }
        Insert: {
          company_id: string
          employer_job_id: string
          id?: string
          revealed_at?: string
          user_id: string
        }
        Update: {
          company_id?: string
          employer_job_id?: string
          id?: string
          revealed_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "employer_job_email_reveals_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employer_job_email_reveals_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "public_companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employer_job_email_reveals_employer_job_id_fkey"
            columns: ["employer_job_id"]
            isOneToOne: false
            referencedRelation: "employer_jobs"
            referencedColumns: ["id"]
          },
        ]
      }
      employer_jobs: {
        Row: {
          accommodation_cost: number | null
          accommodation_provided: boolean
          benefits: Json
          category: string | null
          city: string
          closed_at: string | null
          company_id: string
          completeness_score: number
          contact_email: string | null
          contact_options: string[]
          country: string
          created_at: string
          description: string | null
          duration: string
          experience: string | null
          expiry_date: string | null
          first_approved_at: string | null
          food_provided: boolean | null
          id: string
          is_reported_hidden: boolean
          job_type: string
          languages: Json
          public_job_id: string | null
          published_at: string | null
          rejection_note: string | null
          reports_count: number
          salary_amount: number
          salary_currency: string
          salary_period: string
          skill_class: Database["public"]["Enums"]["job_skill_class"] | null
          start_date: string | null
          start_immediately: boolean
          status: Database["public"]["Enums"]["employer_job_status"]
          title: string
          transport_provided: boolean | null
          updated_at: string
          working_hours: string | null
        }
        Insert: {
          accommodation_cost?: number | null
          accommodation_provided?: boolean
          benefits?: Json
          category?: string | null
          city: string
          closed_at?: string | null
          company_id: string
          completeness_score?: number
          contact_email?: string | null
          contact_options?: string[]
          country: string
          created_at?: string
          description?: string | null
          duration: string
          experience?: string | null
          expiry_date?: string | null
          first_approved_at?: string | null
          food_provided?: boolean | null
          id?: string
          is_reported_hidden?: boolean
          job_type: string
          languages?: Json
          public_job_id?: string | null
          published_at?: string | null
          rejection_note?: string | null
          reports_count?: number
          salary_amount: number
          salary_currency?: string
          salary_period?: string
          skill_class?: Database["public"]["Enums"]["job_skill_class"] | null
          start_date?: string | null
          start_immediately?: boolean
          status?: Database["public"]["Enums"]["employer_job_status"]
          title: string
          transport_provided?: boolean | null
          updated_at?: string
          working_hours?: string | null
        }
        Update: {
          accommodation_cost?: number | null
          accommodation_provided?: boolean
          benefits?: Json
          category?: string | null
          city?: string
          closed_at?: string | null
          company_id?: string
          completeness_score?: number
          contact_email?: string | null
          contact_options?: string[]
          country?: string
          created_at?: string
          description?: string | null
          duration?: string
          experience?: string | null
          expiry_date?: string | null
          first_approved_at?: string | null
          food_provided?: boolean | null
          id?: string
          is_reported_hidden?: boolean
          job_type?: string
          languages?: Json
          public_job_id?: string | null
          published_at?: string | null
          rejection_note?: string | null
          reports_count?: number
          salary_amount?: number
          salary_currency?: string
          salary_period?: string
          skill_class?: Database["public"]["Enums"]["job_skill_class"] | null
          start_date?: string | null
          start_immediately?: boolean
          status?: Database["public"]["Enums"]["employer_job_status"]
          title?: string
          transport_provided?: boolean | null
          updated_at?: string
          working_hours?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "employer_jobs_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employer_jobs_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "public_companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employer_jobs_public_job_id_fkey"
            columns: ["public_job_id"]
            isOneToOne: false
            referencedRelation: "public_jobs"
            referencedColumns: ["id"]
          },
        ]
      }
      employer_sources: {
        Row: {
          ats_config: Json
          ats_type: string
          company_name: string
          country: string | null
          created_at: string
          id: string
          is_active: boolean
          last_run_at: string | null
          sector: string | null
          updated_at: string
        }
        Insert: {
          ats_config?: Json
          ats_type: string
          company_name: string
          country?: string | null
          created_at?: string
          id?: string
          is_active?: boolean
          last_run_at?: string | null
          sector?: string | null
          updated_at?: string
        }
        Update: {
          ats_config?: Json
          ats_type?: string
          company_name?: string
          country?: string | null
          created_at?: string
          id?: string
          is_active?: boolean
          last_run_at?: string | null
          sector?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      exchange_rates: {
        Row: {
          currency: string
          czk_per_unit: number
          rate_date: string
          source: string
          updated_at: string
        }
        Insert: {
          currency: string
          czk_per_unit: number
          rate_date: string
          source?: string
          updated_at?: string
        }
        Update: {
          currency?: string
          czk_per_unit?: number
          rate_date?: string
          source?: string
          updated_at?: string
        }
        Relationships: []
      }
      ingest_logs: {
        Row: {
          created_at: string
          duration_ms: number | null
          error_message: string | null
          id: string
          jobs_added: number | null
          jobs_skipped: number | null
          source: string
          status: string
        }
        Insert: {
          created_at?: string
          duration_ms?: number | null
          error_message?: string | null
          id?: string
          jobs_added?: number | null
          jobs_skipped?: number | null
          source: string
          status: string
        }
        Update: {
          created_at?: string
          duration_ms?: number | null
          error_message?: string | null
          id?: string
          jobs_added?: number | null
          jobs_skipped?: number | null
          source?: string
          status?: string
        }
        Relationships: []
      }
      ingest_state: {
        Row: {
          last_run_at: string
          source: string
          updated_at: string
        }
        Insert: {
          last_run_at?: string
          source: string
          updated_at?: string
        }
        Update: {
          last_run_at?: string
          source?: string
          updated_at?: string
        }
        Relationships: []
      }
      job_applications: {
        Row: {
          applicant_email: string | null
          applicant_name: string | null
          applicant_user_id: string
          company_id: string
          created_at: string
          cv_id: string | null
          cv_snapshot: Json | null
          employer_job_id: string
          gdpr_consent_at: string
          id: string
          method: string
          note: string | null
          status: string
          updated_at: string
        }
        Insert: {
          applicant_email?: string | null
          applicant_name?: string | null
          applicant_user_id: string
          company_id: string
          created_at?: string
          cv_id?: string | null
          cv_snapshot?: Json | null
          employer_job_id: string
          gdpr_consent_at: string
          id?: string
          method: string
          note?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          applicant_email?: string | null
          applicant_name?: string | null
          applicant_user_id?: string
          company_id?: string
          created_at?: string
          cv_id?: string | null
          cv_snapshot?: Json | null
          employer_job_id?: string
          gdpr_consent_at?: string
          id?: string
          method?: string
          note?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "job_applications_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "job_applications_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "public_companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "job_applications_cv_id_fkey"
            columns: ["cv_id"]
            isOneToOne: false
            referencedRelation: "user_cvs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "job_applications_employer_job_id_fkey"
            columns: ["employer_job_id"]
            isOneToOne: false
            referencedRelation: "employer_jobs"
            referencedColumns: ["id"]
          },
        ]
      }
      job_matches: {
        Row: {
          clicked_at: string | null
          created_at: string
          id: string
          location: string | null
          score: number
          source_portal: string
          source_url: string
          title: string | null
          user_id: string
        }
        Insert: {
          clicked_at?: string | null
          created_at?: string
          id?: string
          location?: string | null
          score: number
          source_portal: string
          source_url: string
          title?: string | null
          user_id: string
        }
        Update: {
          clicked_at?: string | null
          created_at?: string
          id?: string
          location?: string | null
          score?: number
          source_portal?: string
          source_url?: string
          title?: string | null
          user_id?: string
        }
        Relationships: []
      }
      job_portals_catalog: {
        Row: {
          api_info: string | null
          avg_salary: string | null
          category: string
          country: string | null
          created_at: string
          housing_included: string | null
          id: string
          is_active: boolean
          job_categories: string | null
          languages: string | null
          name: string
          notes: string | null
          portal_type: string | null
          priority: number | null
          recommended_approach: string | null
          scraping_terms: string | null
          updated_at: string
          url: string
        }
        Insert: {
          api_info?: string | null
          avg_salary?: string | null
          category?: string
          country?: string | null
          created_at?: string
          housing_included?: string | null
          id?: string
          is_active?: boolean
          job_categories?: string | null
          languages?: string | null
          name: string
          notes?: string | null
          portal_type?: string | null
          priority?: number | null
          recommended_approach?: string | null
          scraping_terms?: string | null
          updated_at?: string
          url: string
        }
        Update: {
          api_info?: string | null
          avg_salary?: string | null
          category?: string
          country?: string | null
          created_at?: string
          housing_included?: string | null
          id?: string
          is_active?: boolean
          job_categories?: string | null
          languages?: string | null
          name?: string
          notes?: string | null
          portal_type?: string | null
          priority?: number | null
          recommended_approach?: string | null
          scraping_terms?: string | null
          updated_at?: string
          url?: string
        }
        Relationships: []
      }
      job_preferences: {
        Row: {
          category: string
          created_at: string
          id: string
          job_id: string
          notes: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          category: string
          created_at?: string
          id?: string
          job_id: string
          notes?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          category?: string
          created_at?: string
          id?: string
          job_id?: string
          notes?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      job_reports: {
        Row: {
          created_at: string
          details: string | null
          employer_job_id: string | null
          id: string
          job_id: string
          reason: string
          user_id: string
        }
        Insert: {
          created_at?: string
          details?: string | null
          employer_job_id?: string | null
          id?: string
          job_id: string
          reason: string
          user_id: string
        }
        Update: {
          created_at?: string
          details?: string | null
          employer_job_id?: string | null
          id?: string
          job_id?: string
          reason?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "job_reports_employer_job_id_fkey"
            columns: ["employer_job_id"]
            isOneToOne: false
            referencedRelation: "employer_jobs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "job_reports_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: false
            referencedRelation: "public_jobs"
            referencedColumns: ["id"]
          },
        ]
      }
      job_snapshots: {
        Row: {
          company: string | null
          country: string | null
          created_at: string
          currency: string | null
          description: string | null
          id: string
          is_original_available: boolean | null
          job_type: string | null
          location: string | null
          original_job_id: string
          raw_data: Json | null
          salary_max: number | null
          salary_min: number | null
          source: string | null
          title: string
          updated_at: string
          url: string | null
          user_id: string
        }
        Insert: {
          company?: string | null
          country?: string | null
          created_at?: string
          currency?: string | null
          description?: string | null
          id?: string
          is_original_available?: boolean | null
          job_type?: string | null
          location?: string | null
          original_job_id: string
          raw_data?: Json | null
          salary_max?: number | null
          salary_min?: number | null
          source?: string | null
          title: string
          updated_at?: string
          url?: string | null
          user_id: string
        }
        Update: {
          company?: string | null
          country?: string | null
          created_at?: string
          currency?: string | null
          description?: string | null
          id?: string
          is_original_available?: boolean | null
          job_type?: string | null
          location?: string | null
          original_job_id?: string
          raw_data?: Json | null
          salary_max?: number | null
          salary_min?: number | null
          source?: string | null
          title?: string
          updated_at?: string
          url?: string | null
          user_id?: string
        }
        Relationships: []
      }
      job_sources: {
        Row: {
          config: Json
          country: string | null
          created_at: string
          id: string
          is_active: boolean
          jobs_added_total: number
          last_error: string | null
          last_run_at: string | null
          last_run_status: string | null
          name: string
          sector: string | null
          source_type: string
          tier: number
          updated_at: string
        }
        Insert: {
          config?: Json
          country?: string | null
          created_at?: string
          id?: string
          is_active?: boolean
          jobs_added_total?: number
          last_error?: string | null
          last_run_at?: string | null
          last_run_status?: string | null
          name: string
          sector?: string | null
          source_type: string
          tier?: number
          updated_at?: string
        }
        Update: {
          config?: Json
          country?: string | null
          created_at?: string
          id?: string
          is_active?: boolean
          jobs_added_total?: number
          last_error?: string | null
          last_run_at?: string | null
          last_run_status?: string | null
          name?: string
          sector?: string | null
          source_type?: string
          tier?: number
          updated_at?: string
        }
        Relationships: []
      }
      job_views: {
        Row: {
          created_at: string
          id: string
          job_url: string
          user_id: string
          view_date: string
        }
        Insert: {
          created_at?: string
          id?: string
          job_url: string
          user_id: string
          view_date?: string
        }
        Update: {
          created_at?: string
          id?: string
          job_url?: string
          user_id?: string
          view_date?: string
        }
        Relationships: []
      }
      leslie_chat_history: {
        Row: {
          conversation_id: string
          created_at: string
          id: string
          message_content: string
          message_role: string
          metadata: Json
          preset_id: string | null
          user_id: string
        }
        Insert: {
          conversation_id: string
          created_at?: string
          id?: string
          message_content: string
          message_role: string
          metadata?: Json
          preset_id?: string | null
          user_id: string
        }
        Update: {
          conversation_id?: string
          created_at?: string
          id?: string
          message_content?: string
          message_role?: string
          metadata?: Json
          preset_id?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "leslie_chat_history_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "leslie_conversations"
            referencedColumns: ["id"]
          },
        ]
      }
      leslie_conversations: {
        Row: {
          created_at: string
          deleted_at: string | null
          id: string
          last_message_at: string
          title: string | null
          user_id: string
        }
        Insert: {
          created_at?: string
          deleted_at?: string | null
          id?: string
          last_message_at?: string
          title?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          deleted_at?: string | null
          id?: string
          last_message_at?: string
          title?: string | null
          user_id?: string
        }
        Relationships: []
      }
      leslie_stats_snapshot: {
        Row: {
          countries: number
          employers: number
          fully_enriched: number
          id: boolean
          jobs_today: number
          total_active_jobs: number
          updated_at: string
        }
        Insert: {
          countries: number
          employers: number
          fully_enriched: number
          id?: boolean
          jobs_today: number
          total_active_jobs: number
          updated_at: string
        }
        Update: {
          countries?: number
          employers?: number
          fully_enriched?: number
          id?: boolean
          jobs_today?: number
          total_active_jobs?: number
          updated_at?: string
        }
        Relationships: []
      }
      liveness_runs: {
        Row: {
          batch_size: number | null
          by_source: Json
          checked: number
          deactivated: number
          duration_ms: number | null
          id: string
          inconclusive: number
          note: string | null
          started_at: string
        }
        Insert: {
          batch_size?: number | null
          by_source?: Json
          checked?: number
          deactivated?: number
          duration_ms?: number | null
          id?: string
          inconclusive?: number
          note?: string | null
          started_at?: string
        }
        Update: {
          batch_size?: number | null
          by_source?: Json
          checked?: number
          deactivated?: number
          duration_ms?: number | null
          id?: string
          inconclusive?: number
          note?: string | null
          started_at?: string
        }
        Relationships: []
      }
      liveness_source_backoff: {
        Row: {
          backoff_until: string | null
          consecutive_429: number
          delay_ms: number
          source_portal: string
          updated_at: string
        }
        Insert: {
          backoff_until?: string | null
          consecutive_429?: number
          delay_ms?: number
          source_portal: string
          updated_at?: string
        }
        Update: {
          backoff_until?: string | null
          consecutive_429?: number
          delay_ms?: number
          source_portal?: string
          updated_at?: string
        }
        Relationships: []
      }
      liveness_state: {
        Row: {
          batch_size: number
          id: number
          lease_until: string | null
          updated_at: string
        }
        Insert: {
          batch_size?: number
          id?: number
          lease_until?: string | null
          updated_at?: string
        }
        Update: {
          batch_size?: number
          id?: number
          lease_until?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      minimum_wages: {
        Row: {
          country: string
          country_code: string
          created_at: string
          currency: string
          hourly_amount: number
          id: string
          label: string
          notes: string | null
          sector: string
          source_url: string
          updated_at: string
          valid_from: string
          year: number
        }
        Insert: {
          country: string
          country_code: string
          created_at?: string
          currency: string
          hourly_amount: number
          id?: string
          label?: string
          notes?: string | null
          sector?: string
          source_url: string
          updated_at?: string
          valid_from: string
          year: number
        }
        Update: {
          country?: string
          country_code?: string
          created_at?: string
          currency?: string
          hourly_amount?: number
          id?: string
          label?: string
          notes?: string | null
          sector?: string
          source_url?: string
          updated_at?: string
          valid_from?: string
          year?: number
        }
        Relationships: []
      }
      profiles: {
        Row: {
          age: number | null
          avatar_json: Json
          certifications: Json
          country: string
          country_of_origin: string | null
          created_at: string
          cultural_context: Json
          current_residence: string | null
          date_of_birth: string | null
          dimensions: Json
          experience_level: string
          full_name: string
          gender: string | null
          has_completed_onboarding: boolean
          id: string
          languages: Json
          needs_rescore: boolean
          personality: string | null
          preferences_updated_at: string | null
          profession: string
          professions: Json
          residence_since: string | null
          skills: Json
          updated_at: string
          user_id: string
          work_experience: string
        }
        Insert: {
          age?: number | null
          avatar_json?: Json
          certifications?: Json
          country?: string
          country_of_origin?: string | null
          created_at?: string
          cultural_context?: Json
          current_residence?: string | null
          date_of_birth?: string | null
          dimensions?: Json
          experience_level?: string
          full_name?: string
          gender?: string | null
          has_completed_onboarding?: boolean
          id?: string
          languages?: Json
          needs_rescore?: boolean
          personality?: string | null
          preferences_updated_at?: string | null
          profession?: string
          professions?: Json
          residence_since?: string | null
          skills?: Json
          updated_at?: string
          user_id: string
          work_experience?: string
        }
        Update: {
          age?: number | null
          avatar_json?: Json
          certifications?: Json
          country?: string
          country_of_origin?: string | null
          created_at?: string
          cultural_context?: Json
          current_residence?: string | null
          date_of_birth?: string | null
          dimensions?: Json
          experience_level?: string
          full_name?: string
          gender?: string | null
          has_completed_onboarding?: boolean
          id?: string
          languages?: Json
          needs_rescore?: boolean
          personality?: string | null
          preferences_updated_at?: string | null
          profession?: string
          professions?: Json
          residence_since?: string | null
          skills?: Json
          updated_at?: string
          user_id?: string
          work_experience?: string
        }
        Relationships: []
      }
      public_jobs: {
        Row: {
          accommodation: string | null
          additional_locations: Json
          archiles_confidence: number
          archiles_notes: string | null
          beginner_friendly: boolean
          benefits: Json
          category: string | null
          company: string | null
          company_id: string | null
          country: string | null
          created_at: string
          currency: string | null
          data_completeness: string
          deactivated_at: string | null
          deactivation_reason: string | null
          description: string | null
          display_category: string
          english_ok: boolean
          enriched_at: string | null
          enrichment_version: number
          expat_openness: string
          external_id: string | null
          fetched_at: string
          foreigner_friendly: boolean | null
          foreigner_signals: Json | null
          id: string
          is_active: boolean
          is_seasonal: boolean | null
          job_type: string | null
          language_requirements: Json
          last_liveness_check: string | null
          location: string | null
          needs_review: boolean
          positions_available: number
          posted_at: string | null
          quick_facts_at: string | null
          raw_data: Json | null
          region: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          salary: string | null
          salary_estimated_eur: number | null
          salary_is_estimated: boolean
          salary_max: number | null
          salary_min: number | null
          salary_normalized_eur: number | null
          season_kind: string | null
          season_years: string | null
          skill_class: Database["public"]["Enums"]["job_skill_class"] | null
          skill_level: string
          source_id: string | null
          source_portal: string
          starts_immediately: boolean
          summary_cs: string | null
          title: string
          title_cs: string | null
          trust_score: number
          trust_signals: Json
          updated_at: string
          url: string
          view_count: number
        }
        Insert: {
          accommodation?: string | null
          additional_locations?: Json
          archiles_confidence?: number
          archiles_notes?: string | null
          beginner_friendly?: boolean
          benefits?: Json
          category?: string | null
          company?: string | null
          company_id?: string | null
          country?: string | null
          created_at?: string
          currency?: string | null
          data_completeness?: string
          deactivated_at?: string | null
          deactivation_reason?: string | null
          description?: string | null
          display_category?: string
          english_ok?: boolean
          enriched_at?: string | null
          enrichment_version?: number
          expat_openness?: string
          external_id?: string | null
          fetched_at?: string
          foreigner_friendly?: boolean | null
          foreigner_signals?: Json | null
          id?: string
          is_active?: boolean
          is_seasonal?: boolean | null
          job_type?: string | null
          language_requirements?: Json
          last_liveness_check?: string | null
          location?: string | null
          needs_review?: boolean
          positions_available?: number
          posted_at?: string | null
          quick_facts_at?: string | null
          raw_data?: Json | null
          region?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          salary?: string | null
          salary_estimated_eur?: number | null
          salary_is_estimated?: boolean
          salary_max?: number | null
          salary_min?: number | null
          salary_normalized_eur?: number | null
          season_kind?: string | null
          season_years?: string | null
          skill_class?: Database["public"]["Enums"]["job_skill_class"] | null
          skill_level?: string
          source_id?: string | null
          source_portal: string
          starts_immediately?: boolean
          summary_cs?: string | null
          title: string
          title_cs?: string | null
          trust_score?: number
          trust_signals?: Json
          updated_at?: string
          url: string
          view_count?: number
        }
        Update: {
          accommodation?: string | null
          additional_locations?: Json
          archiles_confidence?: number
          archiles_notes?: string | null
          beginner_friendly?: boolean
          benefits?: Json
          category?: string | null
          company?: string | null
          company_id?: string | null
          country?: string | null
          created_at?: string
          currency?: string | null
          data_completeness?: string
          deactivated_at?: string | null
          deactivation_reason?: string | null
          description?: string | null
          display_category?: string
          english_ok?: boolean
          enriched_at?: string | null
          enrichment_version?: number
          expat_openness?: string
          external_id?: string | null
          fetched_at?: string
          foreigner_friendly?: boolean | null
          foreigner_signals?: Json | null
          id?: string
          is_active?: boolean
          is_seasonal?: boolean | null
          job_type?: string | null
          language_requirements?: Json
          last_liveness_check?: string | null
          location?: string | null
          needs_review?: boolean
          positions_available?: number
          posted_at?: string | null
          quick_facts_at?: string | null
          raw_data?: Json | null
          region?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          salary?: string | null
          salary_estimated_eur?: number | null
          salary_is_estimated?: boolean
          salary_max?: number | null
          salary_min?: number | null
          salary_normalized_eur?: number | null
          season_kind?: string | null
          season_years?: string | null
          skill_class?: Database["public"]["Enums"]["job_skill_class"] | null
          skill_level?: string
          source_id?: string | null
          source_portal?: string
          starts_immediately?: boolean
          summary_cs?: string | null
          title?: string
          title_cs?: string | null
          trust_score?: number
          trust_signals?: Json
          updated_at?: string
          url?: string
          view_count?: number
        }
        Relationships: [
          {
            foreignKeyName: "public_jobs_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "public_jobs_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "public_companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "public_jobs_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "job_sources"
            referencedColumns: ["id"]
          },
        ]
      }
      subscriptions: {
        Row: {
          cancel_at_period_end: boolean | null
          created_at: string | null
          current_period_end: string | null
          current_period_start: string | null
          environment: string
          id: string
          paddle_customer_id: string
          paddle_subscription_id: string
          price_id: string
          product_id: string
          status: string
          updated_at: string | null
          user_id: string
        }
        Insert: {
          cancel_at_period_end?: boolean | null
          created_at?: string | null
          current_period_end?: string | null
          current_period_start?: string | null
          environment?: string
          id?: string
          paddle_customer_id: string
          paddle_subscription_id: string
          price_id: string
          product_id: string
          status?: string
          updated_at?: string | null
          user_id: string
        }
        Update: {
          cancel_at_period_end?: boolean | null
          created_at?: string | null
          current_period_end?: string | null
          current_period_start?: string | null
          environment?: string
          id?: string
          paddle_customer_id?: string
          paddle_subscription_id?: string
          price_id?: string
          product_id?: string
          status?: string
          updated_at?: string | null
          user_id?: string
        }
        Relationships: []
      }
      user_access: {
        Row: {
          cover_letter_month_reset: string
          cover_letters_used_this_month: number
          created_at: string
          daily_view_limit: number
          free_unlocks_available: number
          free_unlocks_used: number
          id: string
          is_premium: boolean
          jobs_viewed_today: number
          last_reset_date: string
          premium_since: string | null
          profile_nudge_dismissed_at: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          cover_letter_month_reset?: string
          cover_letters_used_this_month?: number
          created_at?: string
          daily_view_limit?: number
          free_unlocks_available?: number
          free_unlocks_used?: number
          id?: string
          is_premium?: boolean
          jobs_viewed_today?: number
          last_reset_date?: string
          premium_since?: string | null
          profile_nudge_dismissed_at?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          cover_letter_month_reset?: string
          cover_letters_used_this_month?: number
          created_at?: string
          daily_view_limit?: number
          free_unlocks_available?: number
          free_unlocks_used?: number
          id?: string
          is_premium?: boolean
          jobs_viewed_today?: number
          last_reset_date?: string
          premium_since?: string | null
          profile_nudge_dismissed_at?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      user_cover_letters: {
        Row: {
          company: string | null
          content: string
          created_at: string
          id: string
          job_id: string | null
          job_title: string
          language: string
          location: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          company?: string | null
          content: string
          created_at?: string
          id?: string
          job_id?: string | null
          job_title: string
          language?: string
          location?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          company?: string | null
          content?: string
          created_at?: string
          id?: string
          job_id?: string | null
          job_title?: string
          language?: string
          location?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      user_cvs: {
        Row: {
          certifications: Json
          created_at: string
          education: Json
          email: string | null
          full_name: string | null
          headline: string | null
          id: string
          languages: Json
          location: string | null
          phone: string | null
          skills: Json
          summary: string | null
          template: string
          title: string
          updated_at: string
          user_id: string
          work_experience: Json
        }
        Insert: {
          certifications?: Json
          created_at?: string
          education?: Json
          email?: string | null
          full_name?: string | null
          headline?: string | null
          id?: string
          languages?: Json
          location?: string | null
          phone?: string | null
          skills?: Json
          summary?: string | null
          template?: string
          title?: string
          updated_at?: string
          user_id: string
          work_experience?: Json
        }
        Update: {
          certifications?: Json
          created_at?: string
          education?: Json
          email?: string | null
          full_name?: string | null
          headline?: string | null
          id?: string
          languages?: Json
          location?: string | null
          phone?: string | null
          skills?: Json
          summary?: string | null
          template?: string
          title?: string
          updated_at?: string
          user_id?: string
          work_experience?: Json
        }
        Relationships: []
      }
      user_job_interactions: {
        Row: {
          action_type: string
          created_at: string
          id: string
          job_id: string
          metadata: Json | null
          time_spent: number | null
          user_id: string
        }
        Insert: {
          action_type: string
          created_at?: string
          id?: string
          job_id: string
          metadata?: Json | null
          time_spent?: number | null
          user_id: string
        }
        Update: {
          action_type?: string
          created_at?: string
          id?: string
          job_id?: string
          metadata?: Json | null
          time_spent?: number | null
          user_id?: string
        }
        Relationships: []
      }
      user_preference_profile: {
        Row: {
          conflicts: Json | null
          created_at: string
          environment_confidence: number | null
          isolation_confidence: number | null
          isolation_preference: number | null
          job_type_confidence: number | null
          last_computed_at: string | null
          muted: Json
          overrides: Json
          patterns: Json | null
          preferred_environment: string | null
          preferred_job_type: string | null
          preferred_salary_max: number | null
          preferred_salary_min: number | null
          preferred_shift_type: string | null
          salary_confidence: number | null
          shift_confidence: number | null
          stress_confidence: number | null
          stress_tolerance: number | null
          updated_at: string
          user_corrections: Json
          user_id: string
        }
        Insert: {
          conflicts?: Json | null
          created_at?: string
          environment_confidence?: number | null
          isolation_confidence?: number | null
          isolation_preference?: number | null
          job_type_confidence?: number | null
          last_computed_at?: string | null
          muted?: Json
          overrides?: Json
          patterns?: Json | null
          preferred_environment?: string | null
          preferred_job_type?: string | null
          preferred_salary_max?: number | null
          preferred_salary_min?: number | null
          preferred_shift_type?: string | null
          salary_confidence?: number | null
          shift_confidence?: number | null
          stress_confidence?: number | null
          stress_tolerance?: number | null
          updated_at?: string
          user_corrections?: Json
          user_id: string
        }
        Update: {
          conflicts?: Json | null
          created_at?: string
          environment_confidence?: number | null
          isolation_confidence?: number | null
          isolation_preference?: number | null
          job_type_confidence?: number | null
          last_computed_at?: string | null
          muted?: Json
          overrides?: Json
          patterns?: Json | null
          preferred_environment?: string | null
          preferred_job_type?: string | null
          preferred_salary_max?: number | null
          preferred_salary_min?: number | null
          preferred_shift_type?: string | null
          salary_confidence?: number | null
          shift_confidence?: number | null
          stress_confidence?: number | null
          stress_tolerance?: number | null
          updated_at?: string
          user_corrections?: Json
          user_id?: string
        }
        Relationships: []
      }
      user_presets: {
        Row: {
          active: boolean
          archived_at: string | null
          created_at: string
          description: string | null
          desired_bonuses: Json
          duration_preference: string | null
          housing_preference: boolean
          id: string
          language_requirements: Json
          last_used_at: string | null
          learning_data: Json
          match_weights: Json
          name: string
          preferred_countries: Json
          preferred_job_type: string
          salary_max: number
          salary_min: number
          seasonal_preference: string | null
          skill_level: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          active?: boolean
          archived_at?: string | null
          created_at?: string
          description?: string | null
          desired_bonuses?: Json
          duration_preference?: string | null
          housing_preference?: boolean
          id?: string
          language_requirements?: Json
          last_used_at?: string | null
          learning_data?: Json
          match_weights?: Json
          name?: string
          preferred_countries?: Json
          preferred_job_type?: string
          salary_max?: number
          salary_min?: number
          seasonal_preference?: string | null
          skill_level?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          active?: boolean
          archived_at?: string | null
          created_at?: string
          description?: string | null
          desired_bonuses?: Json
          duration_preference?: string | null
          housing_preference?: boolean
          id?: string
          language_requirements?: Json
          last_used_at?: string | null
          learning_data?: Json
          match_weights?: Json
          name?: string
          preferred_countries?: Json
          preferred_job_type?: string
          salary_max?: number
          salary_min?: number
          seasonal_preference?: string | null
          skill_level?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          created_at: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      leslie_stats: {
        Row: {
          active_companies: number | null
          active_sources: number | null
          computed_at: string | null
          countries_covered: number | null
          jobs_this_week: number | null
          jobs_today: number | null
          last_ingest_run: string | null
          last_job_added: string | null
          quality_active_jobs: number | null
          quality_total_positions: number | null
          total_active_jobs: number | null
          total_positions: number | null
        }
        Relationships: []
      }
      leslie_stats_by_category: {
        Row: {
          category_id: string | null
          color: string | null
          company_count: number | null
          country_count: number | null
          icon: string | null
          job_count: number | null
          label_cs: string | null
          position_count: number | null
          sort_order: number | null
        }
        Relationships: []
      }
      leslie_stats_by_country: {
        Row: {
          category_count: number | null
          company_count: number | null
          continent: string | null
          country: string | null
          country_code: string | null
          job_count: number | null
          position_count: number | null
          region: string | null
        }
        Relationships: []
      }
      public_companies: {
        Row: {
          contact_email: string | null
          country: string | null
          description: string | null
          id: string | null
          instagram_url: string | null
          logo_url: string | null
          name: string | null
          slug: string | null
          trust_level: Database["public"]["Enums"]["company_trust_level"] | null
          website_url: string | null
        }
        Insert: {
          contact_email?: never
          country?: string | null
          description?: string | null
          id?: string | null
          instagram_url?: string | null
          logo_url?: string | null
          name?: string | null
          slug?: string | null
          trust_level?:
            | Database["public"]["Enums"]["company_trust_level"]
            | null
          website_url?: string | null
        }
        Update: {
          contact_email?: never
          country?: string | null
          description?: string | null
          id?: string | null
          instagram_url?: string | null
          logo_url?: string | null
          name?: string | null
          slug?: string | null
          trust_level?:
            | Database["public"]["Enums"]["company_trust_level"]
            | null
          website_url?: string | null
        }
        Relationships: []
      }
    }
    Functions: {
      ai_budget_increment: { Args: { _cost: number }; Returns: undefined }
      ai_budget_remaining_today: { Args: never; Returns: number }
      backfill_job_quick_facts: { Args: { _limit: number }; Returns: number }
      cleanup_old_job_applications: { Args: never; Returns: number }
      cnb_request_rates: { Args: never; Returns: number }
      cnb_store_rates: { Args: never; Returns: number }
      compute_cultural_context: {
        Args: { origin: string; residence: string; since: string }
        Returns: Json
      }
      deactivate_employer_public_job: {
        Args: { _public_job_id: string; _reason: string }
        Returns: undefined
      }
      employer_job_completeness: {
        Args: { j: Database["public"]["Tables"]["employer_jobs"]["Row"] }
        Returns: number
      }
      expire_employer_jobs: { Args: never; Returns: number }
      get_employer_job_contact_email: {
        Args: { p_job_id: string }
        Returns: string
      }
      get_public_jobs_count: { Args: never; Returns: number }
      has_active_subscription: {
        Args: { check_env?: string; user_uuid: string }
        Returns: boolean
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      is_privileged_writer: { Args: never; Returns: boolean }
      job_quick_facts: {
        Args: {
          _desc: string
          _fs: Json
          _ref: string
          _seasonal: boolean
          _skill: string
          _title: string
        }
        Returns: Json
      }
      liveness_acquire_lease: { Args: { _seconds: number }; Returns: number }
      map_display_category: { Args: { _cat: string }; Returns: string }
      owns_company: { Args: { _company_id: string }; Returns: boolean }
      refresh_leslie_stats: { Args: never; Returns: undefined }
      register_job_view: { Args: { p_job_url: string }; Returns: number }
      set_ingest_cron_secret: { Args: { _value: string }; Returns: undefined }
      sync_employer_public_job: {
        Args: { j: Database["public"]["Tables"]["employer_jobs"]["Row"] }
        Returns: string
      }
      verify_ingest_cron_secret: {
        Args: { _provided: string }
        Returns: boolean
      }
    }
    Enums: {
      app_role: "admin" | "moderator" | "user" | "employer"
      company_status: "draft" | "active" | "suspended"
      company_trust_level: "new" | "verified" | "gold"
      employer_job_status:
        | "draft"
        | "pending_review"
        | "published"
        | "closed"
        | "expired"
      job_skill_class: "manual" | "skilled" | "management" | "unknown"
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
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
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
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
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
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
      app_role: ["admin", "moderator", "user", "employer"],
      company_status: ["draft", "active", "suspended"],
      company_trust_level: ["new", "verified", "gold"],
      employer_job_status: [
        "draft",
        "pending_review",
        "published",
        "closed",
        "expired",
      ],
      job_skill_class: ["manual", "skilled", "management", "unknown"],
    },
  },
} as const
