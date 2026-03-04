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
    PostgrestVersion: "14.1"
  }
  public: {
    Tables: {
      account_domain_subscriptions: {
        Row: {
          account_id: string
          created_at: string
          domain_id: string
          id: string
          partner_account_id: string
        }
        Insert: {
          account_id: string
          created_at?: string
          domain_id: string
          id?: string
          partner_account_id: string
        }
        Update: {
          account_id?: string
          created_at?: string
          domain_id?: string
          id?: string
          partner_account_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "account_domain_subscriptions_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "account_domain_subscriptions_domain_id_fkey"
            columns: ["domain_id"]
            isOneToOne: false
            referencedRelation: "domains"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "account_domain_subscriptions_partner_account_id_fkey"
            columns: ["partner_account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      account_members: {
        Row: {
          account_id: string
          created_at: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Insert: {
          account_id: string
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          account_id?: string
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "account_members_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      accounts: {
        Row: {
          created_at: string
          id: string
          is_partner: boolean
          name: string
          owner_id: string | null
          partner_status: Database["public"]["Enums"]["partner_status"] | null
          updated_at: string
        }
        Insert: {
          created_at?: string
          id?: string
          is_partner?: boolean
          name: string
          owner_id?: string | null
          partner_status?: Database["public"]["Enums"]["partner_status"] | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          is_partner?: boolean
          name?: string
          owner_id?: string | null
          partner_status?: Database["public"]["Enums"]["partner_status"] | null
          updated_at?: string
        }
        Relationships: []
      }
      agents: {
        Row: {
          created_at: string
          id: string
          prompt_id: string | null
          step_id: string
          system_prompt: string | null
          tools: string[] | null
          updated_at: string
        }
        Insert: {
          created_at?: string
          id?: string
          prompt_id?: string | null
          step_id: string
          system_prompt?: string | null
          tools?: string[] | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          prompt_id?: string | null
          step_id?: string
          system_prompt?: string | null
          tools?: string[] | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "agents_prompt_id_fkey"
            columns: ["prompt_id"]
            isOneToOne: false
            referencedRelation: "prompts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agents_step_id_fkey"
            columns: ["step_id"]
            isOneToOne: true
            referencedRelation: "steps"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_request_logs: {
        Row: {
          cost_credits: number
          created_at: string
          error_message: string | null
          id: string
          input_tokens: number
          model: string
          output_tokens: number
          response_time_ms: number | null
          session_id: string | null
          status: string
          step_id: string | null
          total_tokens: number | null
          user_id: string
        }
        Insert: {
          cost_credits?: number
          created_at?: string
          error_message?: string | null
          id?: string
          input_tokens?: number
          model?: string
          output_tokens?: number
          response_time_ms?: number | null
          session_id?: string | null
          status?: string
          step_id?: string | null
          total_tokens?: number | null
          user_id: string
        }
        Update: {
          cost_credits?: number
          created_at?: string
          error_message?: string | null
          id?: string
          input_tokens?: number
          model?: string
          output_tokens?: number
          response_time_ms?: number | null
          session_id?: string | null
          status?: string
          step_id?: string | null
          total_tokens?: number | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_request_logs_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "chat_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_request_logs_step_id_fkey"
            columns: ["step_id"]
            isOneToOne: false
            referencedRelation: "steps"
            referencedColumns: ["id"]
          },
        ]
      }
      artifact_ontologies: {
        Row: {
          artifact_id: string
          created_at: string
          id: string
          ontology_id: string
        }
        Insert: {
          artifact_id: string
          created_at?: string
          id?: string
          ontology_id: string
        }
        Update: {
          artifact_id?: string
          created_at?: string
          id?: string
          ontology_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "artifact_ontologies_artifact_id_fkey"
            columns: ["artifact_id"]
            isOneToOne: false
            referencedRelation: "artifacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "artifact_ontologies_ontology_id_fkey"
            columns: ["ontology_id"]
            isOneToOne: false
            referencedRelation: "ontologies"
            referencedColumns: ["id"]
          },
        ]
      }
      artifact_test_data: {
        Row: {
          artifact_id: string
          created_at: string
          id: string
          input_data: string
          ontology_id: string | null
          query: string
          result: string
          updated_at: string
        }
        Insert: {
          artifact_id: string
          created_at?: string
          id?: string
          input_data?: string
          ontology_id?: string | null
          query?: string
          result?: string
          updated_at?: string
        }
        Update: {
          artifact_id?: string
          created_at?: string
          id?: string
          input_data?: string
          ontology_id?: string | null
          query?: string
          result?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "artifact_test_data_artifact_id_fkey"
            columns: ["artifact_id"]
            isOneToOne: false
            referencedRelation: "artifacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "artifact_test_data_ontology_id_fkey"
            columns: ["ontology_id"]
            isOneToOne: false
            referencedRelation: "ontologies"
            referencedColumns: ["id"]
          },
        ]
      }
      artifacts: {
        Row: {
          created_at: string
          description: string | null
          domain_id: string
          id: string
          name: string
          tools_description: string | null
          updated_at: string
        }
        Insert: {
          created_at?: string
          description?: string | null
          domain_id: string
          id?: string
          name: string
          tools_description?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          description?: string | null
          domain_id?: string
          id?: string
          name?: string
          tools_description?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "artifacts_domain_id_fkey"
            columns: ["domain_id"]
            isOneToOne: false
            referencedRelation: "domains"
            referencedColumns: ["id"]
          },
        ]
      }
      chat_messages: {
        Row: {
          content: string
          created_at: string
          id: string
          role: Database["public"]["Enums"]["chat_role"]
          session_id: string
        }
        Insert: {
          content: string
          created_at?: string
          id?: string
          role: Database["public"]["Enums"]["chat_role"]
          session_id: string
        }
        Update: {
          content?: string
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["chat_role"]
          session_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "chat_messages_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "chat_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      chat_sessions: {
        Row: {
          created_at: string
          id: string
          rating: number | null
          rating_comment: string | null
          selected_output_artifact_id: string | null
          status: string
          step_id: string
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          rating?: number | null
          rating_comment?: string | null
          selected_output_artifact_id?: string | null
          status?: string
          step_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          rating?: number | null
          rating_comment?: string | null
          selected_output_artifact_id?: string | null
          status?: string
          step_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "chat_sessions_selected_output_artifact_id_fkey"
            columns: ["selected_output_artifact_id"]
            isOneToOne: false
            referencedRelation: "artifacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chat_sessions_step_id_fkey"
            columns: ["step_id"]
            isOneToOne: false
            referencedRelation: "steps"
            referencedColumns: ["id"]
          },
        ]
      }
      domain_tools: {
        Row: {
          config: Json | null
          created_at: string
          description: string | null
          domain_id: string
          id: string
          is_enabled: boolean
          name: string
          tool_type: string
          updated_at: string
        }
        Insert: {
          config?: Json | null
          created_at?: string
          description?: string | null
          domain_id: string
          id?: string
          is_enabled?: boolean
          name: string
          tool_type?: string
          updated_at?: string
        }
        Update: {
          config?: Json | null
          created_at?: string
          description?: string | null
          domain_id?: string
          id?: string
          is_enabled?: boolean
          name?: string
          tool_type?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "domain_tools_domain_id_fkey"
            columns: ["domain_id"]
            isOneToOne: false
            referencedRelation: "domains"
            referencedColumns: ["id"]
          },
        ]
      }
      domains: {
        Row: {
          account_id: string
          created_at: string
          description: string | null
          id: string
          name: string
          status: Database["public"]["Enums"]["domain_status"]
          updated_at: string
          workflow_example: string | null
        }
        Insert: {
          account_id: string
          created_at?: string
          description?: string | null
          id?: string
          name: string
          status?: Database["public"]["Enums"]["domain_status"]
          updated_at?: string
          workflow_example?: string | null
        }
        Update: {
          account_id?: string
          created_at?: string
          description?: string | null
          id?: string
          name?: string
          status?: Database["public"]["Enums"]["domain_status"]
          updated_at?: string
          workflow_example?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "domains_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      edges: {
        Row: {
          created_at: string
          id: string
          source_step_id: string
          target_step_id: string
          workflow_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          source_step_id: string
          target_step_id: string
          workflow_id: string
        }
        Update: {
          created_at?: string
          id?: string
          source_step_id?: string
          target_step_id?: string
          workflow_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "edges_source_step_id_fkey"
            columns: ["source_step_id"]
            isOneToOne: false
            referencedRelation: "steps"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "edges_target_step_id_fkey"
            columns: ["target_step_id"]
            isOneToOne: false
            referencedRelation: "steps"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "edges_workflow_id_fkey"
            columns: ["workflow_id"]
            isOneToOne: false
            referencedRelation: "workflows"
            referencedColumns: ["id"]
          },
        ]
      }
      model_pricing: {
        Row: {
          created_at: string
          currency: string
          display_name: string
          id: string
          input_price_per_million: number
          is_active: boolean
          model_id: string
          output_price_per_million: number
          updated_at: string
        }
        Insert: {
          created_at?: string
          currency?: string
          display_name: string
          id?: string
          input_price_per_million?: number
          is_active?: boolean
          model_id: string
          output_price_per_million?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          currency?: string
          display_name?: string
          id?: string
          input_price_per_million?: number
          is_active?: boolean
          model_id?: string
          output_price_per_million?: number
          updated_at?: string
        }
        Relationships: []
      }
      ontologies: {
        Row: {
          artifact_id: string | null
          concept_cloud: string[] | null
          created_at: string
          domain_id: string
          generated_at: string
          id: string
          name: string
          ontology_type: Database["public"]["Enums"]["ontology_type"]
          tool_type_id: string | null
          ttl_content: string | null
          updated_at: string
        }
        Insert: {
          artifact_id?: string | null
          concept_cloud?: string[] | null
          created_at?: string
          domain_id: string
          generated_at?: string
          id?: string
          name?: string
          ontology_type?: Database["public"]["Enums"]["ontology_type"]
          tool_type_id?: string | null
          ttl_content?: string | null
          updated_at?: string
        }
        Update: {
          artifact_id?: string | null
          concept_cloud?: string[] | null
          created_at?: string
          domain_id?: string
          generated_at?: string
          id?: string
          name?: string
          ontology_type?: Database["public"]["Enums"]["ontology_type"]
          tool_type_id?: string | null
          ttl_content?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "ontologies_artifact_id_fkey"
            columns: ["artifact_id"]
            isOneToOne: false
            referencedRelation: "artifacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ontologies_domain_id_fkey"
            columns: ["domain_id"]
            isOneToOne: false
            referencedRelation: "domains"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ontologies_tool_type_id_fkey"
            columns: ["tool_type_id"]
            isOneToOne: false
            referencedRelation: "tool_types"
            referencedColumns: ["id"]
          },
        ]
      }
      partner_profiles: {
        Row: {
          account_id: string
          created_at: string
          description: string | null
          id: string
          inn: string
          legal_name: string
          referral_code: string
          updated_at: string
        }
        Insert: {
          account_id: string
          created_at?: string
          description?: string | null
          id?: string
          inn: string
          legal_name: string
          referral_code: string
          updated_at?: string
        }
        Update: {
          account_id?: string
          created_at?: string
          description?: string | null
          id?: string
          inn?: string
          legal_name?: string
          referral_code?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "partner_profiles_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: true
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      pending_invites: {
        Row: {
          created_at: string
          email: string
          email_error: string | null
          email_sent: boolean
          id: string
          invited_by: string
          project_id: string
          role: string
        }
        Insert: {
          created_at?: string
          email: string
          email_error?: string | null
          email_sent?: boolean
          id?: string
          invited_by: string
          project_id: string
          role?: string
        }
        Update: {
          created_at?: string
          email?: string
          email_error?: string | null
          email_sent?: boolean
          id?: string
          invited_by?: string
          project_id?: string
          role?: string
        }
        Relationships: [
          {
            foreignKeyName: "pending_invites_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          avatar_url: string | null
          created_at: string
          display_name: string | null
          id: string
          updated_at: string
          user_id: string
        }
        Insert: {
          avatar_url?: string | null
          created_at?: string
          display_name?: string | null
          id?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          avatar_url?: string | null
          created_at?: string
          display_name?: string | null
          id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      project_members: {
        Row: {
          created_at: string
          id: string
          project_id: string
          role: string
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          project_id: string
          role?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          project_id?: string
          role?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_members_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      project_tools: {
        Row: {
          config: Json | null
          created_at: string
          description: string | null
          id: string
          is_enabled: boolean
          name: string
          project_id: string
          tool_type: string
          updated_at: string
        }
        Insert: {
          config?: Json | null
          created_at?: string
          description?: string | null
          id?: string
          is_enabled?: boolean
          name: string
          project_id: string
          tool_type?: string
          updated_at?: string
        }
        Update: {
          config?: Json | null
          created_at?: string
          description?: string | null
          id?: string
          is_enabled?: boolean
          name?: string
          project_id?: string
          tool_type?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_tools_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      projects: {
        Row: {
          created_at: string
          domain_id: string
          id: string
          is_published: boolean
          name: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          domain_id: string
          id?: string
          is_published?: boolean
          name: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          domain_id?: string
          id?: string
          is_published?: boolean
          name?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "projects_domain_id_fkey"
            columns: ["domain_id"]
            isOneToOne: false
            referencedRelation: "domains"
            referencedColumns: ["id"]
          },
        ]
      }
      prompts: {
        Row: {
          content: string
          created_at: string
          description: string | null
          id: string
          model: string
          name: string
          updated_at: string
        }
        Insert: {
          content: string
          created_at?: string
          description?: string | null
          id?: string
          model?: string
          name: string
          updated_at?: string
        }
        Update: {
          content?: string
          created_at?: string
          description?: string | null
          id?: string
          model?: string
          name?: string
          updated_at?: string
        }
        Relationships: []
      }
      stages: {
        Row: {
          color: Database["public"]["Enums"]["stage_color"]
          created_at: string
          id: string
          name: string
          sort_order: number
          workflow_id: string
        }
        Insert: {
          color?: Database["public"]["Enums"]["stage_color"]
          created_at?: string
          id?: string
          name: string
          sort_order?: number
          workflow_id: string
        }
        Update: {
          color?: Database["public"]["Enums"]["stage_color"]
          created_at?: string
          id?: string
          name?: string
          sort_order?: number
          workflow_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "stages_workflow_id_fkey"
            columns: ["workflow_id"]
            isOneToOne: false
            referencedRelation: "workflows"
            referencedColumns: ["id"]
          },
        ]
      }
      step_artifact_tools: {
        Row: {
          artifact_id: string
          created_at: string
          direction: string
          domain_tool_id: string
          id: string
          step_id: string
        }
        Insert: {
          artifact_id: string
          created_at?: string
          direction: string
          domain_tool_id: string
          id?: string
          step_id: string
        }
        Update: {
          artifact_id?: string
          created_at?: string
          direction?: string
          domain_tool_id?: string
          id?: string
          step_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "step_artifact_tools_artifact_id_fkey"
            columns: ["artifact_id"]
            isOneToOne: false
            referencedRelation: "artifacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "step_artifact_tools_domain_tool_id_fkey"
            columns: ["domain_tool_id"]
            isOneToOne: false
            referencedRelation: "domain_tools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "step_artifact_tools_step_id_fkey"
            columns: ["step_id"]
            isOneToOne: false
            referencedRelation: "steps"
            referencedColumns: ["id"]
          },
        ]
      }
      step_domain_ontologies: {
        Row: {
          created_at: string
          id: string
          ontology_id: string
          step_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          ontology_id: string
          step_id: string
        }
        Update: {
          created_at?: string
          id?: string
          ontology_id?: string
          step_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "step_domain_ontologies_ontology_id_fkey"
            columns: ["ontology_id"]
            isOneToOne: false
            referencedRelation: "ontologies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "step_domain_ontologies_step_id_fkey"
            columns: ["step_id"]
            isOneToOne: false
            referencedRelation: "steps"
            referencedColumns: ["id"]
          },
        ]
      }
      step_input_artifacts: {
        Row: {
          artifact_id: string
          id: string
          step_id: string
        }
        Insert: {
          artifact_id: string
          id?: string
          step_id: string
        }
        Update: {
          artifact_id?: string
          id?: string
          step_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "step_input_artifacts_artifact_id_fkey"
            columns: ["artifact_id"]
            isOneToOne: false
            referencedRelation: "artifacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "step_input_artifacts_step_id_fkey"
            columns: ["step_id"]
            isOneToOne: false
            referencedRelation: "steps"
            referencedColumns: ["id"]
          },
        ]
      }
      step_output_artifacts: {
        Row: {
          artifact_id: string
          id: string
          step_id: string
        }
        Insert: {
          artifact_id: string
          id?: string
          step_id: string
        }
        Update: {
          artifact_id?: string
          id?: string
          step_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "step_output_artifacts_artifact_id_fkey"
            columns: ["artifact_id"]
            isOneToOne: false
            referencedRelation: "artifacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "step_output_artifacts_step_id_fkey"
            columns: ["step_id"]
            isOneToOne: false
            referencedRelation: "steps"
            referencedColumns: ["id"]
          },
        ]
      }
      step_tools: {
        Row: {
          created_at: string
          domain_tool_id: string
          id: string
          is_enabled: boolean
          step_id: string
        }
        Insert: {
          created_at?: string
          domain_tool_id: string
          id?: string
          is_enabled?: boolean
          step_id: string
        }
        Update: {
          created_at?: string
          domain_tool_id?: string
          id?: string
          is_enabled?: boolean
          step_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "step_tools_domain_tool_id_fkey"
            columns: ["domain_tool_id"]
            isOneToOne: false
            referencedRelation: "domain_tools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "step_tools_step_id_fkey"
            columns: ["step_id"]
            isOneToOne: false
            referencedRelation: "steps"
            referencedColumns: ["id"]
          },
        ]
      }
      steps: {
        Row: {
          created_at: string
          id: string
          is_valid: boolean
          name: string
          position_x: number
          position_y: number
          sort_order: number
          stage_id: string | null
          updated_at: string
          workflow_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          is_valid?: boolean
          name: string
          position_x?: number
          position_y?: number
          sort_order?: number
          stage_id?: string | null
          updated_at?: string
          workflow_id: string
        }
        Update: {
          created_at?: string
          id?: string
          is_valid?: boolean
          name?: string
          position_x?: number
          position_y?: number
          sort_order?: number
          stage_id?: string | null
          updated_at?: string
          workflow_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "steps_stage_id_fkey"
            columns: ["stage_id"]
            isOneToOne: false
            referencedRelation: "stages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "steps_workflow_id_fkey"
            columns: ["workflow_id"]
            isOneToOne: false
            referencedRelation: "workflows"
            referencedColumns: ["id"]
          },
        ]
      }
      tool_types: {
        Row: {
          created_at: string
          description: string | null
          id: string
          name: string
          ontology_template: string | null
          updated_at: string
        }
        Insert: {
          created_at?: string
          description?: string | null
          id?: string
          name: string
          ontology_template?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          description?: string | null
          id?: string
          name?: string
          ontology_template?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      user_balances: {
        Row: {
          created_at: string
          id: string
          token_balance: number
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          token_balance?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          token_balance?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Insert: {
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      waitlist: {
        Row: {
          comment: string | null
          created_at: string
          email: string
          id: string
          registration_type: string
        }
        Insert: {
          comment?: string | null
          created_at?: string
          email: string
          id?: string
          registration_type: string
        }
        Update: {
          comment?: string | null
          created_at?: string
          email?: string
          id?: string
          registration_type?: string
        }
        Relationships: []
      }
      workflows: {
        Row: {
          created_at: string
          id: string
          name: string
          project_id: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          id?: string
          name: string
          project_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          project_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "workflows_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      add_step_to_stage: {
        Args: {
          _name: string
          _sort_order: number
          _stage_id: string
          _workflow_id: string
        }
        Returns: string
      }
      check_and_deduct_tokens: {
        Args: { _tokens_needed: number; _user_id: string }
        Returns: boolean
      }
      delete_step: { Args: { _step_id: string }; Returns: Json }
      find_user_by_email: {
        Args: { _email: string }
        Returns: {
          email: string
          user_id: string
        }[]
      }
      get_emails_by_user_ids: {
        Args: { _user_ids: string[] }
        Returns: {
          email: string
          user_id: string
        }[]
      }
      get_project_member_emails: {
        Args: { _project_id: string }
        Returns: {
          email: string
          user_id: string
        }[]
      }
      get_step_configuration: { Args: { _step_id: string }; Returns: Json }
      get_user_account_ids: { Args: { _user_id: string }; Returns: string[] }
      get_user_emails: {
        Args: never
        Returns: {
          email: string
          user_id: string
        }[]
      }
      get_workflow_editor_data: {
        Args: { _workflow_id: string }
        Returns: Json
      }
      get_workflow_step_artifacts: {
        Args: { _workflow_id: string }
        Returns: Json
      }
      get_workspace_data: { Args: { _user_id: string }; Returns: Json }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      is_account_member: {
        Args: { _account_id: string; _user_id: string }
        Returns: boolean
      }
      is_project_member: {
        Args: { _project_id: string; _user_id: string }
        Returns: boolean
      }
      reorder_steps: { Args: { _updates: Json }; Returns: Json }
      save_step_configuration:
        | {
            Args: {
              _input_artifact_ids: string[]
              _ontology_ids: string[]
              _output_artifact_id: string
              _step_id: string
              _tool_names: string[]
            }
            Returns: Json
          }
        | {
            Args: {
              _input_artifact_ids: string[]
              _ontology_ids: string[]
              _output_artifact_id: string
              _step_artifact_tools?: Json
              _step_id: string
              _step_tool_ids?: string[]
              _tool_names: string[]
            }
            Returns: Json
          }
    }
    Enums: {
      app_role: "admin" | "member" | "viewer"
      chat_role: "user" | "assistant" | "system"
      domain_status: "draft" | "published"
      ontology_type: "artifact" | "domain" | "tool"
      partner_status: "pending_profile" | "active"
      stage_color: "1" | "2" | "3" | "4"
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
      app_role: ["admin", "member", "viewer"],
      chat_role: ["user", "assistant", "system"],
      domain_status: ["draft", "published"],
      ontology_type: ["artifact", "domain", "tool"],
      partner_status: ["pending_profile", "active"],
      stage_color: ["1", "2", "3", "4"],
    },
  },
} as const
