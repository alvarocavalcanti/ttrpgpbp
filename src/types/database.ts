export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  graphql_public: {
    Tables: {
      [_ in never]: never
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      graphql: {
        Args: {
          extensions?: Json
          operationName?: string
          query?: string
          variables?: Json
        }
        Returns: Json
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
  public: {
    Tables: {
      abuse_reports: {
        Row: {
          channel_id: string | null
          created_at: string
          id: string
          message_id: string | null
          reason: string
          reported_user_id: string | null
          reporter_id: string | null
          status: string
          updated_at: string
        }
        Insert: {
          channel_id?: string | null
          created_at?: string
          id?: string
          message_id?: string | null
          reason: string
          reported_user_id?: string | null
          reporter_id?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          channel_id?: string | null
          created_at?: string
          id?: string
          message_id?: string | null
          reason?: string
          reported_user_id?: string | null
          reporter_id?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "abuse_reports_channel_id_fkey"
            columns: ["channel_id"]
            isOneToOne: false
            referencedRelation: "channels"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "abuse_reports_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: false
            referencedRelation: "messages"
            referencedColumns: ["id"]
          },
        ]
      }
      admin_messages: {
        Row: {
          content: string
          created_at: string
          id: string
          is_deleted: boolean
          is_system: boolean
          sender_id: string | null
          thread_id: string
          updated_at: string
        }
        Insert: {
          content: string
          created_at?: string
          id?: string
          is_deleted?: boolean
          is_system?: boolean
          sender_id?: string | null
          thread_id: string
          updated_at?: string
        }
        Update: {
          content?: string
          created_at?: string
          id?: string
          is_deleted?: boolean
          is_system?: boolean
          sender_id?: string | null
          thread_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "admin_messages_sender_id_fkey"
            columns: ["sender_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "admin_messages_thread_id_fkey"
            columns: ["thread_id"]
            isOneToOne: false
            referencedRelation: "admin_threads"
            referencedColumns: ["id"]
          },
        ]
      }
      admin_poll_answers: {
        Row: {
          id: string
          question_id: string
          response_id: string
          selected_options: number[]
          text_answer: string | null
        }
        Insert: {
          id?: string
          question_id: string
          response_id: string
          selected_options?: number[]
          text_answer?: string | null
        }
        Update: {
          id?: string
          question_id?: string
          response_id?: string
          selected_options?: number[]
          text_answer?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "admin_poll_answers_question_id_fkey"
            columns: ["question_id"]
            isOneToOne: false
            referencedRelation: "admin_poll_questions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "admin_poll_answers_response_id_fkey"
            columns: ["response_id"]
            isOneToOne: false
            referencedRelation: "admin_poll_responses"
            referencedColumns: ["id"]
          },
        ]
      }
      admin_poll_questions: {
        Row: {
          id: string
          is_required: boolean
          options: Json
          position: number
          prompt: string
          question_type: string
          thread_id: string
        }
        Insert: {
          id?: string
          is_required?: boolean
          options?: Json
          position: number
          prompt: string
          question_type: string
          thread_id: string
        }
        Update: {
          id?: string
          is_required?: boolean
          options?: Json
          position?: number
          prompt?: string
          question_type?: string
          thread_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "admin_poll_questions_thread_id_fkey"
            columns: ["thread_id"]
            isOneToOne: false
            referencedRelation: "admin_polls"
            referencedColumns: ["thread_id"]
          },
        ]
      }
      admin_poll_responses: {
        Row: {
          id: string
          submitted_at: string
          thread_id: string
          user_id: string
        }
        Insert: {
          id?: string
          submitted_at?: string
          thread_id: string
          user_id: string
        }
        Update: {
          id?: string
          submitted_at?: string
          thread_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "admin_poll_responses_thread_id_fkey"
            columns: ["thread_id"]
            isOneToOne: false
            referencedRelation: "admin_polls"
            referencedColumns: ["thread_id"]
          },
          {
            foreignKeyName: "admin_poll_responses_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      admin_polls: {
        Row: {
          closed_at: string | null
          closed_by: string | null
          created_at: string
          description: string | null
          thread_id: string
        }
        Insert: {
          closed_at?: string | null
          closed_by?: string | null
          created_at?: string
          description?: string | null
          thread_id: string
        }
        Update: {
          closed_at?: string | null
          closed_by?: string | null
          created_at?: string
          description?: string | null
          thread_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "admin_polls_closed_by_fkey"
            columns: ["closed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "admin_polls_thread_id_fkey"
            columns: ["thread_id"]
            isOneToOne: true
            referencedRelation: "admin_threads"
            referencedColumns: ["id"]
          },
        ]
      }
      admin_thread_reads: {
        Row: {
          last_read_at: string
          thread_id: string
          user_id: string
        }
        Insert: {
          last_read_at?: string
          thread_id: string
          user_id: string
        }
        Update: {
          last_read_at?: string
          thread_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "admin_thread_reads_thread_id_fkey"
            columns: ["thread_id"]
            isOneToOne: false
            referencedRelation: "admin_threads"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "admin_thread_reads_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      admin_threads: {
        Row: {
          audience: Database["public"]["Enums"]["admin_thread_audience"] | null
          created_at: string
          created_by: string
          gm_id: string | null
          id: string
          last_message_at: string
          subject: string | null
          type: Database["public"]["Enums"]["admin_thread_type"]
          updated_at: string
        }
        Insert: {
          audience?: Database["public"]["Enums"]["admin_thread_audience"] | null
          created_at?: string
          created_by: string
          gm_id?: string | null
          id?: string
          last_message_at?: string
          subject?: string | null
          type: Database["public"]["Enums"]["admin_thread_type"]
          updated_at?: string
        }
        Update: {
          audience?: Database["public"]["Enums"]["admin_thread_audience"] | null
          created_at?: string
          created_by?: string
          gm_id?: string | null
          id?: string
          last_message_at?: string
          subject?: string | null
          type?: Database["public"]["Enums"]["admin_thread_type"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "admin_threads_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "admin_threads_gm_id_fkey"
            columns: ["gm_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      app_error_log: {
        Row: {
          app_version: string | null
          created_at: string
          detail: Json | null
          id: string
          message: string
          route: string | null
          user_agent: string | null
          user_id: string | null
        }
        Insert: {
          app_version?: string | null
          created_at?: string
          detail?: Json | null
          id?: string
          message: string
          route?: string | null
          user_agent?: string | null
          user_id?: string | null
        }
        Update: {
          app_version?: string | null
          created_at?: string
          detail?: Json | null
          id?: string
          message?: string
          route?: string | null
          user_agent?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "app_error_log_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      app_settings: {
        Row: {
          key: string
          value: Json
        }
        Insert: {
          key: string
          value: Json
        }
        Update: {
          key?: string
          value?: Json
        }
        Relationships: []
      }
      audit_logs: {
        Row: {
          action: string
          admin_id: string | null
          created_at: string
          details: Json | null
          id: string
          target_id: string | null
        }
        Insert: {
          action: string
          admin_id?: string | null
          created_at?: string
          details?: Json | null
          id?: string
          target_id?: string | null
        }
        Update: {
          action?: string
          admin_id?: string | null
          created_at?: string
          details?: Json | null
          id?: string
          target_id?: string | null
        }
        Relationships: []
      }
      channel_join_failures: {
        Row: {
          channel_id: string
          fail_count: number
          user_id: string
          window_start: string
        }
        Insert: {
          channel_id: string
          fail_count?: number
          user_id: string
          window_start?: string
        }
        Update: {
          channel_id?: string
          fail_count?: number
          user_id?: string
          window_start?: string
        }
        Relationships: [
          {
            foreignKeyName: "channel_join_failures_channel_id_fkey"
            columns: ["channel_id"]
            isOneToOne: false
            referencedRelation: "channels"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "channel_join_failures_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      channel_join_requests: {
        Row: {
          applicant_acknowledged_at: string | null
          channel_id: string
          character_name: string
          created_at: string
          decided_at: string | null
          decided_by: string | null
          id: string
          message: string | null
          status: Database["public"]["Enums"]["join_request_status"]
          user_id: string
        }
        Insert: {
          applicant_acknowledged_at?: string | null
          channel_id: string
          character_name: string
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          id?: string
          message?: string | null
          status?: Database["public"]["Enums"]["join_request_status"]
          user_id: string
        }
        Update: {
          applicant_acknowledged_at?: string | null
          channel_id?: string
          character_name?: string
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          id?: string
          message?: string | null
          status?: Database["public"]["Enums"]["join_request_status"]
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "channel_join_requests_channel_id_fkey"
            columns: ["channel_id"]
            isOneToOne: false
            referencedRelation: "channels"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "channel_join_requests_decided_by_fkey"
            columns: ["decided_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "channel_join_requests_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      channel_members: {
        Row: {
          attributes: Json
          away_message: string | null
          channel_id: string
          character_avatar_url: string | null
          character_name: string
          character_notes: string | null
          character_sheet_url: string | null
          id: string
          is_active_player: boolean
          is_away: boolean
          is_blocked: boolean
          joined_at: string
          last_read_at: string
          main_last_read_at: string | null
          notify_all_messages: boolean
          notify_gm_messages: boolean
          notify_turn: boolean
          user_id: string
        }
        Insert: {
          attributes?: Json
          away_message?: string | null
          channel_id: string
          character_avatar_url?: string | null
          character_name: string
          character_notes?: string | null
          character_sheet_url?: string | null
          id?: string
          is_active_player?: boolean
          is_away?: boolean
          is_blocked?: boolean
          joined_at?: string
          last_read_at?: string
          main_last_read_at?: string | null
          notify_all_messages?: boolean
          notify_gm_messages?: boolean
          notify_turn?: boolean
          user_id: string
        }
        Update: {
          attributes?: Json
          away_message?: string | null
          channel_id?: string
          character_avatar_url?: string | null
          character_name?: string
          character_notes?: string | null
          character_sheet_url?: string | null
          id?: string
          is_active_player?: boolean
          is_away?: boolean
          is_blocked?: boolean
          joined_at?: string
          last_read_at?: string
          main_last_read_at?: string | null
          notify_all_messages?: boolean
          notify_gm_messages?: boolean
          notify_turn?: boolean
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "channel_members_channel_id_fkey"
            columns: ["channel_id"]
            isOneToOne: false
            referencedRelation: "channels"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "channel_members_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      channel_notes: {
        Row: {
          author_id: string | null
          body: string
          channel_id: string
          created_at: string
          id: string
          scope: string
          updated_at: string
        }
        Insert: {
          author_id?: string | null
          body: string
          channel_id: string
          created_at?: string
          id?: string
          scope: string
          updated_at?: string
        }
        Update: {
          author_id?: string | null
          body?: string
          channel_id?: string
          created_at?: string
          id?: string
          scope?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "channel_notes_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "channel_notes_channel_id_fkey"
            columns: ["channel_id"]
            isOneToOne: false
            referencedRelation: "channels"
            referencedColumns: ["id"]
          },
        ]
      }
      channel_npcs: {
        Row: {
          avatar_url: string
          channel_id: string
          created_at: string
          id: string
          name: string
        }
        Insert: {
          avatar_url: string
          channel_id: string
          created_at?: string
          id?: string
          name: string
        }
        Update: {
          avatar_url?: string
          channel_id?: string
          created_at?: string
          id?: string
          name?: string
        }
        Relationships: [
          {
            foreignKeyName: "channel_npcs_channel_id_fkey"
            columns: ["channel_id"]
            isOneToOne: false
            referencedRelation: "channels"
            referencedColumns: ["id"]
          },
        ]
      }
      channel_safety_tools: {
        Row: {
          channel_id: string
          lines: string
          updated_at: string
          veils: string
        }
        Insert: {
          channel_id: string
          lines?: string
          updated_at?: string
          veils?: string
        }
        Update: {
          channel_id?: string
          lines?: string
          updated_at?: string
          veils?: string
        }
        Relationships: [
          {
            foreignKeyName: "channel_safety_tools_channel_id_fkey"
            columns: ["channel_id"]
            isOneToOne: true
            referencedRelation: "channels"
            referencedColumns: ["id"]
          },
        ]
      }
      channel_secrets: {
        Row: {
          channel_id: string
          gm_only_resources_url: string | null
          password_hash: string | null
          password_salt: string | null
        }
        Insert: {
          channel_id: string
          gm_only_resources_url?: string | null
          password_hash?: string | null
          password_salt?: string | null
        }
        Update: {
          channel_id?: string
          gm_only_resources_url?: string | null
          password_hash?: string | null
          password_salt?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "channel_secrets_channel_id_fkey"
            columns: ["channel_id"]
            isOneToOne: true
            referencedRelation: "channels"
            referencedColumns: ["id"]
          },
        ]
      }
      channels: {
        Row: {
          application_prompt: string | null
          avatar_url: string | null
          constraints: string | null
          created_at: string
          description: string | null
          game_system: string
          gm_id: string | null
          id: string
          invite_code: string | null
          is_archived: boolean
          join_mode: Database["public"]["Enums"]["channel_join_mode"]
          last_message_at: string | null
          last_message_preview: string | null
          listing_takedown_at: string | null
          map_url: string | null
          name: string
          resources_url: string | null
          safety_tools_url: string | null
          status_text: string | null
          updated_at: string
        }
        Insert: {
          application_prompt?: string | null
          avatar_url?: string | null
          constraints?: string | null
          created_at?: string
          description?: string | null
          game_system?: string
          gm_id?: string | null
          id?: string
          invite_code?: string | null
          is_archived?: boolean
          join_mode?: Database["public"]["Enums"]["channel_join_mode"]
          last_message_at?: string | null
          last_message_preview?: string | null
          listing_takedown_at?: string | null
          map_url?: string | null
          name: string
          resources_url?: string | null
          safety_tools_url?: string | null
          status_text?: string | null
          updated_at?: string
        }
        Update: {
          application_prompt?: string | null
          avatar_url?: string | null
          constraints?: string | null
          created_at?: string
          description?: string | null
          game_system?: string
          gm_id?: string | null
          id?: string
          invite_code?: string | null
          is_archived?: boolean
          join_mode?: Database["public"]["Enums"]["channel_join_mode"]
          last_message_at?: string | null
          last_message_preview?: string | null
          listing_takedown_at?: string | null
          map_url?: string | null
          name?: string
          resources_url?: string | null
          safety_tools_url?: string | null
          status_text?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "channels_gm_id_fkey"
            columns: ["gm_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      dice_roll_favorites: {
        Row: {
          channel_id: string
          created_at: string
          id: string
          notation: string
          user_id: string
        }
        Insert: {
          channel_id: string
          created_at?: string
          id?: string
          notation: string
          user_id: string
        }
        Update: {
          channel_id?: string
          created_at?: string
          id?: string
          notation?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "dice_roll_favorites_channel_id_fkey"
            columns: ["channel_id"]
            isOneToOne: false
            referencedRelation: "channels"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "dice_roll_favorites_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      dice_rolls: {
        Row: {
          breakdown: Json
          channel_id: string
          created_at: string
          id: string
          message_id: string
          notation: string
          result: number
          roller_id: string
        }
        Insert: {
          breakdown: Json
          channel_id: string
          created_at?: string
          id?: string
          message_id: string
          notation: string
          result: number
          roller_id: string
        }
        Update: {
          breakdown?: Json
          channel_id?: string
          created_at?: string
          id?: string
          message_id?: string
          notation?: string
          result?: number
          roller_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "dice_rolls_channel_id_fkey"
            columns: ["channel_id"]
            isOneToOne: false
            referencedRelation: "channels"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "dice_rolls_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: false
            referencedRelation: "messages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "dice_rolls_roller_id_fkey"
            columns: ["roller_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      image_cleanup_audit: {
        Row: {
          completed_at: string | null
          created_at: string
          cutoff_at: string
          error_message: string | null
          id: number
          object_paths: string[]
          retention_days: number
          run_id: string
          status: string
        }
        Insert: {
          completed_at?: string | null
          created_at?: string
          cutoff_at: string
          error_message?: string | null
          id?: never
          object_paths: string[]
          retention_days: number
          run_id: string
          status: string
        }
        Update: {
          completed_at?: string | null
          created_at?: string
          cutoff_at?: string
          error_message?: string | null
          id?: never
          object_paths?: string[]
          retention_days?: number
          run_id?: string
          status?: string
        }
        Relationships: []
      }
      message_favorites: {
        Row: {
          channel_id: string
          created_at: string
          id: string
          message_id: string
          user_id: string
        }
        Insert: {
          channel_id: string
          created_at?: string
          id?: string
          message_id: string
          user_id: string
        }
        Update: {
          channel_id?: string
          created_at?: string
          id?: string
          message_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "message_favorites_channel_id_fkey"
            columns: ["channel_id"]
            isOneToOne: false
            referencedRelation: "channels"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "message_favorites_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: false
            referencedRelation: "messages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "message_favorites_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      message_reactions: {
        Row: {
          channel_id: string
          created_at: string
          emoji: string
          id: string
          message_id: string
          user_id: string
        }
        Insert: {
          channel_id: string
          created_at?: string
          emoji: string
          id?: string
          message_id: string
          user_id: string
        }
        Update: {
          channel_id?: string
          created_at?: string
          emoji?: string
          id?: string
          message_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "message_reactions_channel_id_fkey"
            columns: ["channel_id"]
            isOneToOne: false
            referencedRelation: "channels"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "message_reactions_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: false
            referencedRelation: "messages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "message_reactions_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      messages: {
        Row: {
          channel_id: string
          client_request_id: string | null
          content: string
          created_at: string
          emphasize_last_paragraph: boolean
          id: string
          is_deleted: boolean
          is_edited: boolean
          mention_user_ids: string[] | null
          npc_avatar_url: string | null
          npc_name: string | null
          reply_to: string | null
          roll_dc: number | null
          roll_success: boolean | null
          search_vector: unknown
          sender_id: string | null
          sub_channel_id: string | null
          type: string
          updated_at: string
          whisper_to: string | null
          reply_message: {
            channel_id: string
            client_request_id: string | null
            content: string
            created_at: string
            emphasize_last_paragraph: boolean
            id: string
            is_deleted: boolean
            is_edited: boolean
            mention_user_ids: string[] | null
            npc_avatar_url: string | null
            npc_name: string | null
            reply_to: string | null
            roll_dc: number | null
            roll_success: boolean | null
            search_vector: unknown
            sender_id: string | null
            sub_channel_id: string | null
            type: string
            updated_at: string
            whisper_to: string | null
          } | null
        }
        Insert: {
          channel_id: string
          client_request_id?: string | null
          content: string
          created_at?: string
          emphasize_last_paragraph?: boolean
          id?: string
          is_deleted?: boolean
          is_edited?: boolean
          mention_user_ids?: string[] | null
          npc_avatar_url?: string | null
          npc_name?: string | null
          reply_to?: string | null
          roll_dc?: number | null
          roll_success?: boolean | null
          search_vector?: unknown
          sender_id?: string | null
          sub_channel_id?: string | null
          type: string
          updated_at?: string
          whisper_to?: string | null
        }
        Update: {
          channel_id?: string
          client_request_id?: string | null
          content?: string
          created_at?: string
          emphasize_last_paragraph?: boolean
          id?: string
          is_deleted?: boolean
          is_edited?: boolean
          mention_user_ids?: string[] | null
          npc_avatar_url?: string | null
          npc_name?: string | null
          reply_to?: string | null
          roll_dc?: number | null
          roll_success?: boolean | null
          search_vector?: unknown
          sender_id?: string | null
          sub_channel_id?: string | null
          type?: string
          updated_at?: string
          whisper_to?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "messages_channel_id_fkey"
            columns: ["channel_id"]
            isOneToOne: false
            referencedRelation: "channels"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "messages_reply_to_fkey"
            columns: ["reply_to"]
            isOneToOne: false
            referencedRelation: "messages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "messages_sender_id_fkey"
            columns: ["sender_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "messages_sub_channel_id_fkey"
            columns: ["sub_channel_id"]
            isOneToOne: false
            referencedRelation: "sub_channels"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "messages_whisper_to_fkey"
            columns: ["whisper_to"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      notification_preferences: {
        Row: {
          badge_enabled: boolean
          email_enabled: boolean
          id: string
          push_enabled: boolean
          user_id: string
        }
        Insert: {
          badge_enabled?: boolean
          email_enabled?: boolean
          id?: string
          push_enabled?: boolean
          user_id: string
        }
        Update: {
          badge_enabled?: boolean
          email_enabled?: boolean
          id?: string
          push_enabled?: boolean
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notification_preferences_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      platform_stats: {
        Row: {
          active_games: number
          computed_at: string
          games: number
          id: number
          members: number
          messages: number
          new_games_week: number
          recruiting_games: number
        }
        Insert: {
          active_games?: number
          computed_at?: string
          games?: number
          id?: number
          members?: number
          messages?: number
          new_games_week?: number
          recruiting_games?: number
        }
        Update: {
          active_games?: number
          computed_at?: string
          games?: number
          id?: number
          members?: number
          messages?: number
          new_games_week?: number
          recruiting_games?: number
        }
        Relationships: []
      }
      profiles: {
        Row: {
          age_verified_at: string | null
          avatar_url: string | null
          created_at: string
          display_name: string | null
          email_opt_in: boolean
          email_opt_in_at: string | null
          id: string
          is_suspended: boolean
          server_admin: boolean
          terms_accepted_at: string | null
          terms_version: string | null
        }
        Insert: {
          age_verified_at?: string | null
          avatar_url?: string | null
          created_at?: string
          display_name?: string | null
          email_opt_in?: boolean
          email_opt_in_at?: string | null
          id: string
          is_suspended?: boolean
          server_admin?: boolean
          terms_accepted_at?: string | null
          terms_version?: string | null
        }
        Update: {
          age_verified_at?: string | null
          avatar_url?: string | null
          created_at?: string
          display_name?: string | null
          email_opt_in?: boolean
          email_opt_in_at?: string | null
          id?: string
          is_suspended?: boolean
          server_admin?: boolean
          terms_accepted_at?: string | null
          terms_version?: string | null
        }
        Relationships: []
      }
      push_client_log: {
        Row: {
          created_at: string
          detail: string | null
          event_id: string | null
          event_kind: string | null
          id: string
          status: string
          subscription_id: string | null
          user_agent: string | null
          user_id: string | null
        }
        Insert: {
          created_at?: string
          detail?: string | null
          event_id?: string | null
          event_kind?: string | null
          id?: string
          status: string
          subscription_id?: string | null
          user_agent?: string | null
          user_id?: string | null
        }
        Update: {
          created_at?: string
          detail?: string | null
          event_id?: string | null
          event_kind?: string | null
          id?: string
          status?: string
          subscription_id?: string | null
          user_agent?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "push_client_log_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      push_delivery_log: {
        Row: {
          created_at: string
          error_category: string | null
          event_id: string
          event_kind: string
          id: string
          source_entity_id: string | null
          status: string
          subscription_id: string | null
          user_id: string | null
        }
        Insert: {
          created_at?: string
          error_category?: string | null
          event_id: string
          event_kind: string
          id?: string
          source_entity_id?: string | null
          status: string
          subscription_id?: string | null
          user_id?: string | null
        }
        Update: {
          created_at?: string
          error_category?: string | null
          event_id?: string
          event_kind?: string
          id?: string
          source_entity_id?: string | null
          status?: string
          subscription_id?: string | null
          user_id?: string | null
        }
        Relationships: []
      }
      push_invocation_log: {
        Row: {
          attempt: number
          created_at: string
          entity_id: string
          event_kind: string
          id: number
          request_id: number
          retried_at: string | null
        }
        Insert: {
          attempt?: number
          created_at?: string
          entity_id: string
          event_kind: string
          id?: number
          request_id: number
          retried_at?: string | null
        }
        Update: {
          attempt?: number
          created_at?: string
          entity_id?: string
          event_kind?: string
          id?: number
          request_id?: number
          retried_at?: string | null
        }
        Relationships: []
      }
      push_notification_config: {
        Row: {
          key: string
          value: string
        }
        Insert: {
          key: string
          value: string
        }
        Update: {
          key?: string
          value?: string
        }
        Relationships: []
      }
      push_subscriptions: {
        Row: {
          ack_token: string
          auth: string
          created_at: string
          endpoint: string
          id: string
          p256dh: string
          user_id: string
        }
        Insert: {
          ack_token?: string
          auth: string
          created_at?: string
          endpoint: string
          id?: string
          p256dh: string
          user_id: string
        }
        Update: {
          ack_token?: string
          auth?: string
          created_at?: string
          endpoint?: string
          id?: string
          p256dh?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "push_subscriptions_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      safety_card_events: {
        Row: {
          channel_id: string
          created_at: string
          id: string
          message_id: string | null
          resolved_at: string | null
        }
        Insert: {
          channel_id: string
          created_at?: string
          id?: string
          message_id?: string | null
          resolved_at?: string | null
        }
        Update: {
          channel_id?: string
          created_at?: string
          id?: string
          message_id?: string | null
          resolved_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "safety_card_events_channel_id_fkey"
            columns: ["channel_id"]
            isOneToOne: false
            referencedRelation: "channels"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "safety_card_events_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: false
            referencedRelation: "messages"
            referencedColumns: ["id"]
          },
        ]
      }
      sub_channel_members: {
        Row: {
          added_by: string | null
          created_at: string
          sub_channel_id: string
          user_id: string
        }
        Insert: {
          added_by?: string | null
          created_at?: string
          sub_channel_id: string
          user_id: string
        }
        Update: {
          added_by?: string | null
          created_at?: string
          sub_channel_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "sub_channel_members_added_by_fkey"
            columns: ["added_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sub_channel_members_sub_channel_id_fkey"
            columns: ["sub_channel_id"]
            isOneToOne: false
            referencedRelation: "sub_channels"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sub_channel_members_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      sub_channel_reads: {
        Row: {
          last_read_at: string
          sub_channel_id: string
          user_id: string
        }
        Insert: {
          last_read_at?: string
          sub_channel_id: string
          user_id: string
        }
        Update: {
          last_read_at?: string
          sub_channel_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "sub_channel_reads_sub_channel_id_fkey"
            columns: ["sub_channel_id"]
            isOneToOne: false
            referencedRelation: "sub_channels"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sub_channel_reads_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      sub_channels: {
        Row: {
          allow_dice: boolean
          allow_npc: boolean
          allow_scenes: boolean
          allow_whispers: boolean
          channel_id: string
          created_at: string
          created_by: string | null
          id: string
          is_archived: boolean
          name: string
          status_text: string | null
          updated_at: string
          visibility: string
        }
        Insert: {
          allow_dice?: boolean
          allow_npc?: boolean
          allow_scenes?: boolean
          allow_whispers?: boolean
          channel_id: string
          created_at?: string
          created_by?: string | null
          id?: string
          is_archived?: boolean
          name: string
          status_text?: string | null
          updated_at?: string
          visibility?: string
        }
        Update: {
          allow_dice?: boolean
          allow_npc?: boolean
          allow_scenes?: boolean
          allow_whispers?: boolean
          channel_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          is_archived?: boolean
          name?: string
          status_text?: string | null
          updated_at?: string
          visibility?: string
        }
        Relationships: [
          {
            foreignKeyName: "sub_channels_channel_id_fkey"
            columns: ["channel_id"]
            isOneToOne: false
            referencedRelation: "channels"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sub_channels_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      acknowledge_join_request_decision: {
        Args: { p_request_id: string }
        Returns: undefined
      }
      add_sub_channel_member: {
        Args: { p_sub_channel_id: string; p_user_id: string }
        Returns: undefined
      }
      admin_claim_channel: {
        Args: { p_channel_id: string }
        Returns: undefined
      }
      admin_get_image_storage_bytes: { Args: never; Returns: number }
      admin_get_user_history: {
        Args: { p_user_id: string }
        Returns: {
          action: string
          admin_name: string
          created_at: string
          id: string
          reason: string
        }[]
      }
      admin_list_abuse_reports: {
        Args: never
        Returns: {
          channel_id: string
          channel_name: string
          created_at: string
          id: string
          message_id: string
          reason: string
          reported_display_name: string
          reported_user_id: string
          reporter_display_name: string
          reporter_id: string
          status: string
          updated_at: string
        }[]
      }
      admin_list_archived_channels: {
        Args: never
        Returns: {
          created_at: string
          game_system: string
          gm_display_name: string
          gm_email: string
          gm_id: string
          id: string
          last_message_at: string
          member_count: number
          name: string
          player_characters: string[]
        }[]
      }
      admin_list_channel_members: {
        Args: { p_channel_id: string }
        Returns: {
          avatar_url: string
          character_avatar_url: string
          character_name: string
          display_name: string
          is_active_player: boolean
          is_blocked: boolean
          user_id: string
        }[]
      }
      admin_list_channel_messages: {
        Args: {
          p_before?: string
          p_before_id?: string
          p_channel_id: string
          p_limit?: number
        }
        Returns: {
          channel_id: string
          content: string
          created_at: string
          id: string
          is_deleted: boolean
          npc_name: string
          sender_avatar_url: string
          sender_character_avatar_url: string
          sender_character_name: string
          sender_display_name: string
          sender_id: string
          sub_channel_name: string
          type: string
          whisper_to: string
        }[]
      }
      admin_list_channels: {
        Args: never
        Returns: {
          constraints: string
          created_at: string
          description: string
          game_system: string
          gm_display_name: string
          gm_id: string
          human_message_count: number
          human_sender_count: number
          id: string
          join_mode: Database["public"]["Enums"]["channel_join_mode"]
          last_message_at: string
          listing_takedown_at: string
          member_count: number
          name: string
          pending_request_count: number
        }[]
      }
      admin_list_message_recipients: {
        Args: never
        Returns: {
          avatar_url: string
          display_name: string
          id: string
        }[]
      }
      admin_list_user_messages: {
        Args: {
          p_before?: string
          p_before_id?: string
          p_limit?: number
          p_user_id: string
        }
        Returns: {
          channel_id: string
          channel_name: string
          content: string
          created_at: string
          id: string
          is_deleted: boolean
          type: string
        }[]
      }
      admin_list_users: {
        Args: never
        Returns: {
          avatar_url: string
          channel_count: number
          channels: Json
          created_at: string
          display_name: string
          email: string
          email_opt_in: boolean
          email_verified: boolean
          id: string
          is_suspended: boolean
          last_login_at: string
          last_message_at: string
          message_count: number
          provider: string
          server_admin: boolean
        }[]
      }
      admin_read_message: {
        Args: { p_message_id: string }
        Returns: {
          channel_id: string
          channel_name: string
          content: string
          created_at: string
          id: string
          is_deleted: boolean
          sender_display_name: string
          sender_id: string
          type: string
        }[]
      }
      admin_resolve_abuse_report: {
        Args: { p_report_id: string; p_status: string }
        Returns: undefined
      }
      admin_restore_channel_listing: {
        Args: { p_channel_id: string }
        Returns: undefined
      }
      admin_suspend_user: {
        Args: { p_reason?: string; p_suspend: boolean; p_user_id: string }
        Returns: undefined
      }
      admin_takedown_channel: {
        Args: { p_channel_id: string; p_reason?: string }
        Returns: undefined
      }
      build_dice_content: {
        Args: {
          p_modifier: number
          p_notation: string
          p_rolls: number[]
          p_total: number
        }
        Returns: string
      }
      can_view_sub_channel: {
        Args: { p_sub_channel_id: string }
        Returns: boolean
      }
      close_admin_poll: { Args: { p_thread_id: string }; Returns: string }
      confirm_age: { Args: never; Returns: undefined }
      confirm_terms: { Args: { p_version: string }; Returns: undefined }
      create_admin_poll: {
        Args: {
          p_audience: Database["public"]["Enums"]["admin_thread_audience"]
          p_description: string
          p_questions: Json
          p_subject: string
        }
        Returns: string
      }
      create_channel: {
        Args: {
          p_application_prompt?: string
          p_character_avatar_url?: string
          p_character_name: string
          p_character_sheet_url?: string
          p_constraints?: string
          p_description?: string
          p_game_system?: string
          p_invite_code: string
          p_join_mode?: string
          p_name: string
          p_password_hash?: string
          p_password_salt?: string
        }
        Returns: string
      }
      create_sub_channel: {
        Args: {
          p_allow_dice?: boolean
          p_allow_npc?: boolean
          p_allow_scenes?: boolean
          p_allow_whispers?: boolean
          p_channel_id: string
          p_member_ids?: string[]
          p_name: string
          p_visibility?: string
        }
        Returns: string
      }
      decide_join_request: {
        Args: { p_approve: boolean; p_request_id: string }
        Returns: undefined
      }
      delete_sub_channel: {
        Args: { p_sub_channel_id: string }
        Returns: undefined
      }
      escape_markdown: { Args: { p_text: string }; Returns: string }
      get_admin_poll_report: { Args: { p_thread_id: string }; Returns: Json }
      get_admin_unread_count: { Args: { p_user_id: string }; Returns: number }
      get_admin_unread_totals: {
        Args: { p_user_ids: string[] }
        Returns: {
          unread_count: number
          user_id: string
        }[]
      }
      get_channel_roll_history: {
        Args: { p_channel_id: string }
        Returns: {
          breakdown: Json
          created_at: string
          id: string
          notation: string
          result: number
          roller_character_name: string
          roller_id: string
          sub_channel_id: string
          sub_channel_name: string
        }[]
      }
      get_channel_room_unread: {
        Args: { p_channel_id: string }
        Returns: {
          sub_channel_id: string
          unread_count: number
        }[]
      }
      get_channel_salt: { Args: { p_channel_id: string }; Returns: string }
      get_join_channel_preview: {
        Args: { p_channel_id: string }
        Returns: {
          game_system: string
          has_password: boolean
          id: string
          name: string
        }[]
      }
      get_my_join_request_decisions: {
        Args: never
        Returns: {
          channel_id: string
          channel_name: string
          decided_at: string
          id: string
          is_member: boolean
          status: Database["public"]["Enums"]["join_request_status"]
        }[]
      }
      get_or_create_system_thread: { Args: never; Returns: string }
      get_platform_stats: {
        Args: never
        Returns: {
          active_games: number
          games: number
          members: number
          messages: number
          new_games_week: number
          recruiting_games: number
        }[]
      }
      get_public_channel: {
        Args: { p_channel_id: string }
        Returns: {
          application_prompt: string
          constraints: string
          description: string
          game_system: string
          gm_display_name: string
          id: string
          is_member: boolean
          last_message_at: string
          member_count: number
          name: string
          pending_request_id: string
        }[]
      }
      get_public_channel_anon: {
        Args: { p_channel_id: string }
        Returns: {
          application_prompt: string
          constraints: string
          description: string
          game_system: string
          gm_display_name: string
          name: string
        }[]
      }
      get_unread_totals: {
        Args: { p_user_ids: string[] }
        Returns: {
          unread_count: number
          user_id: string
        }[]
      }
      get_user_channel_previews: {
        Args: { p_user_id: string }
        Returns: {
          channel_id: string
          last_message_at: string
          last_message_preview: string
        }[]
      }
      get_user_channels_unread: {
        Args: { p_user_id: string }
        Returns: {
          channel_id: string
          unread_count: number
        }[]
      }
      get_user_unread_total: { Args: { p_user_id: string }; Returns: number }
      has_password: {
        Args: { c: Database["public"]["Tables"]["channels"]["Row"] }
        Returns: boolean
      }
      is_active_gm: { Args: { p_user_id: string }; Returns: boolean }
      is_channel_gm: { Args: { c_id: string }; Returns: boolean }
      is_channel_member: { Args: { c_id: string }; Returns: boolean }
      is_server_admin: { Args: never; Returns: boolean }
      is_suspended: { Args: { u_id: string }; Returns: boolean }
      join_channel: {
        Args: {
          p_channel_id: string
          p_character_attributes?: Json
          p_character_avatar_url?: string
          p_character_name: string
          p_character_sheet_url?: string
          p_invite_code?: string
          p_password_hash?: string
        }
        Returns: Json
      }
      list_public_channels: {
        Args: {
          p_game_system?: string
          p_limit?: number
          p_offset?: number
          p_search?: string
        }
        Returns: {
          constraints: string
          description: string
          game_system: string
          gm_display_name: string
          id: string
          last_message_at: string
          member_count: number
          name: string
        }[]
      }
      list_public_channels_anon: {
        Args: { p_limit?: number; p_offset?: number; p_search?: string }
        Returns: {
          description: string
          game_system: string
          name: string
        }[]
      }
      mark_admin_thread_read: {
        Args: { p_thread_id: string }
        Returns: undefined
      }
      mark_channel_read: {
        Args: { p_channel_id: string; p_mark_main?: boolean }
        Returns: undefined
      }
      mark_message_unread: {
        Args: { p_message_id: string }
        Returns: undefined
      }
      mark_sub_channel_read: {
        Args: { p_sub_channel_id: string }
        Returns: undefined
      }
      moderate_member: {
        Args: { p_action: string; p_channel_id: string; p_member_id: string }
        Returns: undefined
      }
      parse_dice_notation: { Args: { p_notation: string }; Returns: Json }
      post_system_message: { Args: { p_content: string }; Returns: undefined }
      push_notification_config_value: {
        Args: { p_key: string }
        Returns: string
      }
      refresh_platform_stats: { Args: never; Returns: undefined }
      remove_sub_channel_member: {
        Args: { p_sub_channel_id: string; p_user_id: string }
        Returns: undefined
      }
      reply_message: {
        Args: { "": Database["public"]["Tables"]["messages"]["Row"] }
        Returns: {
          channel_id: string
          client_request_id: string | null
          content: string
          created_at: string
          emphasize_last_paragraph: boolean
          id: string
          is_deleted: boolean
          is_edited: boolean
          mention_user_ids: string[] | null
          npc_avatar_url: string | null
          npc_name: string | null
          reply_to: string | null
          roll_dc: number | null
          roll_success: boolean | null
          search_vector: unknown
          sender_id: string | null
          sub_channel_id: string | null
          type: string
          updated_at: string
          whisper_to: string | null
        }
        SetofOptions: {
          from: "messages"
          to: "messages"
          isOneToOne: true
          isSetofReturn: true
        }
      }
      report_app_error: {
        Args: {
          p_app_version?: string
          p_detail?: Json
          p_message: string
          p_route?: string
          p_user_agent?: string
        }
        Returns: undefined
      }
      report_channel_listing: {
        Args: { p_channel_id: string; p_reason: string }
        Returns: undefined
      }
      request_to_join_channel: {
        Args: {
          p_channel_id: string
          p_character_name: string
          p_message?: string
        }
        Returns: string
      }
      resolve_mention_user_ids: {
        Args: { p_channel_id: string; p_content: string }
        Returns: string[]
      }
      resolve_safety_card_events: {
        Args: { p_channel_id: string }
        Returns: undefined
      }
      retry_failed_push_invocations: {
        Args: { p_max?: number }
        Returns: number
      }
      roll_dice: {
        Args: {
          p_channel_id: string
          p_client_request_id?: string
          p_dc?: number
          p_notation: string
          p_reply_to?: string
          p_sub_channel_id?: string
          p_warning?: string
        }
        Returns: {
          dice_roll_id: string
          message_id: string
        }[]
      }
      roll_dice_unchecked: {
        Args: {
          p_channel_id: string
          p_client_request_id?: string
          p_dc?: number
          p_notation: string
          p_reply_to?: string
          p_sub_channel_id?: string
          p_warning?: string
        }
        Returns: {
          dice_roll_id: string
          message_id: string
        }[]
      }
      send_message: {
        Args: {
          p_active_player_ids?: string[]
          p_channel_id: string
          p_client_request_id?: string
          p_content: string
          p_emphasize_last_paragraph?: boolean
          p_npc_avatar_url?: string
          p_npc_name?: string
          p_reply_to?: string
          p_sub_channel_id?: string
          p_type?: string
          p_whisper_to?: string
        }
        Returns: {
          message_id: string
        }[]
      }
      set_active_players: {
        Args: { p_active_player_ids: string[]; p_channel_id: string }
        Returns: undefined
      }
      set_sub_channel_visibility: {
        Args: { p_sub_channel_id: string; p_visibility: string }
        Returns: undefined
      }
      submit_admin_poll_response: {
        Args: { p_answers: Json; p_thread_id: string }
        Returns: string
      }
      update_channel_settings: {
        Args: {
          p_application_prompt?: string
          p_channel_id: string
          p_clear_password?: boolean
          p_constraints?: string
          p_description?: string
          p_game_system?: string
          p_gm_only_resources_url?: string
          p_join_mode?: string
          p_map_url?: string
          p_name?: string
          p_password_hash?: string
          p_password_salt?: string
          p_resources_url?: string
          p_safety_lines?: string
          p_safety_tools_url?: string
          p_safety_veils?: string
        }
        Returns: undefined
      }
      update_channel_status: {
        Args: {
          p_channel_id: string
          p_status_text: string
          p_sub_channel_id?: string
        }
        Returns: undefined
      }
      update_sub_channel: {
        Args: {
          p_allow_dice?: boolean
          p_allow_npc?: boolean
          p_allow_scenes?: boolean
          p_allow_whispers?: boolean
          p_is_archived?: boolean
          p_name?: string
          p_sub_channel_id: string
        }
        Returns: undefined
      }
      url_scheme_allowed: { Args: { p_url: string }; Returns: boolean }
      withdraw_join_request: {
        Args: { p_request_id: string }
        Returns: undefined
      }
    }
    Enums: {
      admin_thread_audience: "all_users" | "gms"
      admin_thread_type: "announcement" | "dm" | "system" | "poll"
      channel_join_mode: "invite" | "approval"
      join_request_status: "pending" | "approved" | "rejected" | "withdrawn"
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
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {
      admin_thread_audience: ["all_users", "gms"],
      admin_thread_type: ["announcement", "dm", "system", "poll"],
      channel_join_mode: ["invite", "approval"],
      join_request_status: ["pending", "approved", "rejected", "withdrawn"],
    },
  },
} as const

