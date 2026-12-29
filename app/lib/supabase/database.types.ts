// Generated from ViVu migrations by supabase/learning/generate-local-types.mjs.
// Regenerate with the Supabase CLI against the deployed staging schema when available.
// Foreign-key metadata includes same-schema relations; grants, RLS and cross-schema FKs remain SQL authority.
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];
export type Database = {
  public: {
    Tables: {
      "trips": {
        Row: {
          "id": string;
          "doc": Json;
          "invite": string | null;
          "expires": string | null;
        };
        Insert: {
          "id": string;
          "doc": Json;
          "invite"?: string | null;
          "expires"?: string | null;
        };
        Update: {
          "id"?: string;
          "doc"?: Json;
          "invite"?: string | null;
          "expires"?: string | null;
        };
        Relationships: [
        ];
      };
    };
    Views: Record<never, never>;
    Functions: {
      demo_trip: { Args: { p_op: string; p_payload: Json }; Returns: Json };
      feedback: { Args: { op: string; payload: Json }; Returns: Json };
      is_vivu_admin: { Args: Record<PropertyKey, never>; Returns: boolean };
      packing: { Args: { p_op: string; p_trip: string; p_payload: Json }; Returns: Json };
      require_vivu_admin: { Args: Record<PropertyKey, never>; Returns: undefined };
      travel: { Args: { op: string; payload: Json }; Returns: Json };
      trip_membership: { Args: { op: string; payload: Json }; Returns: Json };
      vivu_admin: { Args: { op: string; payload: Json }; Returns: Json };
      vivu_feature_enabled: { Args: { p_key: string }; Returns: boolean };
    };
    Enums: Record<never, never>;
    CompositeTypes: Record<never, never>;
  };
  vivu: {
    Tables: {
      "activities": {
        Row: {
          "trip_id": string;
          "activity_key": string;
          "name": string;
          "activity_date": string;
          "activity_time": string | null;
          "place": string;
          "note": string;
          "source_order": number;
          "place_name": string | null;
        };
        Insert: {
          "trip_id": string;
          "activity_key": string;
          "name": string;
          "activity_date": string;
          "activity_time"?: string | null;
          "place"?: string;
          "note"?: string;
          "source_order": number;
          "place_name"?: string | null;
        };
        Update: {
          "trip_id"?: string;
          "activity_key"?: string;
          "name"?: string;
          "activity_date"?: string;
          "activity_time"?: string | null;
          "place"?: string;
          "note"?: string;
          "source_order"?: number;
          "place_name"?: string | null;
        };
        Relationships: [
          { foreignKeyName: "activities_trip_id_fkey"; columns: ["trip_id"]; isOneToOne: false; referencedRelation: "trips"; referencedColumns: ["id"] },
        ];
      };
      "admin_audit": {
        Row: {
          "id": string;
          "actor": string | null;
          "action": string;
          "target_id": string | null;
          "created_at": string;
        };
        Insert: {
          "id"?: string;
          "actor"?: string | null;
          "action": string;
          "target_id"?: string | null;
          "created_at"?: string;
        };
        Update: {
          "id"?: string;
          "actor"?: string | null;
          "action"?: string;
          "target_id"?: string | null;
          "created_at"?: string;
        };
        Relationships: [
        ];
      };
      "admin_settings": {
        Row: {
          "singleton": boolean;
          "feedback_enabled": boolean;
          "demo_trips_enabled": boolean;
          "revision": number;
        };
        Insert: {
          "singleton"?: boolean;
          "feedback_enabled"?: boolean;
          "demo_trips_enabled"?: boolean;
          "revision"?: number;
        };
        Update: {
          "singleton"?: boolean;
          "feedback_enabled"?: boolean;
          "demo_trips_enabled"?: boolean;
          "revision"?: number;
        };
        Relationships: [
        ];
      };
      "admin_trip_reviews": {
        Row: {
          "trip_id": string;
          "state": string;
          "note": string;
          "revision": number;
          "updated_at": string;
        };
        Insert: {
          "trip_id": string;
          "state": string;
          "note"?: string;
          "revision": number;
          "updated_at"?: string;
        };
        Update: {
          "trip_id"?: string;
          "state"?: string;
          "note"?: string;
          "revision"?: number;
          "updated_at"?: string;
        };
        Relationships: [
          { foreignKeyName: "admin_trip_reviews_trip_id_fkey"; columns: ["trip_id"]; isOneToOne: true; referencedRelation: "trips"; referencedColumns: ["id"] },
        ];
      };
      "admin_user_reviews": {
        Row: {
          "user_id": string;
          "state": string;
          "note": string;
          "revision": number;
          "updated_at": string;
        };
        Insert: {
          "user_id": string;
          "state": string;
          "note"?: string;
          "revision": number;
          "updated_at"?: string;
        };
        Update: {
          "user_id"?: string;
          "state"?: string;
          "note"?: string;
          "revision"?: number;
          "updated_at"?: string;
        };
        Relationships: [
        ];
      };
      "admin_users": {
        Row: {
          "user_id": string;
          "granted_at": string;
        };
        Insert: {
          "user_id": string;
          "granted_at"?: string;
        };
        Update: {
          "user_id"?: string;
          "granted_at"?: string;
        };
        Relationships: [
        ];
      };
      "demo_trip_copies": {
        Row: {
          "user_id": string;
          "request_id": string;
          "trip_id": string;
        };
        Insert: {
          "user_id": string;
          "request_id": string;
          "trip_id": string;
        };
        Update: {
          "user_id"?: string;
          "request_id"?: string;
          "trip_id"?: string;
        };
        Relationships: [
        ];
      };
      "demo_trip_templates": {
        Row: {
          "key": string;
          "enabled": boolean;
          "version": number;
          "doc": Json;
          "updated_at": string;
        };
        Insert: {
          "key": string;
          "enabled"?: boolean;
          "version"?: number;
          "doc": Json;
          "updated_at"?: string;
        };
        Update: {
          "key"?: string;
          "enabled"?: boolean;
          "version"?: number;
          "doc"?: Json;
          "updated_at"?: string;
        };
        Relationships: [
        ];
      };
      "expense_categories": {
        Row: {
          "code": string;
          "label": string;
        };
        Insert: {
          "code": string;
          "label": string;
        };
        Update: {
          "code"?: string;
          "label"?: string;
        };
        Relationships: [
        ];
      };
      "expense_shares": {
        Row: {
          "trip_id": string;
          "expense_key": string;
          "member_key": string;
          "share_order": number;
          "amount_vnd": number;
        };
        Insert: {
          "trip_id": string;
          "expense_key": string;
          "member_key": string;
          "share_order": number;
          "amount_vnd": number;
        };
        Update: {
          "trip_id"?: string;
          "expense_key"?: string;
          "member_key"?: string;
          "share_order"?: number;
          "amount_vnd"?: number;
        };
        Relationships: [
          { foreignKeyName: "expense_shares_trip_id_expense_key_fkey"; columns: ["trip_id","expense_key"]; isOneToOne: false; referencedRelation: "expenses"; referencedColumns: ["trip_id","expense_key"] },
          { foreignKeyName: "expense_shares_trip_id_member_key_fkey"; columns: ["trip_id","member_key"]; isOneToOne: false; referencedRelation: "trip_members"; referencedColumns: ["trip_id","member_key"] },
        ];
      };
      "expenses": {
        Row: {
          "trip_id": string;
          "expense_key": string;
          "name": string;
          "expense_date": string;
          "amount_vnd": number;
          "category_code": string;
          "category_raw": string | null;
          "payer_key": string;
          "author_key": string;
          "source_order": number;
        };
        Insert: {
          "trip_id": string;
          "expense_key": string;
          "name": string;
          "expense_date": string;
          "amount_vnd": number;
          "category_code": string;
          "category_raw"?: string | null;
          "payer_key": string;
          "author_key": string;
          "source_order": number;
        };
        Update: {
          "trip_id"?: string;
          "expense_key"?: string;
          "name"?: string;
          "expense_date"?: string;
          "amount_vnd"?: number;
          "category_code"?: string;
          "category_raw"?: string | null;
          "payer_key"?: string;
          "author_key"?: string;
          "source_order"?: number;
        };
        Relationships: [
          { foreignKeyName: "expenses_category_code_fkey"; columns: ["category_code"]; isOneToOne: false; referencedRelation: "expense_categories"; referencedColumns: ["code"] },
          { foreignKeyName: "expenses_trip_id_author_key_fkey"; columns: ["trip_id","author_key"]; isOneToOne: false; referencedRelation: "trip_members"; referencedColumns: ["trip_id","member_key"] },
          { foreignKeyName: "expenses_trip_id_fkey"; columns: ["trip_id"]; isOneToOne: false; referencedRelation: "trips"; referencedColumns: ["id"] },
          { foreignKeyName: "expenses_trip_id_payer_key_fkey"; columns: ["trip_id","payer_key"]; isOneToOne: false; referencedRelation: "trip_members"; referencedColumns: ["trip_id","member_key"] },
        ];
      };
      "favorite_trips": {
        Row: {
          "user_id": string;
          "trip_id": string;
          "created_at": string;
        };
        Insert: {
          "user_id": string;
          "trip_id": string;
          "created_at"?: string;
        };
        Update: {
          "user_id"?: string;
          "trip_id"?: string;
          "created_at"?: string;
        };
        Relationships: [
          { foreignKeyName: "favorite_trips_trip_id_fkey"; columns: ["trip_id"]; isOneToOne: false; referencedRelation: "trips"; referencedColumns: ["id"] },
          { foreignKeyName: "favorite_trips_user_id_fkey"; columns: ["user_id"]; isOneToOne: false; referencedRelation: "profiles"; referencedColumns: ["user_id"] },
        ];
      };
      "feedback_reports": {
        Row: {
          "id": string;
          "user_id": string;
          "request_id": string;
          "category": string;
          "title": string;
          "message": string;
          "status": string;
          "created_at": string;
          "updated_at": string;
          "status_updated_by": string | null;
        };
        Insert: {
          "id"?: string;
          "user_id": string;
          "request_id": string;
          "category": string;
          "title": string;
          "message": string;
          "status"?: string;
          "created_at"?: string;
          "updated_at"?: string;
          "status_updated_by"?: string | null;
        };
        Update: {
          "id"?: string;
          "user_id"?: string;
          "request_id"?: string;
          "category"?: string;
          "title"?: string;
          "message"?: string;
          "status"?: string;
          "created_at"?: string;
          "updated_at"?: string;
          "status_updated_by"?: string | null;
        };
        Relationships: [
        ];
      };
      "packing_items": {
        Row: {
          "trip_id": string;
          "user_id": string;
          "id": string;
          "label": string;
          "category": string;
          "done": boolean;
          "created_at": string;
        };
        Insert: {
          "trip_id": string;
          "user_id": string;
          "id": string;
          "label": string;
          "category": string;
          "done"?: boolean;
          "created_at"?: string;
        };
        Update: {
          "trip_id"?: string;
          "user_id"?: string;
          "id"?: string;
          "label"?: string;
          "category"?: string;
          "done"?: boolean;
          "created_at"?: string;
        };
        Relationships: [
          { foreignKeyName: "packing_items_trip_id_fkey"; columns: ["trip_id"]; isOneToOne: false; referencedRelation: "trips"; referencedColumns: ["id"] },
        ];
      };
      "profiles": {
        Row: {
          "user_id": string;
          "display_name": string;
          "avatar_url": string | null;
        };
        Insert: {
          "user_id": string;
          "display_name": string;
          "avatar_url"?: string | null;
        };
        Update: {
          "user_id"?: string;
          "display_name"?: string;
          "avatar_url"?: string | null;
        };
        Relationships: [
        ];
      };
      "settlements": {
        Row: {
          "trip_id": string;
          "source_order": number;
          "from_key": string;
          "to_key": string;
          "amount_vnd": number;
          "recorded_at": string | null;
        };
        Insert: {
          "trip_id": string;
          "source_order": number;
          "from_key": string;
          "to_key": string;
          "amount_vnd": number;
          "recorded_at"?: string | null;
        };
        Update: {
          "trip_id"?: string;
          "source_order"?: number;
          "from_key"?: string;
          "to_key"?: string;
          "amount_vnd"?: number;
          "recorded_at"?: string | null;
        };
        Relationships: [
          { foreignKeyName: "settlements_trip_id_fkey"; columns: ["trip_id"]; isOneToOne: false; referencedRelation: "trips"; referencedColumns: ["id"] },
          { foreignKeyName: "settlements_trip_id_from_key_fkey"; columns: ["trip_id","from_key"]; isOneToOne: false; referencedRelation: "trip_members"; referencedColumns: ["trip_id","member_key"] },
          { foreignKeyName: "settlements_trip_id_to_key_fkey"; columns: ["trip_id","to_key"]; isOneToOne: false; referencedRelation: "trip_members"; referencedColumns: ["trip_id","member_key"] },
        ];
      };
      "trip_invites": {
        Row: {
          "token": string;
          "trip_id": string;
          "created_by_key": string;
          "created_at": string | null;
          "expires_at": string;
          "revoked_at": string | null;
        };
        Insert: {
          "token": string;
          "trip_id": string;
          "created_by_key": string;
          "created_at"?: string | null;
          "expires_at": string;
          "revoked_at"?: string | null;
        };
        Update: {
          "token"?: string;
          "trip_id"?: string;
          "created_by_key"?: string;
          "created_at"?: string | null;
          "expires_at"?: string;
          "revoked_at"?: string | null;
        };
        Relationships: [
          { foreignKeyName: "trip_invites_trip_id_created_by_key_fkey"; columns: ["trip_id","created_by_key"]; isOneToOne: false; referencedRelation: "trip_members"; referencedColumns: ["trip_id","member_key"] },
          { foreignKeyName: "trip_invites_trip_id_fkey"; columns: ["trip_id"]; isOneToOne: false; referencedRelation: "trips"; referencedColumns: ["id"] },
        ];
      };
      "trip_members": {
        Row: {
          "trip_id": string;
          "member_key": string;
          "profile_id": string | null;
          "display_name": string;
          "is_removed": boolean;
          "joined_at": string | null;
          "left_at": string | null;
          "source_order": number;
        };
        Insert: {
          "trip_id": string;
          "member_key": string;
          "profile_id"?: string | null;
          "display_name": string;
          "is_removed"?: boolean;
          "joined_at"?: string | null;
          "left_at"?: string | null;
          "source_order": number;
        };
        Update: {
          "trip_id"?: string;
          "member_key"?: string;
          "profile_id"?: string | null;
          "display_name"?: string;
          "is_removed"?: boolean;
          "joined_at"?: string | null;
          "left_at"?: string | null;
          "source_order"?: number;
        };
        Relationships: [
          { foreignKeyName: "trip_members_profile_id_fkey"; columns: ["profile_id"]; isOneToOne: false; referencedRelation: "profiles"; referencedColumns: ["user_id"] },
          { foreignKeyName: "trip_members_trip_id_fkey"; columns: ["trip_id"]; isOneToOne: false; referencedRelation: "trips"; referencedColumns: ["id"] },
        ];
      };
      "trip_sync": {
        Row: {
          "signal_id": string;
          "trip_id": string;
          "version": number;
        };
        Insert: {
          "signal_id"?: string;
          "trip_id": string;
          "version": number;
        };
        Update: {
          "signal_id"?: string;
          "trip_id"?: string;
          "version"?: number;
        };
        Relationships: [
          { foreignKeyName: "trip_sync_trip_id_fkey"; columns: ["trip_id"]; isOneToOne: true; referencedRelation: "trips"; referencedColumns: ["id"] },
        ];
      };
      "trips": {
        Row: {
          "id": string;
          "owner_key": string;
          "name": string;
          "destination": string;
          "start_date": string;
          "end_date": string;
          "budget_vnd": number | null;
          "cover_url": string | null;
          "time_zone": string;
          "currency": string;
          "version": number;
        };
        Insert: {
          "id": string;
          "owner_key": string;
          "name": string;
          "destination"?: string;
          "start_date": string;
          "end_date": string;
          "budget_vnd"?: number | null;
          "cover_url"?: string | null;
          "time_zone"?: string;
          "currency"?: string;
          "version"?: number;
        };
        Update: {
          "id"?: string;
          "owner_key"?: string;
          "name"?: string;
          "destination"?: string;
          "start_date"?: string;
          "end_date"?: string;
          "budget_vnd"?: number | null;
          "cover_url"?: string | null;
          "time_zone"?: string;
          "currency"?: string;
          "version"?: number;
        };
        Relationships: [
          { foreignKeyName: "trip_owner_is_member"; columns: ["id","owner_key"]; isOneToOne: false; referencedRelation: "trip_members"; referencedColumns: ["trip_id","member_key"] },
        ];
      };
    };
    Views: Record<never, never>;
    Functions: {
      is_active_member: { Args: { p_trip: string }; Returns: boolean };
      is_owner: { Args: { p_trip: string }; Returns: boolean };
    };
    Enums: Record<never, never>;
    CompositeTypes: Record<never, never>;
  };
};
