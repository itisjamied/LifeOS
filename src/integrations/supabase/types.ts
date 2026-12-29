import type { CalendarCategory, CalendarEvent, CalendarNote } from "@/lib/calendar-model";
import type { DailyPhoto } from "@/lib/daily-photo-model";

type CalendarTable<Row extends { id: string }> = {
  Row: Row;
  Insert: Omit<Row, "id"> & { id?: string };
  Update: Partial<Row>;
  Relationships: [];
};

export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.5";
  };
  public: {
    Tables: {
      lifeos_records: {
        Row: {
          id: string;
          user_id: string;
          kind: string;
          key: string;
          date: string | null;
          payload: Json;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          kind: string;
          key: string;
          date?: string | null;
          payload: Json;
          updated_at?: string;
        };
        Update: { date?: string | null; payload?: Json; updated_at?: string };
        Relationships: [];
      };

      daily_photos: CalendarTable<DailyPhoto>;
      calendars: CalendarTable<CalendarCategory>;
      calendar_events: CalendarTable<CalendarEvent>;
      calendar_notes: CalendarTable<CalendarNote>;
      completions: {
        Row: {
          routine_intensity?: string;
          completed_at: string | null;
          completed_steps: Json;
          date: string;
          done: boolean;
          id: string;
          skipped: boolean;
          skipped_steps: Json;
          task_id: string;
          user_id: string;
        };
        Insert: {
          routine_intensity?: string;
          completed_at?: string | null;
          completed_steps?: Json;
          date: string;
          done?: boolean;
          id?: string;
          skipped?: boolean;
          skipped_steps?: Json;
          task_id: string;
          user_id: string;
        };
        Update: {
          routine_intensity?: string;
          completed_at?: string | null;
          completed_steps?: Json;
          date?: string;
          done?: boolean;
          id?: string;
          skipped?: boolean;
          skipped_steps?: Json;
          task_id?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "completions_task_id_fkey";
            columns: ["task_id"];
            isOneToOne: false;
            referencedRelation: "tasks";
            referencedColumns: ["id"];
          },
        ];
      };
      journal_attachments: {
        Row: {
          created_at: string;
          file_name: string;
          file_size: number;
          id: string;
          mime_type: string;
          note_id: string;
          storage_path: string;
          user_id: string;
        };
        Insert: {
          created_at?: string;
          file_name: string;
          file_size?: number;
          id?: string;
          mime_type?: string;
          note_id: string;
          storage_path: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          file_name?: string;
          file_size?: number;
          id?: string;
          mime_type?: string;
          note_id?: string;
          storage_path?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "journal_attachments_note_id_fkey";
            columns: ["note_id"];
            isOneToOne: false;
            referencedRelation: "journal_notes";
            referencedColumns: ["id"];
          },
        ];
      };
      journal_folders: {
        Row: {
          created_at: string;
          id: string;
          name: string;
          sort_order: number;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          created_at?: string;
          id?: string;
          name: string;
          sort_order?: number;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          name?: string;
          sort_order?: number;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      journal_note_pages: {
        Row: {
          content_html: string;
          content_text: string;
          created_at: string;
          entry_date: string;
          entry_time: string;
          heading: string;
          id: string;
          note_id: string;
          sort_order: number;
          title: string;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          content_html?: string;
          content_text?: string;
          created_at?: string;
          entry_date?: string;
          entry_time?: string;
          heading?: string;
          id?: string;
          note_id: string;
          sort_order?: number;
          title?: string;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          content_html?: string;
          content_text?: string;
          created_at?: string;
          entry_date?: string;
          entry_time?: string;
          heading?: string;
          id?: string;
          note_id?: string;
          sort_order?: number;
          title?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "journal_note_pages_note_id_fkey";
            columns: ["note_id"];
            isOneToOne: false;
            referencedRelation: "journal_notes";
            referencedColumns: ["id"];
          },
        ];
      };
      journal_notes: {
        Row: {
          content_html: string;
          content_text: string;
          created_at: string;
          entry_date: string;
          entry_time: string;
          folder_id: string | null;
          id: string;
          tags: string[];
          title: string;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          content_html?: string;
          content_text?: string;
          created_at?: string;
          entry_date?: string;
          entry_time?: string;
          folder_id?: string | null;
          id?: string;
          tags?: string[];
          title?: string;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          content_html?: string;
          content_text?: string;
          created_at?: string;
          entry_date?: string;
          entry_time?: string;
          folder_id?: string | null;
          id?: string;
          tags?: string[];
          title?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "journal_notes_folder_id_fkey";
            columns: ["folder_id"];
            isOneToOne: false;
            referencedRelation: "journal_folders";
            referencedColumns: ["id"];
          },
        ];
      };
      weekly_goals: {
        Row: {
          created_at: string;
          daily_goals: Json;
          id: string;
          intention: string;
          updated_at: string;
          user_id: string;
          week_start: string;
        };
        Insert: {
          created_at?: string;
          daily_goals?: Json;
          id?: string;
          intention?: string;
          updated_at?: string;
          user_id: string;
          week_start: string;
        };
        Update: {
          created_at?: string;
          daily_goals?: Json;
          id?: string;
          intention?: string;
          updated_at?: string;
          user_id?: string;
          week_start?: string;
        };
        Relationships: [];
      };
      profiles: {
        Row: {
          created_at: string;
          display_name: string | null;
          id: string;
          routine_start_date: string;
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          display_name?: string | null;
          id: string;
          routine_start_date?: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          display_name?: string | null;
          id?: string;
          routine_start_date?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      task_schedule: {
        Row: {
          id: string;
          schedule_slot: number;
          task_id: string;
          user_id: string;
          variant_id: string | null;
        };
        Insert: {
          id?: string;
          schedule_slot: number;
          task_id: string;
          user_id: string;
          variant_id?: string | null;
        };
        Update: {
          id?: string;
          schedule_slot?: number;
          task_id?: string;
          user_id?: string;
          variant_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "task_schedule_task_id_fkey";
            columns: ["task_id"];
            isOneToOne: false;
            referencedRelation: "tasks";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "task_schedule_variant_id_fkey";
            columns: ["variant_id"];
            isOneToOne: false;
            referencedRelation: "task_variants";
            referencedColumns: ["id"];
          },
        ];
      };
      task_variants: {
        Row: {
          recurrence: Json | null;
          duration_minutes: number | null;
          start_time: string | null;
          show_on_calendar: boolean | null;
          description: string;
          optional_steps: Json;
          low_energy_steps: Json;
          recovery_steps: Json;

          id: string;
          label: string;
          sort_order: number;
          steps: Json;
          symbol: string;
          task_id: string;
          user_id: string;
        };
        Insert: {
          recurrence?: Json | null;
          duration_minutes?: number | null;
          start_time?: string | null;
          show_on_calendar?: boolean | null;
          description?: string;
          optional_steps?: Json;
          low_energy_steps?: Json;
          recovery_steps?: Json;

          id?: string;
          label: string;
          sort_order?: number;
          steps?: Json;
          symbol: string;
          task_id: string;
          user_id: string;
        };
        Update: {
          recurrence?: Json | null;
          duration_minutes?: number | null;
          start_time?: string | null;
          show_on_calendar?: boolean | null;
          description?: string;
          optional_steps?: Json;
          low_energy_steps?: Json;
          recovery_steps?: Json;

          id?: string;
          label?: string;
          sort_order?: number;
          steps?: Json;
          symbol?: string;
          task_id?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "task_variants_task_id_fkey";
            columns: ["task_id"];
            isOneToOne: false;
            referencedRelation: "tasks";
            referencedColumns: ["id"];
          },
        ];
      };
      tasks: {
        Row: {
          seed_key: string | null;
          category: string;
          show_on_calendar: boolean;
          duration_minutes: number | null;
          start_time: string | null;
          recurrence: Json | null;
          essential: boolean;
          enabled: boolean;

          color: string;
          created_at: string;
          id: string;
          name: string;
          sort_order: number;
          time_of_day: string;
          user_id: string;
        };
        Insert: {
          seed_key?: string | null;
          category?: string;
          show_on_calendar?: boolean;
          duration_minutes?: number | null;
          start_time?: string | null;
          recurrence?: Json | null;
          essential?: boolean;
          enabled?: boolean;

          color?: string;
          created_at?: string;
          id?: string;
          name: string;
          sort_order?: number;
          time_of_day?: string;
          user_id: string;
        };
        Update: {
          seed_key?: string | null;
          category?: string;
          show_on_calendar?: boolean;
          duration_minutes?: number | null;
          start_time?: string | null;
          recurrence?: Json | null;
          essential?: boolean;
          enabled?: boolean;

          color?: string;
          created_at?: string;
          id?: string;
          name?: string;
          sort_order?: number;
          time_of_day?: string;
          user_id?: string;
        };
        Relationships: [];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      patch_lifeos_day: {
        Args: { day: string; patch: Json };
        Returns: Database["public"]["Tables"]["lifeos_records"]["Row"][];
      };
      save_habit_completion: {
        Args: {
          habit_id: string;
          occurrence_date: string;
          completed: Json;
          omitted: Json;
          is_done: boolean;
          is_skipped: boolean;
          intensity?: string;
        };
        Returns: Database["public"]["Tables"]["completions"]["Row"][];
      };
      set_curriculum_active: { Args: { record_id: string; enabled: boolean }; Returns: undefined };
      initialize_2027: { Args: { library: Json; plans: Json }; Returns: number };
      save_calendar_schedule_appearance: {
        Args: { replacement: Json; related_event_ids: string[] };
        Returns: CalendarEvent[];
      };
      import_calendar: { Args: { payload: Json }; Returns: Json };
      save_calendar_occurrence: {
        Args: { series_id: string; occurrence_date: string; replacement: Json };
        Returns: undefined;
      };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  public: {
    Enums: {},
  },
} as const;
