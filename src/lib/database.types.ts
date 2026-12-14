export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type Database = {
  __InternalSupabase: {
    PostgrestVersion: "14.5";
  };
  public: {
    Tables: {
      actions: {
        Row: {
          priority: string | null;
          section_id: string | null;
          category: string | null;
          completed_at: string | null;
          created_at: string;
          description: string;
          estimated_minutes: number | null;
          id: string;
          owner_id: string | null;
          sort_order: number | null;
          track_id: string | null;
        };
        Insert: {
          priority?: string | null;
          section_id?: string | null;
          category?: string | null;
          completed_at?: string | null;
          created_at?: string;
          description: string;
          estimated_minutes?: number | null;
          id?: string;
          owner_id?: string | null;
          sort_order?: number | null;
          track_id?: string | null;
        };
        Update: {
          priority?: string | null;
          section_id?: string | null;
          category?: string | null;
          completed_at?: string | null;
          created_at?: string;
          description?: string;
          estimated_minutes?: number | null;
          id?: string;
          owner_id?: string | null;
          sort_order?: number | null;
          track_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "actions_track_id_fkey";
            columns: ["track_id"];
            isOneToOne: false;
            referencedRelation: "tracks";
            referencedColumns: ["id"];
          },
        ];
      };
      albums: {
        Row: {
          cover_image_url: string | null;
          created_at: string;
          genre: string | null;
          id: string;
          is_active: boolean;
          owner_id: string;
          sort_order: number;
          start_date: string | null;
          title: string | null;
          updated_at: string;
        };
        Insert: {
          cover_image_url?: string | null;
          created_at?: string;
          genre?: string | null;
          id?: string;
          is_active?: boolean;
          owner_id: string;
          sort_order?: number;
          start_date?: string | null;
          title?: string | null;
          updated_at?: string;
        };
        Update: {
          cover_image_url?: string | null;
          created_at?: string;
          genre?: string | null;
          id?: string;
          is_active?: boolean;
          owner_id?: string;
          sort_order?: number;
          start_date?: string | null;
          title?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      dashboard_layouts: {
        Row: {
          created_at: string;
          id: string;
          is_default: boolean;
          layout: Json;
          name: string;
          owner_id: string;
          sort_order: number;
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          id?: string;
          is_default?: boolean;
          layout: Json;
          name: string;
          owner_id: string;
          sort_order?: number;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          is_default?: boolean;
          layout?: Json;
          name?: string;
          owner_id?: string;
          sort_order?: number;
          updated_at?: string;
        };
        Relationships: [];
      };
      pad_layouts: {
        Row: {
          created_at: string;
          id: string;
          layout: Json;
          name: string;
          owner_id: string;
          sort_order: number;
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          id?: string;
          layout: Json;
          name: string;
          owner_id: string;
          sort_order?: number;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          layout?: Json;
          name?: string;
          owner_id?: string;
          sort_order?: number;
          updated_at?: string;
        };
        Relationships: [];
      };
      session_recurrences: {
        Row: {
          active_from: string;
          active_until: string | null;
          created_at: string;
          duration_minutes: number;
          id: string;
          owner_id: string;
          session_type_id: string | null;
          start_time: string;
          template_id: string | null;
          track_id: string | null;
          weekday: number;
        };
        Insert: {
          active_from?: string;
          active_until?: string | null;
          created_at?: string;
          duration_minutes: number;
          id?: string;
          owner_id: string;
          session_type_id?: string | null;
          start_time: string;
          template_id?: string | null;
          track_id?: string | null;
          weekday: number;
        };
        Update: {
          active_from?: string;
          active_until?: string | null;
          created_at?: string;
          duration_minutes?: number;
          id?: string;
          owner_id?: string;
          session_type_id?: string | null;
          start_time?: string;
          template_id?: string | null;
          track_id?: string | null;
          weekday?: number;
        };
        Relationships: [];
      };
      session_template_todos: {
        Row: {
          description: string;
          id: string;
          sort_order: number;
          template_id: string;
        };
        Insert: {
          description: string;
          id?: string;
          sort_order?: number;
          template_id: string;
        };
        Update: {
          description?: string;
          id?: string;
          sort_order?: number;
          template_id?: string;
        };
        Relationships: [];
      };
      session_starter_media: {
        Row: {
          id: string;
          owner_id: string;
          template_id: string;
          storage_path: string;
          name: string;
          kind: string;
          mime_type: string;
          size_bytes: number;
          sort_order: number;
          created_at: string;
        };
        Insert: {
          id?: string;
          owner_id: string;
          template_id: string;
          storage_path: string;
          name: string;
          kind: string;
          mime_type: string;
          size_bytes: number;
          sort_order?: number;
          created_at?: string;
        };
        Update: {
          id?: string;
          owner_id?: string;
          template_id?: string;
          storage_path?: string;
          name?: string;
          kind?: string;
          mime_type?: string;
          size_bytes?: number;
          sort_order?: number;
          created_at?: string;
        };
        Relationships: [];
      };
      session_templates: {
        Row: {
          starter_data: Json | null;
          starter_seed_key: string | null;
          is_favorite: boolean;
          archived_at: string | null;
          updated_at: string;
          created_at: string;
          default_duration_minutes: number;
          default_notes_md: string | null;
          id: string;
          name: string;
          owner_id: string;
          session_type_id: string | null;
        };
        Insert: {
          starter_data?: Json | null;
          starter_seed_key?: string | null;
          is_favorite?: boolean;
          archived_at?: string | null;
          updated_at?: string;
          created_at?: string;
          default_duration_minutes?: number;
          default_notes_md?: string | null;
          id?: string;
          name: string;
          owner_id: string;
          session_type_id?: string | null;
        };
        Update: {
          starter_data?: Json | null;
          starter_seed_key?: string | null;
          is_favorite?: boolean;
          archived_at?: string | null;
          updated_at?: string;
          created_at?: string;
          default_duration_minutes?: number;
          default_notes_md?: string | null;
          id?: string;
          name?: string;
          owner_id?: string;
          session_type_id?: string | null;
        };
        Relationships: [];
      };
      session_activities: {
        Row: {
          activity_key: string;
          created_at: string;
          id: string;
          minutes: number;
          note: string | null;
          session_id: string;
        };
        Insert: {
          activity_key: string;
          created_at?: string;
          id?: string;
          minutes?: number;
          note?: string | null;
          session_id: string;
        };
        Update: {
          activity_key?: string;
          created_at?: string;
          id?: string;
          minutes?: number;
          note?: string | null;
          session_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "session_activities_session_id_fkey";
            columns: ["session_id"];
            isOneToOne: false;
            referencedRelation: "sessions";
            referencedColumns: ["id"];
          },
        ];
      };
      session_todos: {
        Row: {
          carried_from: string | null;
          created_at: string;
          description: string;
          done: boolean;
          done_at: string | null;
          id: string;
          session_id: string;
          sort_order: number;
        };
        Insert: {
          carried_from?: string | null;
          created_at?: string;
          description: string;
          done?: boolean;
          done_at?: string | null;
          id?: string;
          session_id: string;
          sort_order?: number;
        };
        Update: {
          carried_from?: string | null;
          created_at?: string;
          description?: string;
          done?: boolean;
          done_at?: string | null;
          id?: string;
          session_id?: string;
          sort_order?: number;
        };
        Relationships: [];
      };
      session_types: {
        Row: {
          color: string;
          created_at: string;
          icon: string | null;
          id: string;
          is_archived: boolean;
          name: string;
          owner_id: string;
          requires_track: boolean;
          sort_order: number;
        };
        Insert: {
          color: string;
          created_at?: string;
          icon?: string | null;
          id?: string;
          is_archived?: boolean;
          name: string;
          owner_id: string;
          requires_track?: boolean;
          sort_order?: number;
        };
        Update: {
          color?: string;
          created_at?: string;
          icon?: string | null;
          id?: string;
          is_archived?: boolean;
          name?: string;
          owner_id?: string;
          requires_track?: boolean;
          sort_order?: number;
        };
        Relationships: [];
      };
      sessions: {
        Row: {
          workflow: string | null;
          goal: string | null;
          goal_achieved: boolean | null;
          handoff_next: string | null;
          starter_snapshot: Json | null;
          starter_run_id: string | null;
          worked_seconds: number | null;
          starter_output: Json | null;
          action_id: string | null;
          created_at: string;
          duration_seconds: number | null;
          ended_at: string | null;
          energy_rating: number | null;
          enjoyment_rating: number | null;
          id: string;
          improved: string | null;
          notes_md: string | null;
          planned_end: string | null;
          planned_start: string | null;
          progress_impact_rating: number | null;
          recurrence_id: string | null;
          session_type_id: string | null;
          started_at: string | null;
          status: string;
          still_broken: string | null;
          template_id: string | null;
          track_id: string | null;
        };
        Insert: {
          workflow?: string | null;
          goal?: string | null;
          goal_achieved?: boolean | null;
          handoff_next?: string | null;
          starter_snapshot?: Json | null;
          starter_run_id?: string | null;
          worked_seconds?: number | null;
          starter_output?: Json | null;
          action_id?: string | null;
          created_at?: string;
          duration_seconds?: number | null;
          ended_at?: string | null;
          energy_rating?: number | null;
          enjoyment_rating?: number | null;
          id?: string;
          improved?: string | null;
          notes_md?: string | null;
          planned_end?: string | null;
          planned_start?: string | null;
          progress_impact_rating?: number | null;
          recurrence_id?: string | null;
          session_type_id?: string | null;
          started_at?: string | null;
          status?: string;
          still_broken?: string | null;
          template_id?: string | null;
          track_id?: string | null;
        };
        Update: {
          workflow?: string | null;
          goal?: string | null;
          goal_achieved?: boolean | null;
          handoff_next?: string | null;
          starter_snapshot?: Json | null;
          starter_run_id?: string | null;
          worked_seconds?: number | null;
          starter_output?: Json | null;
          action_id?: string | null;
          created_at?: string;
          duration_seconds?: number | null;
          ended_at?: string | null;
          energy_rating?: number | null;
          enjoyment_rating?: number | null;
          id?: string;
          improved?: string | null;
          notes_md?: string | null;
          planned_end?: string | null;
          planned_start?: string | null;
          progress_impact_rating?: number | null;
          recurrence_id?: string | null;
          session_type_id?: string | null;
          started_at?: string | null;
          status?: string;
          still_broken?: string | null;
          template_id?: string | null;
          track_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "sessions_action_id_fkey";
            columns: ["action_id"];
            isOneToOne: false;
            referencedRelation: "actions";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sessions_track_id_fkey";
            columns: ["track_id"];
            isOneToOne: false;
            referencedRelation: "tracks";
            referencedColumns: ["id"];
          },
        ];
      };
      track_finishing_steps: {
        Row: {
          completed_at: string | null;
          step_key: string;
          track_id: string;
        };
        Insert: {
          completed_at?: string | null;
          step_key: string;
          track_id: string;
        };
        Update: {
          completed_at?: string | null;
          step_key?: string;
          track_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "track_finishing_steps_track_id_fkey";
            columns: ["track_id"];
            isOneToOne: false;
            referencedRelation: "tracks";
            referencedColumns: ["id"];
          },
        ];
      };
      track_step_notes: {
        Row: {
          content: string | null;
          created_at: string;
          id: string;
          image_height: number | null;
          image_path: string | null;
          image_width: number | null;
          kind: string;
          step_key: string;
          title: string;
          track_id: string;
          updated_at: string;
          variation_id: string | null;
        };
        Insert: {
          content?: string | null;
          created_at?: string;
          id?: string;
          image_height?: number | null;
          image_path?: string | null;
          image_width?: number | null;
          kind: string;
          step_key: string;
          title?: string;
          track_id: string;
          updated_at?: string;
          variation_id?: string | null;
        };
        Update: {
          content?: string | null;
          created_at?: string;
          id?: string;
          image_height?: number | null;
          image_path?: string | null;
          image_width?: number | null;
          kind?: string;
          step_key?: string;
          title?: string;
          track_id?: string;
          updated_at?: string;
          variation_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "track_step_notes_track_id_fkey";
            columns: ["track_id"];
            isOneToOne: false;
            referencedRelation: "tracks";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "track_step_notes_variation_id_fkey";
            columns: ["variation_id"];
            isOneToOne: false;
            referencedRelation: "track_variations";
            referencedColumns: ["id"];
          },
        ];
      };
      track_estimates: {
        Row: {
          created_at: string;
          hours: number;
          id: string;
          session_id: string | null;
          track_id: string;
        };
        Insert: {
          created_at?: string;
          hours: number;
          id?: string;
          session_id?: string | null;
          track_id: string;
        };
        Update: {
          created_at?: string;
          hours?: number;
          id?: string;
          session_id?: string | null;
          track_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "track_estimates_track_id_fkey";
            columns: ["track_id"];
            isOneToOne: false;
            referencedRelation: "tracks";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "track_estimates_session_id_fkey";
            columns: ["session_id"];
            isOneToOne: false;
            referencedRelation: "sessions";
            referencedColumns: ["id"];
          },
        ];
      };
      track_sections: {
        Row: {
          bars: number | null;
          created_at: string;
          id: string;
          name: string;
          notes: string;
          sort_order: number;
          status: string;
          status_changed_at: string;
          track_id: string;
        };
        Insert: {
          bars?: number | null;
          created_at?: string;
          id?: string;
          name: string;
          notes?: string;
          sort_order?: number;
          status?: string;
          status_changed_at?: string;
          track_id: string;
        };
        Update: {
          bars?: number | null;
          created_at?: string;
          id?: string;
          name?: string;
          notes?: string;
          sort_order?: number;
          status?: string;
          status_changed_at?: string;
          track_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "track_sections_track_id_fkey";
            columns: ["track_id"];
            isOneToOne: false;
            referencedRelation: "tracks";
            referencedColumns: ["id"];
          },
        ];
      };
      track_palette_items: {
        Row: {
          category: string;
          created_at: string;
          id: string;
          name: string;
          required: boolean;
          section_id: string | null;
          sort_order: number;
          source: string;
          status: string;
          track_id: string;
        };
        Insert: {
          category: string;
          created_at?: string;
          id?: string;
          name: string;
          required?: boolean;
          section_id?: string | null;
          sort_order?: number;
          source?: string;
          status?: string;
          track_id: string;
        };
        Update: {
          category?: string;
          created_at?: string;
          id?: string;
          name?: string;
          required?: boolean;
          section_id?: string | null;
          sort_order?: number;
          source?: string;
          status?: string;
          track_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "track_palette_items_track_id_fkey";
            columns: ["track_id"];
            isOneToOne: false;
            referencedRelation: "tracks";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "track_palette_items_section_id_fkey";
            columns: ["section_id"];
            isOneToOne: false;
            referencedRelation: "track_sections";
            referencedColumns: ["id"];
          },
        ];
      };
      track_reference_sections: {
        Row: {
          bars: number | null;
          created_at: string;
          energy: number | null;
          id: string;
          name: string;
          notes: string;
          sort_order: number;
          track_id: string;
        };
        Insert: {
          bars?: number | null;
          created_at?: string;
          energy?: number | null;
          id?: string;
          name: string;
          notes?: string;
          sort_order?: number;
          track_id: string;
        };
        Update: {
          bars?: number | null;
          created_at?: string;
          energy?: number | null;
          id?: string;
          name?: string;
          notes?: string;
          sort_order?: number;
          track_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "track_reference_sections_track_id_fkey";
            columns: ["track_id"];
            isOneToOne: false;
            referencedRelation: "tracks";
            referencedColumns: ["id"];
          },
        ];
      };
      track_observations: {
        Row: {
          action_id: string | null;
          category: string;
          created_at: string;
          id: string;
          label: string;
          note: string;
          section_id: string | null;
          section_name: string;
          status: string;
          status_changed_at: string | null;
          time_seconds: number | null;
          track_id: string;
          version_id: string | null;
          version_label: string;
        };
        Insert: {
          action_id?: string | null;
          category: string;
          created_at?: string;
          id?: string;
          label: string;
          note?: string;
          section_id?: string | null;
          section_name?: string;
          status?: string;
          status_changed_at?: string | null;
          time_seconds?: number | null;
          track_id: string;
          version_id?: string | null;
          version_label?: string;
        };
        Update: {
          action_id?: string | null;
          category?: string;
          created_at?: string;
          id?: string;
          label?: string;
          note?: string;
          section_id?: string | null;
          section_name?: string;
          status?: string;
          status_changed_at?: string | null;
          time_seconds?: number | null;
          track_id?: string;
          version_id?: string | null;
          version_label?: string;
        };
        Relationships: [
          {
            foreignKeyName: "track_observations_track_id_fkey";
            columns: ["track_id"];
            isOneToOne: false;
            referencedRelation: "tracks";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "track_observations_version_id_fkey";
            columns: ["version_id"];
            isOneToOne: false;
            referencedRelation: "track_versions";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "track_observations_section_id_fkey";
            columns: ["section_id"];
            isOneToOne: false;
            referencedRelation: "track_sections";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "track_observations_action_id_fkey";
            columns: ["action_id"];
            isOneToOne: false;
            referencedRelation: "actions";
            referencedColumns: ["id"];
          },
        ];
      };
      track_listens: {
        Row: {
          id: string;
          listened_at: string;
          track_id: string;
          version_id: string | null;
        };
        Insert: {
          id?: string;
          listened_at?: string;
          track_id: string;
          version_id?: string | null;
        };
        Update: {
          id?: string;
          listened_at?: string;
          track_id?: string;
          version_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "track_listens_track_id_fkey";
            columns: ["track_id"];
            isOneToOne: false;
            referencedRelation: "tracks";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "track_listens_version_id_fkey";
            columns: ["version_id"];
            isOneToOne: false;
            referencedRelation: "track_versions";
            referencedColumns: ["id"];
          },
        ];
      };
      export_checks: {
        Row: {
          created_at: string;
          id: string;
          key: string;
          label: string;
          owner_id: string;
          sort_order: number;
        };
        Insert: {
          created_at?: string;
          id?: string;
          key: string;
          label: string;
          owner_id: string;
          sort_order?: number;
        };
        Update: {
          created_at?: string;
          id?: string;
          key?: string;
          label?: string;
          owner_id?: string;
          sort_order?: number;
        };
        Relationships: [
        ];
      };
      quick_capture_tags: {
        Row: {
          category: string;
          created_at: string;
          id: string;
          label: string;
          owner_id: string;
          sort_order: number;
        };
        Insert: {
          category: string;
          created_at?: string;
          id?: string;
          label: string;
          owner_id: string;
          sort_order?: number;
        };
        Update: {
          category?: string;
          created_at?: string;
          id?: string;
          label?: string;
          owner_id?: string;
          sort_order?: number;
        };
        Relationships: [
        ];
      };
      track_export_checks: {
        Row: {
          check_key: string;
          checked_at: string;
          track_id: string;
        };
        Insert: {
          check_key: string;
          checked_at?: string;
          track_id: string;
        };
        Update: {
          check_key?: string;
          checked_at?: string;
          track_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "track_export_checks_track_id_fkey";
            columns: ["track_id"];
            isOneToOne: false;
            referencedRelation: "tracks";
            referencedColumns: ["id"];
          },
        ];
      };
      track_parked_ideas: {
        Row: {
          body: string;
          category: string | null;
          created_at: string;
          estimated_minutes: number | null;
          id: string;
          track_id: string;
        };
        Insert: {
          body: string;
          category?: string | null;
          created_at?: string;
          estimated_minutes?: number | null;
          id?: string;
          track_id: string;
        };
        Update: {
          body?: string;
          category?: string | null;
          created_at?: string;
          estimated_minutes?: number | null;
          id?: string;
          track_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "track_parked_ideas_track_id_fkey";
            columns: ["track_id"];
            isOneToOne: false;
            referencedRelation: "tracks";
            referencedColumns: ["id"];
          },
        ];
      };
      track_stages: {
        Row: {
          complete: boolean;
          percent: number | null;
          stage_key: string;
          track_id: string;
        };
        Insert: {
          complete?: boolean;
          percent?: number | null;
          stage_key: string;
          track_id: string;
        };
        Update: {
          complete?: boolean;
          percent?: number | null;
          stage_key?: string;
          track_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "track_stages_track_id_fkey";
            columns: ["track_id"];
            isOneToOne: false;
            referencedRelation: "tracks";
            referencedColumns: ["id"];
          },
        ];
      };
      track_variations: {
        Row: {
          created_at: string;
          id: string;
          name: string;
          track_id: string;
        };
        Insert: {
          created_at?: string;
          id?: string;
          name: string;
          track_id: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          name?: string;
          track_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "track_variations_track_id_fkey";
            columns: ["track_id"];
            isOneToOne: false;
            referencedRelation: "tracks";
            referencedColumns: ["id"];
          },
        ];
      };
      track_variation_steps: {
        Row: {
          completed_at: string | null;
          step_key: string;
          variation_id: string;
        };
        Insert: {
          completed_at?: string | null;
          step_key: string;
          variation_id: string;
        };
        Update: {
          completed_at?: string | null;
          step_key?: string;
          variation_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "track_variation_steps_variation_id_fkey";
            columns: ["variation_id"];
            isOneToOne: false;
            referencedRelation: "track_variations";
            referencedColumns: ["id"];
          },
        ];
      };
      library_loop_stacks: {
        Row: {
          artwork_url: string | null;
          bars: number | null;
          bpm: number | null;
          components: Json;
          created_at: string;
          favorite: boolean;
          id: string;
          music_key: string | null;
          name: string;
          notes: string;
          owner_id: string;
          preview_path: string | null;
          source_path: string | null;
          source_project: string | null;
          updated_at: string;
        };
        Insert: {
          artwork_url?: string | null;
          bars?: number | null;
          bpm?: number | null;
          components?: Json;
          created_at?: string;
          favorite?: boolean;
          id?: string;
          music_key?: string | null;
          name: string;
          notes?: string;
          owner_id: string;
          preview_path?: string | null;
          source_path?: string | null;
          source_project?: string | null;
          updated_at?: string;
        };
        Update: {
          artwork_url?: string | null;
          bars?: number | null;
          bpm?: number | null;
          components?: Json;
          created_at?: string;
          favorite?: boolean;
          id?: string;
          music_key?: string | null;
          name?: string;
          notes?: string;
          owner_id?: string;
          preview_path?: string | null;
          source_path?: string | null;
          source_project?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };

      library_presets: {
        Row: {
          artwork_url: string | null;
          category: string;
          core: boolean;
          created_at: string;
          favorite: boolean;
          id: string;
          name: string;
          notes: string;
          owner_id: string;
          plugin: string | null;
          preset_path: string | null;
          preview_path: string | null;
          source_project: string | null;
          updated_at: string;
        };
        Insert: {
          artwork_url?: string | null;
          category?: string;
          core?: boolean;
          created_at?: string;
          favorite?: boolean;
          id?: string;
          name: string;
          notes?: string;
          owner_id: string;
          plugin?: string | null;
          preset_path?: string | null;
          preview_path?: string | null;
          source_project?: string | null;
          updated_at?: string;
        };
        Update: {
          artwork_url?: string | null;
          category?: string;
          core?: boolean;
          created_at?: string;
          favorite?: boolean;
          id?: string;
          name?: string;
          notes?: string;
          owner_id?: string;
          plugin?: string | null;
          preset_path?: string | null;
          preview_path?: string | null;
          source_project?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };

      library_collections: {
        Row: {
          artwork_url: string | null;
          created_at: string;
          description: string | null;
          id: string;
          name: string;
          owner_id: string;
          position: number;
          updated_at: string;
        };
        Insert: {
          artwork_url?: string | null;
          created_at?: string;
          description?: string | null;
          id?: string;
          name: string;
          owner_id: string;
          position?: number;
          updated_at?: string;
        };
        Update: {
          artwork_url?: string | null;
          created_at?: string;
          description?: string | null;
          id?: string;
          name?: string;
          owner_id?: string;
          position?: number;
          updated_at?: string;
        };
        Relationships: [];
      };

      library_collection_items: {
        Row: {
          collection_id: string;
          created_at: string;
          id: string;
          loop_stack_id: string | null;
          position: number;
          preset_id: string | null;
        };
        Insert: {
          collection_id: string;
          created_at?: string;
          id?: string;
          loop_stack_id?: string | null;
          position?: number;
          preset_id?: string | null;
        };
        Update: {
          collection_id?: string;
          created_at?: string;
          id?: string;
          loop_stack_id?: string | null;
          position?: number;
          preset_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "library_collection_items_collection_id_fkey";
            columns: ["collection_id"];
            isOneToOne: false;
            referencedRelation: "library_collections";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "library_collection_items_loop_stack_id_fkey";
            columns: ["loop_stack_id"];
            isOneToOne: false;
            referencedRelation: "library_loop_stacks";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "library_collection_items_preset_id_fkey";
            columns: ["preset_id"];
            isOneToOne: false;
            referencedRelation: "library_presets";
            referencedColumns: ["id"];
          },
        ];
      };

      resource_category_order: {
        Row: {
          category_id: string;
          owner_id: string;
          sort_order: number;
        };
        Insert: {
          category_id: string;
          owner_id: string;
          sort_order: number;
        };
        Update: {
          category_id?: string;
          owner_id?: string;
          sort_order?: number;
        };
        Relationships: [];
      };
      resources: {
        Row: {
          archived_at: string | null;
          bookmarked: boolean;
          category_id: string;
          content: string | null;
          created_at: string;
          description: string;
          featured: boolean;
          id: string;
          owner_id: string;
          pinned_at: string | null;
          rating: number | null;
          read_minutes: number;
          source_kind: string;
          storage_path: string | null;
          tags: string[];
          thumbnail_url: string | null;
          title: string;
          type: string;
          updated_at: string;
          url: string | null;
        };
        Insert: {
          archived_at?: string | null;
          bookmarked?: boolean;
          category_id: string;
          content?: string | null;
          created_at?: string;
          description?: string;
          featured?: boolean;
          id?: string;
          owner_id: string;
          pinned_at?: string | null;
          rating?: number | null;
          read_minutes?: number;
          source_kind: string;
          storage_path?: string | null;
          tags?: string[];
          thumbnail_url?: string | null;
          title: string;
          type: string;
          updated_at?: string;
          url?: string | null;
        };
        Update: {
          archived_at?: string | null;
          bookmarked?: boolean;
          category_id?: string;
          content?: string | null;
          created_at?: string;
          description?: string;
          featured?: boolean;
          id?: string;
          owner_id?: string;
          pinned_at?: string | null;
          rating?: number | null;
          read_minutes?: number;
          source_kind?: string;
          storage_path?: string | null;
          tags?: string[];
          thumbnail_url?: string | null;
          title?: string;
          type?: string;
          updated_at?: string;
          url?: string | null;
        };
        Relationships: [];
      };
      suno_candidates: {
        Row: {
          created_at: string;
          decision: string;
          decision_note: string | null;
          experiment_id: string;
          id: string;
          mine_timestamp_end: number | null;
          mine_timestamp_start: number | null;
          version_id: string | null;
        };
        Insert: {
          created_at?: string;
          decision?: string;
          decision_note?: string | null;
          experiment_id: string;
          id?: string;
          mine_timestamp_end?: number | null;
          mine_timestamp_start?: number | null;
          version_id?: string | null;
        };
        Update: {
          created_at?: string;
          decision?: string;
          decision_note?: string | null;
          experiment_id?: string;
          id?: string;
          mine_timestamp_end?: number | null;
          mine_timestamp_start?: number | null;
          version_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "suno_candidates_experiment_id_fkey";
            columns: ["experiment_id"];
            isOneToOne: false;
            referencedRelation: "suno_experiments";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "suno_candidates_version_id_fkey";
            columns: ["version_id"];
            isOneToOne: false;
            referencedRelation: "track_versions";
            referencedColumns: ["id"];
          },
        ];
      };
      suno_experiments: {
        Row: {
          action_id: string | null;
          closed_at: string | null;
          created_at: string;
          external_job_id: string | null;
          goal: string;
          id: string;
          outcome_note: string | null;
          owner_id: string;
          prompt: string | null;
          source_version_id: string | null;
          status: string;
          track_id: string;
        };
        Insert: {
          action_id?: string | null;
          closed_at?: string | null;
          created_at?: string;
          external_job_id?: string | null;
          goal: string;
          id?: string;
          outcome_note?: string | null;
          owner_id: string;
          prompt?: string | null;
          source_version_id?: string | null;
          status?: string;
          track_id: string;
        };
        Update: {
          action_id?: string | null;
          closed_at?: string | null;
          created_at?: string;
          external_job_id?: string | null;
          goal?: string;
          id?: string;
          outcome_note?: string | null;
          owner_id?: string;
          prompt?: string | null;
          source_version_id?: string | null;
          status?: string;
          track_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "suno_experiments_action_id_fkey";
            columns: ["action_id"];
            isOneToOne: false;
            referencedRelation: "actions";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "suno_experiments_source_version_id_fkey";
            columns: ["source_version_id"];
            isOneToOne: false;
            referencedRelation: "track_versions";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "suno_experiments_track_id_fkey";
            columns: ["track_id"];
            isOneToOne: false;
            referencedRelation: "tracks";
            referencedColumns: ["id"];
          },
        ];
      };
      track_versions: {
        Row: {
          created_at: string;
          duration_seconds: number | null;
          experiment_id: string | null;
          id: string;
          kind: string;
          label: string;
          notes: string | null;
          parent_version_id: string | null;
          review_status: string;
          source: string;
          storage_path: string;
          suno_url: string | null;
          track_id: string;
        };
        Insert: {
          created_at?: string;
          duration_seconds?: number | null;
          experiment_id?: string | null;
          id?: string;
          kind?: string;
          label: string;
          notes?: string | null;
          parent_version_id?: string | null;
          review_status?: string;
          source?: string;
          storage_path: string;
          suno_url?: string | null;
          track_id: string;
        };
        Update: {
          created_at?: string;
          duration_seconds?: number | null;
          experiment_id?: string | null;
          id?: string;
          kind?: string;
          label?: string;
          notes?: string | null;
          parent_version_id?: string | null;
          review_status?: string;
          source?: string;
          storage_path?: string;
          suno_url?: string | null;
          track_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "track_versions_experiment_id_fkey";
            columns: ["experiment_id"];
            isOneToOne: false;
            referencedRelation: "suno_experiments";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "track_versions_parent_version_id_fkey";
            columns: ["parent_version_id"];
            isOneToOne: false;
            referencedRelation: "track_versions";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "track_versions_track_id_fkey";
            columns: ["track_id"];
            isOneToOne: false;
            referencedRelation: "tracks";
            referencedColumns: ["id"];
          },
        ];
      };
      tracks: {
        Row: {
          completion_mode_at: string | null;
          finished_at: string | null;
          final_version_id: string | null;
          reference_name: string | null;
          milestone: string | null;
          album_id: string | null;
          als_file_path: string | null;
          bpm: number | null;
          cover_image_url: string | null;
          created_at: string;
          id: string;
          pin_order: number | null;
          pinned_at: string | null;
          last_worked_at: string | null;
          name: string;
          notes: string;
          owner_id: string;
          song_key: string | null;
          status: string;
          suno_status: string;
          tags: string[];
          updated_at: string;
        };
        Insert: {
          completion_mode_at?: string | null;
          finished_at?: string | null;
          final_version_id?: string | null;
          reference_name?: string | null;
          milestone?: string | null;
          album_id?: string | null;
          als_file_path?: string | null;
          bpm?: number | null;
          cover_image_url?: string | null;
          created_at?: string;
          id?: string;
          pin_order?: number | null;
          pinned_at?: string | null;
          last_worked_at?: string | null;
          name: string;
          notes?: string;
          owner_id: string;
          song_key?: string | null;
          status: string;
          suno_status?: string;
          tags?: string[];
          updated_at?: string;
        };
        Update: {
          completion_mode_at?: string | null;
          finished_at?: string | null;
          final_version_id?: string | null;
          reference_name?: string | null;
          milestone?: string | null;
          album_id?: string | null;
          als_file_path?: string | null;
          bpm?: number | null;
          cover_image_url?: string | null;
          created_at?: string;
          id?: string;
          pin_order?: number | null;
          pinned_at?: string | null;
          last_worked_at?: string | null;
          name?: string;
          notes?: string;
          owner_id?: string;
          song_key?: string | null;
          status?: string;
          suno_status?: string;
          tags?: string[];
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "tracks_album_id_fkey";
            columns: ["album_id"];
            isOneToOne: false;
            referencedRelation: "albums";
            referencedColumns: ["id"];
          },
        ];
      };
      weekly_reviews: {
        Row: {
          created_at: string;
          intention: string;
          owner_id: string;
          reflection: string;
          updated_at: string;
          week_start: string;
        };
        Insert: {
          created_at?: string;
          intention?: string;
          owner_id: string;
          reflection?: string;
          updated_at?: string;
          week_start: string;
        };
        Update: {
          created_at?: string;
          intention?: string;
          owner_id?: string;
          reflection?: string;
          updated_at?: string;
          week_start?: string;
        };
        Relationships: [];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      [_ in never]: never;
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};
