export type AccountType = "teacher" | "student";

type ClassFields = {
  name: string;
  description: string | null;
  capacity: number | null;
  join_mode: "auto" | "approval";
};

type StudentFields = {
  full_name: string;
  email: string | null;
  phone: string | null;
  student_code: string | null;
};

type WorkspaceRow = { id: string; workspace_id: string; created_at: string; updated_at: string };
type ClassStatus = "active" | "archived";
type MemberStatus = "active" | "paused" | "removed";

type Publication = "draft" | "published" | "hidden";
type CourseInfo = {
  title: string; description: string | null; cover_url: string | null;
  category: string | null; objectives: string | null; audience: string | null;
};
type Outline = { course_id: string; title: string; position: number };
type AssetInfo = {
  lesson_id: string; kind: "video" | "pdf" | "file"; storage_key: string | null;
  duration_sec: number | null; size_bytes: number | null;
};

type MappedTable<Row, Insert = never, Update = never> = {
  Row: Row; Insert: Insert; Update: Update; Relationships: [];
};
type SessionFields = {
  class_id: string; title: string; starts_at: string; ends_at: string;
  status: "scheduled" | "held" | "cancelled";
};
type OfferingFields = {
  title: string; price_vnd: number; access_days: number | null; status: "draft" | "on_sale" | "closed";
  sale_starts_at: string | null; sale_ends_at: string | null;
};
type OfferingScope = { course_id: string; class_id: string | null; kind: "self_paced" | "class_bound" };
type OrderStatus = "pending_payment" | "awaiting_verification" | "needs_review" | "confirmed" | "rejected" |
  "cancelled" | "partially_refunded" | "refunded";
type Json = null | boolean | number | string | Json[] | { [key: string]: Json | undefined };

type Bank = { bank_name: string; account_number: string; account_name: string };

