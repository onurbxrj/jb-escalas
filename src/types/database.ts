
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "graphql_public": {
          Tables: {
            [_ in never]: never
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "graphql":
{ Args: { "extensions"?: Json,"operationName"?: string,"query"?: string,"variables"?: Json }; Returns: Json
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        },"public": {
          Tables: {
            "coverage_requirements": {
                  Row: {
                    "created_at": string,"department_id": string,"id": string,"job_role_id": string | null,"min_count": number,"shift_id": string,"store_id": string,"updated_at": string,"weekday": number
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"department_id": string,"id"?: string,"job_role_id"?: string | null,"min_count": number,"shift_id": string,"store_id": string,"updated_at"?: string,"weekday": number
                  }
                  Update: {
                    "created_at"?: string,"department_id"?: string,"id"?: string,"job_role_id"?: string | null,"min_count"?: number,"shift_id"?: string,"store_id"?: string,"updated_at"?: string,"weekday"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "coverage_requirements_department_id_fkey"
      columns: ["department_id"]
isOneToOne: false
      referencedRelation: "departments"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "coverage_requirements_job_role_id_fkey"
      columns: ["job_role_id"]
isOneToOne: false
      referencedRelation: "job_roles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "coverage_requirements_shift_id_fkey"
      columns: ["shift_id"]
isOneToOne: false
      referencedRelation: "shifts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "coverage_requirements_store_id_fkey"
      columns: ["store_id"]
isOneToOne: false
      referencedRelation: "stores"
      referencedColumns: ["id"]
    }
                  ]
                },"departments": {
                  Row: {
                    "active": boolean,"created_at": string,"id": string,"name": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"created_at"?: string,"id"?: string,"name": string,"updated_at"?: string
                  }
                  Update: {
                    "active"?: boolean,"created_at"?: string,"id"?: string,"name"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"employee_cover_stores": {
                  Row: {
                    "employee_id": string,"store_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "employee_id": string,"store_id": string
                  }
                  Update: {
                    "employee_id"?: string,"store_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "employee_cover_stores_employee_id_fkey"
      columns: ["employee_id"]
isOneToOne: false
      referencedRelation: "employees"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "employee_cover_stores_store_id_fkey"
      columns: ["store_id"]
isOneToOne: false
      referencedRelation: "stores"
      referencedColumns: ["id"]
    }
                  ]
                },"employee_extra_roles": {
                  Row: {
                    "department_id": string,"employee_id": string,"job_role_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "department_id": string,"employee_id": string,"job_role_id": string
                  }
                  Update: {
                    "department_id"?: string,"employee_id"?: string,"job_role_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "employee_extra_roles_department_id_fkey"
      columns: ["department_id"]
isOneToOne: false
      referencedRelation: "departments"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "employee_extra_roles_employee_id_fkey"
      columns: ["employee_id"]
isOneToOne: false
      referencedRelation: "employees"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "employee_extra_roles_job_role_id_fkey"
      columns: ["job_role_id"]
isOneToOne: false
      referencedRelation: "job_roles"
      referencedColumns: ["id"]
    }
                  ]
                },"employee_fixed_days": {
                  Row: {
                    "employee_id": string,"store_id": string,"weekday": number
                  }
                  ComputedFields: never
                  Insert: {
                    "employee_id": string,"store_id": string,"weekday": number
                  }
                  Update: {
                    "employee_id"?: string,"store_id"?: string,"weekday"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "employee_fixed_days_employee_id_fkey"
      columns: ["employee_id"]
isOneToOne: false
      referencedRelation: "employees"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "employee_fixed_days_store_id_fkey"
      columns: ["store_id"]
isOneToOne: false
      referencedRelation: "stores"
      referencedColumns: ["id"]
    }
                  ]
                },"employee_transfers": {
                  Row: {
                    "created_at": string,"created_by": string | null,"employee_id": string,"from_store_id": string,"id": string,"notes": string | null,"to_store_id": string,"transferred_on": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"employee_id": string,"from_store_id": string,"id"?: string,"notes"?: string | null,"to_store_id": string,"transferred_on"?: string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"employee_id"?: string,"from_store_id"?: string,"id"?: string,"notes"?: string | null,"to_store_id"?: string,"transferred_on"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "employee_transfers_employee_id_fkey"
      columns: ["employee_id"]
isOneToOne: false
      referencedRelation: "employees"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "employee_transfers_from_store_id_fkey"
      columns: ["from_store_id"]
isOneToOne: false
      referencedRelation: "stores"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "employee_transfers_to_store_id_fkey"
      columns: ["to_store_id"]
isOneToOne: false
      referencedRelation: "stores"
      referencedColumns: ["id"]
    }
                  ]
                },"employee_unavailability": {
                  Row: {
                    "created_at": string,"employee_id": string,"end_date": string,"id": string,"kind": string,"note": string | null,"start_date": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"employee_id": string,"end_date": string,"id"?: string,"kind": string,"note"?: string | null,"start_date": string
                  }
                  Update: {
                    "created_at"?: string,"employee_id"?: string,"end_date"?: string,"id"?: string,"kind"?: string,"note"?: string | null,"start_date"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "employee_unavailability_employee_id_fkey"
      columns: ["employee_id"]
isOneToOne: false
      referencedRelation: "employees"
      referencedColumns: ["id"]
    }
                  ]
                },"employees": {
                  Row: {
                    "admission_date": string | null,"allowed_shift_ids": (string)[],"created_at": string,"day_off_type": string,"default_shift_id": string | null,"department_id": string,"fixed_days_off": (number)[],"full_name": string,"id": string,"job_role_id": string,"notes": string | null,"phone": string | null,"preferred_days_off": (number)[],"regime": string,"registration": string | null,"status": string,"store_id": string,"time_restrictions": string | null,"updated_at": string,"weekly_minutes": number,"work_rule_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "admission_date"?: string | null,"allowed_shift_ids"?: (string)[],"created_at"?: string,"day_off_type"?: string,"default_shift_id"?: string | null,"department_id": string,"fixed_days_off"?: (number)[],"full_name": string,"id"?: string,"job_role_id": string,"notes"?: string | null,"phone"?: string | null,"preferred_days_off"?: (number)[],"regime"?: string,"registration"?: string | null,"status"?: string,"store_id": string,"time_restrictions"?: string | null,"updated_at"?: string,"weekly_minutes": number,"work_rule_id"?: string | null
                  }
                  Update: {
                    "admission_date"?: string | null,"allowed_shift_ids"?: (string)[],"created_at"?: string,"day_off_type"?: string,"default_shift_id"?: string | null,"department_id"?: string,"fixed_days_off"?: (number)[],"full_name"?: string,"id"?: string,"job_role_id"?: string,"notes"?: string | null,"phone"?: string | null,"preferred_days_off"?: (number)[],"regime"?: string,"registration"?: string | null,"status"?: string,"store_id"?: string,"time_restrictions"?: string | null,"updated_at"?: string,"weekly_minutes"?: number,"work_rule_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "employees_default_shift_id_fkey"
      columns: ["default_shift_id"]
isOneToOne: false
      referencedRelation: "shifts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "employees_department_id_fkey"
      columns: ["department_id"]
isOneToOne: false
      referencedRelation: "departments"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "employees_job_role_id_fkey"
      columns: ["job_role_id"]
isOneToOne: false
      referencedRelation: "job_roles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "employees_store_id_fkey"
      columns: ["store_id"]
isOneToOne: false
      referencedRelation: "stores"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "employees_work_rule_id_fkey"
      columns: ["work_rule_id"]
isOneToOne: false
      referencedRelation: "work_rules"
      referencedColumns: ["id"]
    }
                  ]
                },"holidays": {
                  Row: {
                    "created_at": string,"holiday_date": string,"id": string,"name": string,"store_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"holiday_date": string,"id"?: string,"name": string,"store_id"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"holiday_date"?: string,"id"?: string,"name"?: string,"store_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "holidays_store_id_fkey"
      columns: ["store_id"]
isOneToOne: false
      referencedRelation: "stores"
      referencedColumns: ["id"]
    }
                  ]
                },"job_roles": {
                  Row: {
                    "active": boolean,"created_at": string,"department_id": string | null,"id": string,"name": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"created_at"?: string,"department_id"?: string | null,"id"?: string,"name": string,"updated_at"?: string
                  }
                  Update: {
                    "active"?: boolean,"created_at"?: string,"department_id"?: string | null,"id"?: string,"name"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "job_roles_department_id_fkey"
      columns: ["department_id"]
isOneToOne: false
      referencedRelation: "departments"
      referencedColumns: ["id"]
    }
                  ]
                },"profiles": {
                  Row: {
                    "active": boolean,"created_at": string,"full_name": string,"id": string,"role": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"created_at"?: string,"full_name"?: string,"id": string,"role"?: string,"updated_at"?: string
                  }
                  Update: {
                    "active"?: boolean,"created_at"?: string,"full_name"?: string,"id"?: string,"role"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"schedule_entries": {
                  Row: {
                    "break_minutes": number | null,"date": string,"department_id": string | null,"employee_id": string,"employee_name": string,"end_minutes": number | null,"id": string,"job_role_id": string | null,"kind": string,"note": string | null,"schedule_id": string,"shift_id": string | null,"start_minutes": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "break_minutes"?: number | null,"date": string,"department_id"?: string | null,"employee_id": string,"employee_name": string,"end_minutes"?: number | null,"id"?: string,"job_role_id"?: string | null,"kind": string,"note"?: string | null,"schedule_id": string,"shift_id"?: string | null,"start_minutes"?: number | null
                  }
                  Update: {
                    "break_minutes"?: number | null,"date"?: string,"department_id"?: string | null,"employee_id"?: string,"employee_name"?: string,"end_minutes"?: number | null,"id"?: string,"job_role_id"?: string | null,"kind"?: string,"note"?: string | null,"schedule_id"?: string,"shift_id"?: string | null,"start_minutes"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "schedule_entries_department_id_fkey"
      columns: ["department_id"]
isOneToOne: false
      referencedRelation: "departments"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "schedule_entries_employee_id_fkey"
      columns: ["employee_id"]
isOneToOne: false
      referencedRelation: "employees"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "schedule_entries_job_role_id_fkey"
      columns: ["job_role_id"]
isOneToOne: false
      referencedRelation: "job_roles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "schedule_entries_schedule_id_fkey"
      columns: ["schedule_id"]
isOneToOne: false
      referencedRelation: "schedules"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "schedule_entries_shift_id_fkey"
      columns: ["shift_id"]
isOneToOne: false
      referencedRelation: "shifts"
      referencedColumns: ["id"]
    }
                  ]
                },"schedules": {
                  Row: {
                    "approved_at": string | null,"approved_by": string | null,"created_at": string,"created_by": string | null,"deficit_accepted": boolean,"deficit_count": number,"deleted_at": string | null,"generation_status": string | null,"hard_violation_count": number,"id": string,"justification": string | null,"notes": string | null,"parent_id": string | null,"peaks_snapshot": Json | null,"period_end": string,"period_start": string,"rules_snapshot": Json | null,"status": string,"store_id": string,"updated_at": string,"validated_at": string | null,"validation": Json | null,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "approved_at"?: string | null,"approved_by"?: string | null,"created_at"?: string,"created_by"?: string | null,"deficit_accepted"?: boolean,"deficit_count"?: number,"deleted_at"?: string | null,"generation_status"?: string | null,"hard_violation_count"?: number,"id"?: string,"justification"?: string | null,"notes"?: string | null,"parent_id"?: string | null,"peaks_snapshot"?: Json | null,"period_end": string,"period_start": string,"rules_snapshot"?: Json | null,"status"?: string,"store_id": string,"updated_at"?: string,"validated_at"?: string | null,"validation"?: Json | null,"version"?: number
                  }
                  Update: {
                    "approved_at"?: string | null,"approved_by"?: string | null,"created_at"?: string,"created_by"?: string | null,"deficit_accepted"?: boolean,"deficit_count"?: number,"deleted_at"?: string | null,"generation_status"?: string | null,"hard_violation_count"?: number,"id"?: string,"justification"?: string | null,"notes"?: string | null,"parent_id"?: string | null,"peaks_snapshot"?: Json | null,"period_end"?: string,"period_start"?: string,"rules_snapshot"?: Json | null,"status"?: string,"store_id"?: string,"updated_at"?: string,"validated_at"?: string | null,"validation"?: Json | null,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "schedules_parent_id_fkey"
      columns: ["parent_id"]
isOneToOne: false
      referencedRelation: "schedules"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "schedules_store_id_fkey"
      columns: ["store_id"]
isOneToOne: false
      referencedRelation: "stores"
      referencedColumns: ["id"]
    }
                  ]
                },"shifts": {
                  Row: {
                    "active": boolean,"break_minutes": number,"created_at": string,"deleted_at": string | null,"end_time": string,"id": string,"name": string,"net_minutes": number,"start_time": string,"store_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"break_minutes"?: number,"created_at"?: string,"deleted_at"?: string | null,"end_time": string,"id"?: string,"name": string,"net_minutes"?: number,"start_time": string,"store_id": string,"updated_at"?: string
                  }
                  Update: {
                    "active"?: boolean,"break_minutes"?: number,"created_at"?: string,"deleted_at"?: string | null,"end_time"?: string,"id"?: string,"name"?: string,"net_minutes"?: number,"start_time"?: string,"store_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "shifts_store_id_fkey"
      columns: ["store_id"]
isOneToOne: false
      referencedRelation: "stores"
      referencedColumns: ["id"]
    }
                  ]
                },"store_hours": {
                  Row: {
                    "close_time": string | null,"id": string,"is_open": boolean,"open_time": string | null,"store_id": string,"weekday": number
                  }
                  ComputedFields: never
                  Insert: {
                    "close_time"?: string | null,"id"?: string,"is_open"?: boolean,"open_time"?: string | null,"store_id": string,"weekday": number
                  }
                  Update: {
                    "close_time"?: string | null,"id"?: string,"is_open"?: boolean,"open_time"?: string | null,"store_id"?: string,"weekday"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "store_hours_store_id_fkey"
      columns: ["store_id"]
isOneToOne: false
      referencedRelation: "stores"
      referencedColumns: ["id"]
    }
                  ]
                },"store_peaks": {
                  Row: {
                    "created_at": string,"department_id": string,"end_time": string,"id": string,"min_count": number,"peak_date": string | null,"start_time": string,"store_id": string,"weekday": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"department_id": string,"end_time": string,"id"?: string,"min_count": number,"peak_date"?: string | null,"start_time": string,"store_id": string,"weekday"?: number | null
                  }
                  Update: {
                    "created_at"?: string,"department_id"?: string,"end_time"?: string,"id"?: string,"min_count"?: number,"peak_date"?: string | null,"start_time"?: string,"store_id"?: string,"weekday"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "store_peaks_department_id_fkey"
      columns: ["department_id"]
isOneToOne: false
      referencedRelation: "departments"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "store_peaks_store_id_fkey"
      columns: ["store_id"]
isOneToOne: false
      referencedRelation: "stores"
      referencedColumns: ["id"]
    }
                  ]
                },"stores": {
                  Row: {
                    "active": boolean,"code": string,"created_at": string,"id": string,"manager_name": string | null,"name": string,"notes": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"code": string,"created_at"?: string,"id"?: string,"manager_name"?: string | null,"name": string,"notes"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "active"?: boolean,"code"?: string,"created_at"?: string,"id"?: string,"manager_name"?: string | null,"name"?: string,"notes"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"user_store_access": {
                  Row: {
                    "created_at": string,"store_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"store_id": string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"store_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "user_store_access_store_id_fkey"
      columns: ["store_id"]
isOneToOne: false
      referencedRelation: "stores"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "user_store_access_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"work_rules": {
                  Row: {
                    "active": boolean,"created_at": string,"daily_max_minutes": number,"id": string,"is_default": boolean,"legal_reference": string | null,"max_consecutive_days": number,"min_break_minutes": number,"min_rest_minutes": number,"name": string,"notes": string | null,"require_consecutive_days_off": boolean,"rh_validated": boolean,"sunday_off_every_weeks": number,"updated_at": string,"valid_from": string,"valid_to": string | null,"weekly_max_minutes": number,"work_days": number
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"created_at"?: string,"daily_max_minutes": number,"id"?: string,"is_default"?: boolean,"legal_reference"?: string | null,"max_consecutive_days": number,"min_break_minutes": number,"min_rest_minutes": number,"name": string,"notes"?: string | null,"require_consecutive_days_off"?: boolean,"rh_validated"?: boolean,"sunday_off_every_weeks": number,"updated_at"?: string,"valid_from": string,"valid_to"?: string | null,"weekly_max_minutes": number,"work_days": number
                  }
                  Update: {
                    "active"?: boolean,"created_at"?: string,"daily_max_minutes"?: number,"id"?: string,"is_default"?: boolean,"legal_reference"?: string | null,"max_consecutive_days"?: number,"min_break_minutes"?: number,"min_rest_minutes"?: number,"name"?: string,"notes"?: string | null,"require_consecutive_days_off"?: boolean,"rh_validated"?: boolean,"sunday_off_every_weeks"?: number,"updated_at"?: string,"valid_from"?: string,"valid_to"?: string | null,"weekly_max_minutes"?: number,"work_days"?: number
                  }
                  Relationships: [
                    
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "approve_schedule":
{ Args: { "p_id": string,"p_justification"?: string }; Returns: undefined
                           },
"can_see_floater":
{ Args: { "p_employee": string }; Returns: boolean
                           },
"create_revision":
{ Args: { "p_id": string }; Returns: string
                           },
"delete_schedule":
{ Args: { "p_id": string }; Returns: undefined
                           },
"delete_shift":
{ Args: { "p_id": string }; Returns: undefined
                           },
"floater_context":
{ Args: { "p_from": string,"p_store": string,"p_to": string }; Returns: Json
                           },
"has_store_access":
{ Args: { "p_store": string }; Returns: boolean
                           },
"is_admin":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"profile_names":
{ Args: { "p_ids": (string)[] }; Returns: {
              "full_name": string,"id": string
            }[]
                           },
"replace_coverage":
{ Args: { "p_rows": Json,"p_store": string }; Returns: undefined
                           },
"replace_peaks":
{ Args: { "p_rows": Json,"p_store": string }; Returns: undefined
                           },
"replace_schedule_entries":
{ Args: { "p_entries": Json,"p_schedule": string }; Returns: undefined
                           },
"schedule_hard_violations":
{ Args: { "p_id": string }; Returns: number
                           },
"set_floater":
{ Args: { "p_employee": string,"p_fixed": Json,"p_roles": Json,"p_stores": (string)[] }; Returns: undefined
                           },
"set_user_store_access":
{ Args: { "p_stores": (string)[],"p_user": string }; Returns: undefined
                           },
"transfer_employee":
{ Args: { "p_employee": string,"p_notes"?: string,"p_on": string,"p_to_store": string }; Returns: undefined
                           },
"update_my_profile":
{ Args: { "p_full_name": string }; Returns: undefined
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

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
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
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
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "graphql_public": {
          Enums: {
            
          }
        },"public": {
          Enums: {
            
          }
        }
} as const