export type Database = {
  public: {
    Tables: {
      class_courses: MappedTable<{
        id: string; workspace_id: string; class_id: string; course_id: string;
        status: "active" | "removed"; assigned_at: string; updated_at: string;
      }, { workspace_id: string; class_id: string; course_id: string }, { status: "removed" }>;
      invite_codes: MappedTable<{
        id: string; workspace_id: string; class_id: string; code: string; status: "active" | "revoked" | "expired";
        expires_at: string | null; max_uses: number | null; used_count: number; created_at: string;
      }>;
      join_requests: MappedTable<WorkspaceRow & {
        class_id: string; user_id: string; matched_student_id: string | null; match_basis: string;
        status: "pending" | "approved" | "rejected" | "cancelled";
      }>;
      course_access_grants: MappedTable<WorkspaceRow & {
        student_id: string; course_id: string; class_id: string | null; status: "active" | "revoked";
        source: "purchase" | "class" | "manual"; granted_at: string; expires_at: string | null;
      }>;
      workspace_payment_settings: MappedTable<Bank & { workspace_id: string }, Bank & { workspace_id: string }, Bank>;
      course_offerings: MappedTable<WorkspaceRow & OfferingScope & OfferingFields,
        OfferingScope & OfferingFields & { workspace_id: string }, Partial<OfferingFields>>;
      orders: MappedTable<WorkspaceRow & {
        offering_id: string; student_id: string; buyer_user_id: string; price_vnd: number; status: OrderStatus;
        transfer_code: string; expires_at: string | null;
      }>;
      payments: MappedTable<WorkspaceRow & { order_id: string; amount_vnd: number; bank_ref: string | null; proof_url: string | null; status: string }>;
      refunds: MappedTable<Pick<WorkspaceRow, "id" | "workspace_id" | "created_at"> & {
        order_id: string; amount_vnd: number; reason: string | null;
      }>;
      audit_logs: MappedTable<{
        id: string; workspace_id: string | null; action: string; actor_role: string; actor_user_id: string | null;
        entity_type: string; entity_id: string | null; reason: string | null; diff: Json; created_at: string;
      }>;
      courses: {
        Row: WorkspaceRow & CourseInfo & { status: Publication; deleted_at: string | null; created_by: string | null };
        Insert: Partial<CourseInfo> & Pick<CourseInfo, "title"> & { workspace_id: string; status?: Publication };
        Update: Partial<CourseInfo> & { status?: Publication; deleted_at?: string | null };
        Relationships: [];
      };
      course_sections: {
        Row: WorkspaceRow & Outline;
        Insert: Outline & { workspace_id: string };
        Update: Partial<Pick<Outline, "title" | "position">>;
        Relationships: [];
      };
      lessons: {
        Row: WorkspaceRow & Outline & { section_id: string; status: Publication; deleted_at: string | null };
        Insert: Outline & { workspace_id: string; section_id: string };
        Update: Partial<Pick<Outline, "title" | "position">> & { status?: Publication; deleted_at?: string | null };
        Relationships: [];
      };
      lesson_assets: {
        Row: WorkspaceRow & AssetInfo & {
          status: "uploading" | "processing" | "ready" | "failed";
          retired_at: string | null; provider_asset_id: string | null;
        };
        Insert: Pick<AssetInfo, "lesson_id" | "kind" | "storage_key" | "size_bytes" | "duration_sec"> & { workspace_id: string };
        Update: { retired_at?: string | null };
        Relationships: [];
      };
      classes: {
        Row: WorkspaceRow & ClassFields & {
          status: ClassStatus; archived_at: string | null; deleted_at: string | null;
        };
        Insert: Pick<ClassFields, "name"> & Partial<ClassFields> & { workspace_id: string };
        Update: Partial<ClassFields> & { status?: ClassStatus; deleted_at?: string | null };
        Relationships: [];
      };
      students: {
        Row: WorkspaceRow & StudentFields & { user_id: string | null; status: ClassStatus };
        Insert: Pick<StudentFields, "full_name"> & Partial<StudentFields> & { workspace_id: string; status?: ClassStatus };
        Update: Partial<StudentFields> & { status?: ClassStatus };
        Relationships: [];
      };
      class_members: {
        Row: WorkspaceRow & {
          class_id: string; student_id: string; status: MemberStatus;
          source: "teacher" | "excel" | "code" | "purchase"; joined_at: string; removed_at: string | null;
        };
        Insert: {
          workspace_id: string; class_id: string; student_id: string; status?: MemberStatus;
          source?: "teacher" | "excel" | "code" | "purchase";
        };
        Update: { status?: MemberStatus };
        Relationships: [{
          foreignKeyName: "class_members_workspace_id_student_id_fkey";
          columns: ["workspace_id", "student_id"];
          isOneToOne: false;
          referencedRelation: "students";
          referencedColumns: ["workspace_id", "id"];
        }];
      };
      class_sessions: {
        Row: WorkspaceRow & SessionFields;
        Insert: SessionFields & { workspace_id: string };
        Update: Partial<Omit<SessionFields, "class_id">>;
        Relationships: [];
      };
      attendance: {
        Row: Omit<WorkspaceRow, "created_at" | "updated_at"> & {
          session_id: string; student_id: string; status: "present" | "absent" | "late" | "excused";
          note: string | null; marked_by: string | null; marked_at: string;
        };
        Insert: { workspace_id: string; session_id: string; student_id: string; status: "present" | "absent" | "late" | "excused"; note?: string | null };
        Update: { status?: "present" | "absent" | "late" | "excused"; note?: string | null };
        Relationships: [{
          foreignKeyName: "attendance_workspace_id_session_id_fkey";
          columns: ["workspace_id", "session_id"];
          isOneToOne: false;
          referencedRelation: "class_sessions";
          referencedColumns: ["workspace_id", "id"];
        }];
      };
      lesson_progress: {
        Row: WorkspaceRow & {
          student_id: string; lesson_id: string; status: "not_started" | "in_progress" | "completed";
          watched_sec_unique: number; last_position_sec: number; completed_at: string | null;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      video_watch_segments: MappedTable<Omit<WorkspaceRow, "updated_at"> & {
        student_id: string; lesson_id: string; asset_id: string; start_sec: number; end_sec: number; device_id: string | null;
      }, never, never>;
      users: {
        Row: {
          id: string;
          email: string | null;
          full_name: string | null;
          phone: string | null;
          platform_role: "user" | "admin";
          account_type: AccountType;
          created_at: string;
          updated_at: string;
        };
        // Giáo viên/học sinh chỉ được sửa full_name, phone (quyền theo cột, migration 2).
        Insert: never;
        Update: { full_name?: string | null; phone?: string | null };
        Relationships: [];
      };
      workspaces: {
        Row: {
          id: string;
          owner_user_id: string;
          name: string;
          slug: string;
          created_at: string;
          updated_at: string;
        };
        // REST chỉ cho INSERT ba cột này (migration 2); id, created_at... do DB sinh.
        Insert: { owner_user_id: string; name: string; slug: string };
        Update: { name?: string; slug?: string };
        Relationships: [];
      };
    };
    Views: { [_ in never]: never };
    Functions: {
      catalog_offering_availability: { Args: { p_course_id: string }; Returns: { offering_id: string; class_name: string | null; class_full: boolean }[] };
      expire_visible_orders: { Args: Record<PropertyKey, never>; Returns: undefined };
      pending_class_requests: { Args: { p_class_id: string }; Returns: { id: string; full_name: string | null; email: string | null; matched_student_id: string | null; match_basis: string; created_at: string }[] };
      set_video_duration: { Args: { p_asset_id: string; p_duration: number }; Returns: undefined };
      class_learning_report: { Args: { p_class_id: string }; Returns: { student_id: string; full_name: string; member_status: "active" | "paused" | "removed"; attended: number; marked: number; completed: number; lessons: number }[] };
      course_learning_report: { Args: { p_course_id: string }; Returns: { student_id: string; full_name: string; has_access: boolean; completed: number; started: number; lessons: number }[] };
      save_attendance: { Args: { p_session_id: string; p_student_id: string; p_status: string; p_note?: string }; Returns: undefined };
      import_class_students: { Args: { p_class_id: string; p_rows: Json }; Returns: { row_number: number; ok: boolean; error?: string }[] };
      get_order_bank: { Args: { p_order_id: string }; Returns: Bank[] };
      read_support_audit: { Args: { p_session_id: string }; Returns: { id: string; action: string; actor_role: string; entity_type: string; reason: string | null; created_at: string }[] };
      grant_course_access_manual: { Args: { p_student_id: string; p_course_id: string; p_expires_at?: string; p_reason: string }; Returns: undefined };
      revoke_course_access: { Args: { p_grant_id: string; p_reason: string }; Returns: undefined };
      finish_lesson_upload: { Args: { p_asset_id: string; p_uploaded: boolean }; Returns: string };
      get_signable_lesson_key: { Args: { p_lesson_id: string; p_asset_id: string }; Returns: string | null };
      get_lesson_assets: { Args: { p_lesson_id: string }; Returns: { id: string; kind: string; duration_sec: number | null; size_bytes: number | null }[] };
      can_view_lesson: { Args: { p_lesson_id: string }; Returns: boolean };
      create_invite_code: { Args: { p_class_id: string; p_max_uses?: number; p_expires_at?: string }; Returns: string };
      revoke_invite_code: { Args: { p_code_id: string; p_reason?: string }; Returns: undefined };
      redeem_invite_code: { Args: { p_code: string }; Returns: { ok: boolean; result?: string; error?: string; class_id?: string } };
      decide_join_request: { Args: { p_request_id: string; p_approve: boolean; p_student_id?: string }; Returns: Json };
      create_order: { Args: { p_offering_id: string }; Returns: string };
      record_payment: { Args: { p_order_id: string; p_amount_vnd: number; p_bank_ref?: string; p_proof_url?: string }; Returns: string };
      confirm_order: { Args: { p_order_id: string; p_note?: string }; Returns: Json };
      reject_order: { Args: { p_order_id: string; p_reason: string }; Returns: undefined };
      cancel_order: { Args: { p_order_id: string }; Returns: undefined };
      record_refund: { Args: { p_order_id: string; p_amount_vnd: number; p_revoke_access?: boolean; p_reason?: string; p_remove_member?: boolean }; Returns: Json };
      record_watch_segment: { Args: { p_lesson_id: string; p_asset_id: string; p_start_sec: number; p_end_sec: number }; Returns: Json };
      log_student_export: { Args: { p_workspace_id: string; p_row_count: number }; Returns: undefined };
      admin_open_support_session: { Args: { p_workspace_id: string; p_reason: string }; Returns: string };
    };
    Enums: { [_ in never]: never };
    CompositeTypes: { [_ in never]: never };
  };
};
