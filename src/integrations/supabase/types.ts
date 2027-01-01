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
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      account_events: {
        Row: {
          account_id: string | null
          amount: number | null
          by_user: string | null
          created_at: string
          detail: NonNullable<Json>
          id: number
          kind: string
        }
        ComputedFields: never
        Insert: {
          account_id?: string | null
          amount?: number | null
          by_user?: string | null
          created_at?: string
          detail?: NonNullable<Json>
          id?: number
          kind: string
        }
        Update: {
          account_id?: string | null
          amount?: number | null
          by_user?: string | null
          created_at?: string
          detail?: NonNullable<Json>
          id?: number
          kind?: string
        }
        Relationships: [
          {
            foreignKeyName: "account_events_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      accounts: {
        Row: {
          billing_email: string
          billing_gstin: string
          billing_phone: string
          complimentary: boolean
          created_at: string
          custom_extra_room_price: number | null
          custom_included_rooms: number | null
          custom_price: number | null
          feature_overrides: NonNullable<Json>
          id: string
          name: string
          notes: string
          owner_id: string | null
          paid_until: string | null
          plan_id: string
          price_note: string | null
          price_set_at: string | null
          seat_overrides: NonNullable<Json>
          status: string
          trial_ends_at: string | null
        }
        ComputedFields: never
        Insert: {
          billing_email?: string
          billing_gstin?: string
          billing_phone?: string
          complimentary?: boolean
          created_at?: string
          custom_extra_room_price?: number | null
          custom_included_rooms?: number | null
          custom_price?: number | null
          feature_overrides?: NonNullable<Json>
          id?: string
          name: string
          notes?: string
          owner_id?: string | null
          paid_until?: string | null
          plan_id?: string
          price_note?: string | null
          price_set_at?: string | null
          seat_overrides?: NonNullable<Json>
          status?: string
          trial_ends_at?: string | null
        }
        Update: {
          billing_email?: string
          billing_gstin?: string
          billing_phone?: string
          complimentary?: boolean
          created_at?: string
          custom_extra_room_price?: number | null
          custom_included_rooms?: number | null
          custom_price?: number | null
          feature_overrides?: NonNullable<Json>
          id?: string
          name?: string
          notes?: string
          owner_id?: string | null
          paid_until?: string | null
          plan_id?: string
          price_note?: string | null
          price_set_at?: string | null
          seat_overrides?: NonNullable<Json>
          status?: string
          trial_ends_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "accounts_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "plans"
            referencedColumns: ["id"]
          },
        ]
      }
      admin_code_uses: {
        Row: {
          restaurant_id: string
          step: number
          used_at: string
        }
        ComputedFields: never
        Insert: {
          restaurant_id: string
          step: number
          used_at?: string
        }
        Update: {
          restaurant_id?: string
          step?: number
          used_at?: string
        }
        Relationships: []
      }
      bill_payments: {
        Row: {
          amount: number
          created_at: string
          id: string
          mode: string
          order_uid: string
          payment_key: string
          recorded_by: string | null
          restaurant_id: string
          settled_at: string | null
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          id?: string
          mode: string
          order_uid: string
          payment_key: string
          recorded_by?: string | null
          restaurant_id: string
          settled_at?: string | null
        }
        Update: {
          amount?: number
          created_at?: string
          id?: string
          mode?: string
          order_uid?: string
          payment_key?: string
          recorded_by?: string | null
          restaurant_id?: string
          settled_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "bill_payments_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      cloud_orders: {
        Row: {
          bill_no: string
          created_at: string
          id: string
          payload: NonNullable<Json>
          user_id: string
        }
        ComputedFields: never
        Insert: {
          bill_no: string
          created_at?: string
          id?: string
          payload: NonNullable<Json>
          user_id: string
        }
        Update: {
          bill_no?: string
          created_at?: string
          id?: string
          payload?: NonNullable<Json>
          user_id?: string
        }
        Relationships: []
      }
      counter_numbering: {
        Row: {
          financial_year: string
          last_sequence: number
          reset_at: string
          restaurant_id: string
          retained_uid: string | null
          series: string
          source_series: string
        }
        ComputedFields: never
        Insert: {
          financial_year: string
          last_sequence?: number
          reset_at?: string
          restaurant_id: string
          retained_uid?: string | null
          series: string
          source_series: string
        }
        Update: {
          financial_year?: string
          last_sequence?: number
          reset_at?: string
          restaurant_id?: string
          retained_uid?: string | null
          series?: string
          source_series?: string
        }
        Relationships: [
          {
            foreignKeyName: "counter_numbering_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      counter_print_jobs: {
        Row: {
          claimed_at: string | null
          created_at: string
          dispatched_at: string | null
          id: string
          kind: string
          payload: NonNullable<Json>
          requested_by: string
          restaurant_id: string
          status: string
          target_device: string
        }
        ComputedFields: never
        Insert: {
          claimed_at?: string | null
          created_at?: string
          dispatched_at?: string | null
          id: string
          kind: string
          payload: NonNullable<Json>
          requested_by: string
          restaurant_id: string
          status?: string
          target_device: string
        }
        Update: {
          claimed_at?: string | null
          created_at?: string
          dispatched_at?: string | null
          id?: string
          kind?: string
          payload?: NonNullable<Json>
          requested_by?: string
          restaurant_id?: string
          status?: string
          target_device?: string
        }
        Relationships: [
          {
            foreignKeyName: "counter_print_jobs_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      counter_print_routes: {
        Row: {
          configured_by: string
          device_id: string
          restaurant_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          configured_by: string
          device_id: string
          restaurant_id: string
          updated_at?: string
        }
        Update: {
          configured_by?: string
          device_id?: string
          restaurant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "counter_print_routes_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: true
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      gift_card_events: {
        Row: {
          account_id: string
          amount: number
          at: string
          bill_no: string | null
          by_user: string | null
          card_id: string
          id: string
          kind: string
          order_uid: string | null
          pay_mode: string | null
          pay_ref: string | null
          restaurant_id: string
        }
        ComputedFields: never
        Insert: {
          account_id: string
          amount?: number
          at?: string
          bill_no?: string | null
          by_user?: string | null
          card_id: string
          id?: string
          kind: string
          order_uid?: string | null
          pay_mode?: string | null
          pay_ref?: string | null
          restaurant_id: string
        }
        Update: {
          account_id?: string
          amount?: number
          at?: string
          bill_no?: string | null
          by_user?: string | null
          card_id?: string
          id?: string
          kind?: string
          order_uid?: string | null
          pay_mode?: string | null
          pay_ref?: string | null
          restaurant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "gift_card_events_card_id_fkey"
            columns: ["card_id"]
            isOneToOne: false
            referencedRelation: "gift_cards"
            referencedColumns: ["id"]
          },
        ]
      }
      gift_cards: {
        Row: {
          account_id: string
          balance: number
          code: string
          confirmed_at: string | null
          confirmed_by: string | null
          created_at: string
          created_by: string | null
          expires_on: string | null
          guest_name: string | null
          guest_phone: string | null
          id: string
          initial_amount: number
          issued_restaurant_id: string
          status: string
        }
        ComputedFields: never
        Insert: {
          account_id: string
          balance: number
          code: string
          confirmed_at?: string | null
          confirmed_by?: string | null
          created_at?: string
          created_by?: string | null
          expires_on?: string | null
          guest_name?: string | null
          guest_phone?: string | null
          id?: string
          initial_amount: number
          issued_restaurant_id: string
          status?: string
        }
        Update: {
          account_id?: string
          balance?: number
          code?: string
          confirmed_at?: string | null
          confirmed_by?: string | null
          created_at?: string
          created_by?: string | null
          expires_on?: string | null
          guest_name?: string | null
          guest_phone?: string | null
          id?: string
          initial_amount?: number
          issued_restaurant_id?: string
          status?: string
        }
        Relationships: []
      }
      guest_orders: {
        Row: {
          bill_no: string | null
          channel: string
          code: string
          confirmed_at: string | null
          created_at: string
          customer_name: string
          customer_phone: string
          delivery_address: string | null
          delivery_landmark: string | null
          external_id: string | null
          handled_by: string
          id: string
          is_test: boolean
          lines: NonNullable<Json>
          note: string
          opt_in_at: string | null
          order_type: string | null
          order_uid: string | null
          paid_at: string | null
          pay_proof: string | null
          pay_state: string
          payment: string
          pickup_at: string | null
          platform: string | null
          qr_no: number | null
          ready_notified_at: string | null
          reason: string
          restaurant_id: string
          source: string
          status: string
          subtotal: number
          table_id: string | null
          table_label: string | null
          token: string
          updated_at: string
          upi_ref: string
          whatsapp_opt_in: boolean
        }
        ComputedFields: never
        Insert: {
          bill_no?: string | null
          channel: string
          code: string
          confirmed_at?: string | null
          created_at?: string
          customer_name?: string
          customer_phone?: string
          delivery_address?: string | null
          delivery_landmark?: string | null
          external_id?: string | null
          handled_by?: string
          id?: string
          is_test?: boolean
          lines: NonNullable<Json>
          note?: string
          opt_in_at?: string | null
          order_type?: string | null
          order_uid?: string | null
          paid_at?: string | null
          pay_proof?: string | null
          pay_state?: string
          payment?: string
          pickup_at?: string | null
          platform?: string | null
          qr_no?: number | null
          ready_notified_at?: string | null
          reason?: string
          restaurant_id: string
          source?: string
          status?: string
          subtotal?: number
          table_id?: string | null
          table_label?: string | null
          token?: string
          updated_at?: string
          upi_ref?: string
          whatsapp_opt_in?: boolean
        }
        Update: {
          bill_no?: string | null
          channel?: string
          code?: string
          confirmed_at?: string | null
          created_at?: string
          customer_name?: string
          customer_phone?: string
          delivery_address?: string | null
          delivery_landmark?: string | null
          external_id?: string | null
          handled_by?: string
          id?: string
          is_test?: boolean
          lines?: NonNullable<Json>
          note?: string
          opt_in_at?: string | null
          order_type?: string | null
          order_uid?: string | null
          paid_at?: string | null
          pay_proof?: string | null
          pay_state?: string
          payment?: string
          pickup_at?: string | null
          platform?: string | null
          qr_no?: number | null
          ready_notified_at?: string | null
          reason?: string
          restaurant_id?: string
          source?: string
          status?: string
          subtotal?: number
          table_id?: string | null
          table_label?: string | null
          token?: string
          updated_at?: string
          upi_ref?: string
          whatsapp_opt_in?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "guest_orders_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      guest_reservations: {
        Row: {
          arrival_at: string
          created_at: string
          end_at: string
          guest_name: string
          guest_phone: string
          id: string
          note: string | null
          party_size: number
          request_id: string
          restaurant_id: string
          section: string | null
          status: string
          table_id: string | null
          table_label: string | null
          token: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          arrival_at: string
          created_at?: string
          end_at: string
          guest_name: string
          guest_phone: string
          id?: string
          note?: string | null
          party_size: number
          request_id: string
          restaurant_id: string
          section?: string | null
          status?: string
          table_id?: string | null
          table_label?: string | null
          token?: string
          updated_at?: string
        }
        Update: {
          arrival_at?: string
          created_at?: string
          end_at?: string
          guest_name?: string
          guest_phone?: string
          id?: string
          note?: string | null
          party_size?: number
          request_id?: string
          restaurant_id?: string
          section?: string | null
          status?: string
          table_id?: string | null
          table_label?: string | null
          token?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "guest_reservations_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      inventory_items: {
        Row: {
          id: string
          low_stock_threshold: number
          menu_item_id: string | null
          name: string
          quantity: number
          unit: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          low_stock_threshold?: number
          menu_item_id?: string | null
          name: string
          quantity?: number
          unit?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          id?: string
          low_stock_threshold?: number
          menu_item_id?: string | null
          name?: string
          quantity?: number
          unit?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      kot_submission_tickets: {
        Row: {
          created_at: string
          record_id: string
          restaurant_id: string
          station: string
          submission_id: string
          ticket_kind: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          record_id: string
          restaurant_id: string
          station: string
          submission_id: string
          ticket_kind?: string
        }
        Update: {
          created_at?: string
          record_id?: string
          restaurant_id?: string
          station?: string
          submission_id?: string
          ticket_kind?: string
        }
        Relationships: [
          {
            foreignKeyName: "kot_submission_tickets_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      marketing_campaigns: {
        Row: {
          audience: string
          created_at: string
          created_by: string | null
          failed: number
          finished_at: string | null
          id: string
          message: string
          mode: string
          name: string
          recipients: number
          restaurant_id: string
          sent: number
          template: string
        }
        ComputedFields: never
        Insert: {
          audience?: string
          created_at?: string
          created_by?: string | null
          failed?: number
          finished_at?: string | null
          id?: string
          message?: string
          mode?: string
          name: string
          recipients?: number
          restaurant_id: string
          sent?: number
          template?: string
        }
        Update: {
          audience?: string
          created_at?: string
          created_by?: string | null
          failed?: number
          finished_at?: string | null
          id?: string
          message?: string
          mode?: string
          name?: string
          recipients?: number
          restaurant_id?: string
          sent?: number
          template?: string
        }
        Relationships: [
          {
            foreignKeyName: "marketing_campaigns_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      marketing_sends: {
        Row: {
          at: string
          campaign_id: string
          error: string
          name: string
          phone: string
          restaurant_id: string
          status: string
        }
        ComputedFields: never
        Insert: {
          at?: string
          campaign_id: string
          error?: string
          name?: string
          phone: string
          restaurant_id: string
          status?: string
        }
        Update: {
          at?: string
          campaign_id?: string
          error?: string
          name?: string
          phone?: string
          restaurant_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "marketing_sends_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "marketing_campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "marketing_sends_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      password_reset_codes: {
        Row: {
          attempts: number
          code_hash: string
          expires_at: string
          login: string
          sent_in_window: number
          window_start: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          code_hash: string
          expires_at: string
          login: string
          sent_in_window?: number
          window_start?: string
        }
        Update: {
          attempts?: number
          code_hash?: string
          expires_at?: string
          login?: string
          sent_in_window?: number
          window_start?: string
        }
        Relationships: [
          {
            foreignKeyName: "password_reset_codes_login_fkey"
            columns: ["login"]
            isOneToOne: true
            referencedRelation: "staff_logins"
            referencedColumns: ["login"]
          },
        ]
      }
      plans: {
        Row: {
          active: boolean
          admin_seats: number | null
          billdesk_seats: number | null
          extra_room_price: number | null
          features: NonNullable<Json>
          id: string
          included_rooms: number | null
          max_outlets: number
          max_staff: number
          monthly_price: number
          name: string
          quote: boolean
          sort: number
          tagline: string
          waiter_seats: number | null
          yearly_price: number
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          admin_seats?: number | null
          billdesk_seats?: number | null
          extra_room_price?: number | null
          features?: NonNullable<Json>
          id: string
          included_rooms?: number | null
          max_outlets?: number
          max_staff?: number
          monthly_price?: number
          name: string
          quote?: boolean
          sort?: number
          tagline?: string
          waiter_seats?: number | null
          yearly_price?: number
        }
        Update: {
          active?: boolean
          admin_seats?: number | null
          billdesk_seats?: number | null
          extra_room_price?: number | null
          features?: NonNullable<Json>
          id?: string
          included_rooms?: number | null
          max_outlets?: number
          max_staff?: number
          monthly_price?: number
          name?: string
          quote?: boolean
          sort?: number
          tagline?: string
          waiter_seats?: number | null
          yearly_price?: number
        }
        Relationships: []
      }
      platform_admin_emails: {
        Row: {
          added_at: string
          email: string
        }
        ComputedFields: never
        Insert: {
          added_at?: string
          email: string
        }
        Update: {
          added_at?: string
          email?: string
        }
        Relationships: []
      }
      platform_admins: {
        Row: {
          created_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          user_id?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          created_at: string
          display_name: string
          id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          display_name?: string
          id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          display_name?: string
          id?: string
          updated_at?: string
        }
        Relationships: []
      }
      qr_scans: {
        Row: {
          day: string
          restaurant_id: string
          scans: number
          source: string
        }
        ComputedFields: never
        Insert: {
          day: string
          restaurant_id: string
          scans?: number
          source: string
        }
        Update: {
          day?: string
          restaurant_id?: string
          scans?: number
          source?: string
        }
        Relationships: [
          {
            foreignKeyName: "qr_scans_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      receipt_owners: {
        Row: {
          closed_at: string
          order_uid: string
          restaurant_id: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          closed_at: string
          order_uid: string
          restaurant_id: string
          user_id?: string | null
        }
        Update: {
          closed_at?: string
          order_uid?: string
          restaurant_id?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "receipt_owners_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      restaurant_admin_keys: {
        Row: {
          created_at_ms: number
          restaurant_id: string
          secret: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at_ms: number
          restaurant_id: string
          secret: string
          updated_at?: string
        }
        Update: {
          created_at_ms?: number
          restaurant_id?: string
          secret?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "restaurant_admin_keys_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: true
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      restaurant_audit_log: {
        Row: {
          action: string
          at: string
          changes: NonNullable<Json>
          device_id: string | null
          id: number
          kind: string
          label: string | null
          record_id: string
          restaurant_id: string
          user_email: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          at?: string
          changes?: NonNullable<Json>
          device_id?: string | null
          id?: number
          kind: string
          label?: string | null
          record_id: string
          restaurant_id: string
          user_email?: string | null
          user_id?: string | null
        }
        Update: {
          action?: string
          at?: string
          changes?: NonNullable<Json>
          device_id?: string | null
          id?: number
          kind?: string
          label?: string | null
          record_id?: string
          restaurant_id?: string
          user_email?: string | null
          user_id?: string | null
        }
        Relationships: []
      }
      restaurant_invites: {
        Row: {
          created_at: string
          email: string
          id: string
          invited_by: string | null
          restaurant_id: string
          role: Database["public"]["Enums"]["restaurant_role"]
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email: string
          id?: string
          invited_by?: string | null
          restaurant_id: string
          role: Database["public"]["Enums"]["restaurant_role"]
        }
        Update: {
          created_at?: string
          email?: string
          id?: string
          invited_by?: string | null
          restaurant_id?: string
          role?: Database["public"]["Enums"]["restaurant_role"]
        }
        Relationships: [
          {
            foreignKeyName: "restaurant_invites_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      restaurant_members: {
        Row: {
          created_at: string
          display_name: string
          email: string
          restaurant_id: string
          role: Database["public"]["Enums"]["restaurant_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          display_name?: string
          email?: string
          restaurant_id: string
          role: Database["public"]["Enums"]["restaurant_role"]
          user_id: string
        }
        Update: {
          created_at?: string
          display_name?: string
          email?: string
          restaurant_id?: string
          role?: Database["public"]["Enums"]["restaurant_role"]
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "restaurant_members_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      restaurant_number_allocations: {
        Row: {
          created_at: string
          request_id: string
          restaurant_id: string
          sequence_number: number
          series: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          request_id: string
          restaurant_id: string
          sequence_number: number
          series: string
        }
        Update: {
          created_at?: string
          request_id?: string
          restaurant_id?: string
          sequence_number?: number
          series?: string
        }
        Relationships: [
          {
            foreignKeyName: "restaurant_number_allocations_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      restaurant_number_sequences: {
        Row: {
          last_sequence: number
          restaurant_id: string
          series: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          last_sequence?: number
          restaurant_id: string
          series: string
          updated_at?: string
        }
        Update: {
          last_sequence?: number
          restaurant_id?: string
          series?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "restaurant_number_sequences_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      restaurant_records: {
        Row: {
          deleted: boolean
          kind: string
          payload: NonNullable<Json>
          record_id: string
          restaurant_id: string
          updated_at: string
          updated_by: string | null
          version: number
        }
        ComputedFields: never
        Insert: {
          deleted?: boolean
          kind: string
          payload?: NonNullable<Json>
          record_id: string
          restaurant_id: string
          updated_at?: string
          updated_by?: string | null
          version?: number
        }
        Update: {
          deleted?: boolean
          kind?: string
          payload?: NonNullable<Json>
          record_id?: string
          restaurant_id?: string
          updated_at?: string
          updated_by?: string | null
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "restaurant_records_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      restaurant_void_approvals: {
        Row: {
          bill_uid: string
          consumed_at: string | null
          created_at: string
          expires_at: string
          id: string
          restaurant_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          bill_uid: string
          consumed_at?: string | null
          created_at?: string
          expires_at: string
          id?: string
          restaurant_id: string
          user_id: string
        }
        Update: {
          bill_uid?: string
          consumed_at?: string | null
          created_at?: string
          expires_at?: string
          id?: string
          restaurant_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "restaurant_void_approvals_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      restaurant_void_totp: {
        Row: {
          created_at: string
          created_by: string
          enabled: boolean
          restaurant_id: string
          secret: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          enabled?: boolean
          restaurant_id: string
          secret: string
        }
        Update: {
          created_at?: string
          created_by?: string
          enabled?: boolean
          restaurant_id?: string
          secret?: string
        }
        Relationships: [
          {
            foreignKeyName: "restaurant_void_totp_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: true
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      restaurants: {
        Row: {
          account_id: string | null
          branding: NonNullable<Json>
          city: string
          created_at: string
          created_by: string | null
          id: string
          launched_at: string | null
          marketing: NonNullable<Json>
          name: string
          ordering: NonNullable<Json>
          slug: string | null
        }
        ComputedFields: never
        Insert: {
          account_id?: string | null
          branding?: NonNullable<Json>
          city?: string
          created_at?: string
          created_by?: string | null
          id?: string
          launched_at?: string | null
          marketing?: NonNullable<Json>
          name: string
          ordering?: NonNullable<Json>
          slug?: string | null
        }
        Update: {
          account_id?: string | null
          branding?: NonNullable<Json>
          city?: string
          created_at?: string
          created_by?: string | null
          id?: string
          launched_at?: string | null
          marketing?: NonNullable<Json>
          name?: string
          ordering?: NonNullable<Json>
          slug?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "restaurants_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      settle_approvals: {
        Row: {
          bill_key: string | null
          created_at: string
          id: string
          purpose: string
          restaurant_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          bill_key?: string | null
          created_at?: string
          id?: string
          purpose?: string
          restaurant_id: string
          user_id: string
        }
        Update: {
          bill_key?: string | null
          created_at?: string
          id?: string
          purpose?: string
          restaurant_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "settle_approvals_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      staff_logins: {
        Row: {
          active: boolean
          devices: string[]
          display_name: string
          email: string
          login: string
          restaurant_id: string | null
          role: Database["public"]["Enums"]["restaurant_role"]
          updated_at: string
          user_id: string | null
          whatsapp: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          devices?: string[]
          display_name: string
          email: string
          login: string
          restaurant_id?: string | null
          role: Database["public"]["Enums"]["restaurant_role"]
          updated_at?: string
          user_id?: string | null
          whatsapp?: string
        }
        Update: {
          active?: boolean
          devices?: string[]
          display_name?: string
          email?: string
          login?: string
          restaurant_id?: string | null
          role?: Database["public"]["Enums"]["restaurant_role"]
          updated_at?: string
          user_id?: string | null
          whatsapp?: string
        }
        Relationships: [
          {
            foreignKeyName: "staff_logins_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      terminals: {
        Row: {
          app: string
          approved_at: string | null
          approved_by: string | null
          approved_via: string | null
          claim_at: string | null
          claim_email: string | null
          claim_user_id: string | null
          description: string
          device_id: string
          device_kind: string
          first_seen: string
          last_ip: string | null
          last_location: string | null
          last_seen: string
          login_email: string
          network_seen_at: string | null
          restaurant_id: string
          series: string
          status: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          app?: string
          approved_at?: string | null
          approved_by?: string | null
          approved_via?: string | null
          claim_at?: string | null
          claim_email?: string | null
          claim_user_id?: string | null
          description?: string
          device_id: string
          device_kind?: string
          first_seen?: string
          last_ip?: string | null
          last_location?: string | null
          last_seen?: string
          login_email?: string
          network_seen_at?: string | null
          restaurant_id: string
          series?: string
          status?: string
          user_id?: string | null
        }
        Update: {
          app?: string
          approved_at?: string | null
          approved_by?: string | null
          approved_via?: string | null
          claim_at?: string | null
          claim_email?: string | null
          claim_user_id?: string | null
          description?: string
          device_id?: string
          device_kind?: string
          first_seen?: string
          last_ip?: string | null
          last_location?: string | null
          last_seen?: string
          login_email?: string
          network_seen_at?: string | null
          restaurant_id?: string
          series?: string
          status?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "terminals_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      user_roles: {
        Row: {
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      _void_totp_code: {
        Args: { _secret: string; _step: number }
        Returns: string
      }
      accept_restaurant_invites: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      account_feature: {
        Args: { _account: string; _feature: string }
        Returns: boolean
      }
      account_is_live: { Args: { _account: string }; Returns: boolean }
      account_of: { Args: { _restaurant: string }; Returns: string }
      admin_accounts: { Args: Record<PropertyKey, never>; Returns: Json }
      admin_code_key: { Args: { _restaurant: string }; Returns: Json }
      admin_code_step: {
        Args: { _code: string; _restaurant: string }
        Returns: number
      }
      admin_record_payment: {
        Args: {
          _amount: number
          _id: string
          _months: number
          _reference: string
        }
        Returns: string
      }
      admin_restaurant_ids: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      admin_save_plan: {
        Args: {
          _active: boolean
          _features: Json
          _id: string
          _max_outlets: number
          _max_staff: number
          _monthly: number
          _name: string
          _yearly: number
        }
        Returns: undefined
      }
      admin_update_account: {
        Args: {
          _id: string
          _notes: string
          _paid_until: string
          _plan: string
          _status: string
          _trial_ends_at: string
        }
        Returns: undefined
      }
      allocate_restaurant_number: {
        Args: { _request_id: string; _restaurant_id: string; _series: string }
        Returns: string
      }
      allot_guest_reservation: {
        Args: { _id: string; _table: string }
        Returns: undefined
      }
      approve_admin_action: {
        Args: { _code: string; _purpose: string; _restaurant: string }
        Returns: string
      }
      approve_bill_print: {
        Args: { _code: string; _restaurant: string }
        Returns: string
      }
      approve_settlement: {
        Args: { _code: string; _restaurant: string }
        Returns: string
      }
      approve_this_terminal: {
        Args: {
          _code: string
          _device: string
          _name: string
          _restaurant: string
        }
        Returns: string
      }
      bookings_on: { Args: { _restaurant: string }; Returns: boolean }
      claim_counter_print: {
        Args: { _device: string; _restaurant: string }
        Returns: Json
      }
      claim_offline_number: {
        Args: {
          _device: string
          _number: number
          _request_id: string
          _restaurant_id: string
          _series: string
        }
        Returns: string
      }
      configure_counter_printer: {
        Args: { _device: string; _restaurant: string }
        Returns: undefined
      }
      confirm_gift_card_payment: {
        Args: { _card: string }
        Returns: {
          account_id: string
          balance: number
          code: string
          confirmed_at: string | null
          confirmed_by: string | null
          created_at: string
          created_by: string | null
          expires_on: string | null
          guest_name: string | null
          guest_phone: string | null
          id: string
          initial_amount: number
          issued_restaurant_id: string
          status: string
        }
        SetofOptions: {
          from: "*"
          to: "gift_cards"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      confirm_guest_order_payment: { Args: { _id: string }; Returns: string }
      create_outlet: {
        Args: {
          _account: string
          _city?: string
          _copy_from?: string
          _name: string
        }
        Returns: string
      }
      create_restaurant: { Args: { _name: string }; Returns: string }
      decide_terminal: {
        Args: {
          _approve: boolean
          _device: string
          _name: string
          _restaurant: string
        }
        Returns: string
      }
      deleted_guest_keys: {
        Args: { _offset?: number; _restaurant: string; _since?: string }
        Returns: {
          key_hash: string
          updated_at: string
        }[]
      }
      deleted_record_notices: {
        Args: { _offset?: number; _restaurant: string; _since?: string }
        Returns: {
          kind: string
          record_id: string
          updated_at: string
          version: number
        }[]
      }
      enqueue_counter_print: {
        Args: {
          _id: string
          _kind: string
          _payload: Json
          _restaurant: string
        }
        Returns: undefined
      }
      finish_counter_print: {
        Args: { _device: string; _id: string }
        Returns: undefined
      }
      get_void_approval_code: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      guard_num: { Args: { _v: string }; Returns: number }
      guest_order_marketing: {
        Args: {
          _id: string
          _opt_in: boolean
          _source?: string
          _token: string
        }
        Returns: boolean
      }
      guest_order_status: {
        Args: { _id: string; _token: string }
        Returns: Json
      }
      guest_order_update: {
        Args: {
          _cancel?: boolean
          _id: string
          _token: string
          _upi_ref?: string
        }
        Returns: string
      }
      guest_orders_on: { Args: { _restaurant: string }; Returns: boolean }
      guest_reservation_status: {
        Args: { _id: string; _token: string }
        Returns: Json
      }
      has_restaurant_role: {
        Args: {
          _rid: string
          _roles: Database["public"]["Enums"]["restaurant_role"][]
          _uid: string
        }
        Returns: boolean
      }
      is_account_member: { Args: { _account: string }; Returns: boolean }
      is_account_owner: { Args: { _account: string }; Returns: boolean }
      is_member: { Args: { _rid: string; _uid: string }; Returns: boolean }
      is_platform_admin: { Args: Record<PropertyKey, never>; Returns: boolean }
      is_restaurant_admin: {
        Args: { _restaurant_id: string }
        Returns: boolean
      }
      is_restaurant_admin_of: { Args: { _rid: string }; Returns: boolean }
      is_restaurant_member: {
        Args: { _restaurant_id: string }
        Returns: boolean
      }
      issue_gift_card: {
        Args: {
          _amount: number
          _expires_on?: string
          _guest_name?: string
          _guest_phone?: string
          _restaurant: string
        }
        Returns: {
          account_id: string
          balance: number
          code: string
          confirmed_at: string | null
          confirmed_by: string | null
          created_at: string
          created_by: string | null
          expires_on: string | null
          guest_name: string | null
          guest_phone: string | null
          id: string
          initial_amount: number
          issued_restaurant_id: string
          status: string
        }
        SetofOptions: {
          from: "*"
          to: "gift_cards"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      issue_gift_card_paid: {
        Args: {
          _amount: number
          _expires_on?: string
          _guest_name: string
          _guest_phone: string
          _pay_mode: string
          _pay_ref?: string
          _restaurant: string
        }
        Returns: {
          account_id: string
          balance: number
          code: string
          confirmed_at: string | null
          confirmed_by: string | null
          created_at: string
          created_by: string | null
          expires_on: string | null
          guest_name: string | null
          guest_phone: string | null
          id: string
          initial_amount: number
          issued_restaurant_id: string
          status: string
        }
        SetofOptions: {
          from: "*"
          to: "gift_cards"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      log_qr_scan: {
        Args: { _slug: string; _source?: string }
        Returns: undefined
      }
      loyalty_balance: {
        Args: { _exclude_order: string; _guest: string; _restaurant: string }
        Returns: number
      }
      loyalty_phone: { Args: { raw: string }; Returns: string }
      manage_guest_reservation: {
        Args: { _id: string; _status: string }
        Returns: undefined
      }
      member_account_feature: {
        Args: { _account: string; _feature: string }
        Returns: boolean
      }
      open_receipt_with_code: {
        Args: { _bill_no: string; _code: string; _restaurant: string }
        Returns: Json
      }
      outlet_purchases: {
        Args: { _from: string; _outlets: string[]; _to: string }
        Returns: {
          day: string
          entries: number
          restaurant_id: string
          spend: number
        }[]
      }
      outlet_sales: {
        Args: { _from: string; _outlets: string[]; _to: string }
        Returns: {
          aggregator: number
          bills: number
          day: string
          delivery: number
          dine_in: number
          guest_ordered: number
          net: number
          restaurant_id: string
          takeaway: number
          tax: number
        }[]
      }
      own_recent_receipt: {
        Args: { _restaurant: string; _uid: string }
        Returns: boolean
      }
      place_guest_order: {
        Args: {
          _channel: string
          _lines: Json
          _name: string
          _note: string
          _payment?: string
          _phone: string
          _pickup_at?: string
          _slug: string
          _table_id: string
        }
        Returns: Json
      }
      place_guest_order_v2: {
        Args: {
          _address?: string
          _channel: string
          _landmark?: string
          _lines: Json
          _name: string
          _note: string
          _order_type?: string
          _payment?: string
          _phone: string
          _pickup_at?: string
          _slug: string
          _table_id: string
        }
        Returns: Json
      }
      plan_seats: {
        Args: { _app: string; _restaurant: string }
        Returns: number
      }
      platform_activity: {
        Args: { _before?: number; _limit?: number; _restaurant?: string }
        Returns: Json
      }
      platform_overview: { Args: Record<PropertyKey, never>; Returns: Json }
      platform_payments: { Args: { _account: string }; Returns: Json }
      platform_pending_gift_cards: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      platform_record_payment: {
        Args: {
          _account: string
          _amount: number
          _method: string
          _months: number
          _reference: string
        }
        Returns: Json
      }
      platform_restaurants: { Args: Record<PropertyKey, never>; Returns: Json }
      platform_save_plan: {
        Args: {
          _active: boolean
          _admin: number
          _billdesk: number
          _extra_room_price?: number
          _features: Json
          _id: string
          _included_rooms?: number
          _max_outlets?: number
          _monthly: number
          _name: string
          _quote: boolean
          _set_rooms?: boolean
          _tagline: string
          _waiter: number
        }
        Returns: undefined
      }
      platform_set_account_price: {
        Args: {
          _account: string
          _extra_room_price: number
          _included_rooms: number
          _note: string
          _price: number
        }
        Returns: undefined
      }
      platform_set_terminal: {
        Args: { _action: string; _device: string; _restaurant: string }
        Returns: string
      }
      platform_staff: { Args: { _restaurant: string }; Returns: Json }
      platform_update_account: {
        Args: {
          _complimentary: boolean
          _feature_overrides: Json
          _id: string
          _notes: string
          _paid_until: string
          _plan: string
          _seat_overrides: Json
          _status: string
        }
        Returns: undefined
      }
      platform_update_restaurant: {
        Args: {
          _billing_email: string
          _billing_phone: string
          _city: string
          _id: string
          _name: string
          _slug: string
        }
        Returns: undefined
      }
      platform_whoami: { Args: Record<PropertyKey, never>; Returns: Json }
      public_booking_availability: {
        Args: { _arrival: string; _hours?: number; _slug: string }
        Returns: Json
      }
      public_storefront: {
        Args: { _slug: string; _table?: string }
        Returns: Json
      }
      push_menu: { Args: { _from: string; _to: string[] }; Returns: number }
      push_restaurant_records: {
        Args: { _restaurant_id: string; _units: Json }
        Returns: Json
      }
      push_restaurant_records_from: {
        Args: { _device: string; _restaurant_id: string; _units: Json }
        Returns: Json
      }
      readable_restaurant_ids: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      receipt_access_state: {
        Args: { _ids: string[]; _restaurant: string }
        Returns: Json
      }
      redeem_gift_card: {
        Args: {
          _amount: number
          _bill_no?: string
          _code: string
          _restaurant: string
        }
        Returns: {
          account_id: string
          balance: number
          code: string
          confirmed_at: string | null
          confirmed_by: string | null
          created_at: string
          created_by: string | null
          expires_on: string | null
          guest_name: string | null
          guest_phone: string | null
          id: string
          initial_amount: number
          issued_restaurant_id: string
          status: string
        }
        SetofOptions: {
          from: "*"
          to: "gift_cards"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      remove_member: {
        Args: { _restaurant_id: string; _user_id: string }
        Returns: undefined
      }
      request_guest_booking: {
        Args: {
          _arrival: string
          _hours?: number
          _name: string
          _note?: string
          _party: number
          _phone: string
          _request: string
          _slug: string
        }
        Returns: Json
      }
      request_guest_reservation: {
        Args: {
          _arrival: string
          _hours?: number
          _name: string
          _party: number
          _phone: string
          _request: string
          _slug: string
          _table: string
        }
        Returns: Json
      }
      reset_counter_bill_numbers: {
        Args: {
          _keep?: string
          _restaurant: string
          _source: string
          _year: string
        }
        Returns: Json
      }
      restaurant_entitlements: { Args: { _restaurant: string }; Returns: Json }
      restaurant_marketing: { Args: { _restaurant: string }; Returns: Json }
      restaurant_role_of: {
        Args: { _restaurant_id: string }
        Returns: Database["public"]["Enums"]["restaurant_role"]
      }
      set_admin_code_key: {
        Args: { _on: boolean; _restaurant: string }
        Returns: Json
      }
      set_member_role: {
        Args: {
          _restaurant_id: string
          _role: Database["public"]["Enums"]["restaurant_role"]
          _user_id: string
        }
        Returns: undefined
      }
      setup_void_approval_code: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      slugify: { Args: { _text: string }; Returns: string }
      staff_costing_open: { Args: { _restaurant: string }; Returns: boolean }
      staff_operational_records: {
        Args: {
          _after?: string
          _after_id?: string
          _after_kind?: string
          _limit?: number
          _restaurant: string
        }
        Returns: {
          deleted: boolean
          kind: string
          payload: Json
          record_id: string
          updated_at: string
          version: number
        }[]
      }
      staff_safe_record_payload: {
        Args: { _kind: string; _payload: Json }
        Returns: Json
      }
      terminal_is_blocked: {
        Args: { _device: string; _restaurant_id: string }
        Returns: boolean
      }
      touch_terminal: {
        Args: {
          _app: string
          _device: string
          _kind: string
          _restaurant: string
          _series: string
        }
        Returns: string
      }
      transfer_stock: {
        Args: { _from: string; _items: Json; _note?: string; _to: string }
        Returns: string
      }
      unique_slug: { Args: { _text: string }; Returns: string }
      update_account_billing: {
        Args: {
          _account: string
          _email: string
          _gstin: string
          _name: string
          _phone: string
        }
        Returns: undefined
      }
      use_staff_approval: {
        Args: {
          _bill: string
          _id: string
          _purpose: string
          _restaurant: string
          _user: string
        }
        Returns: boolean
      }
      verify_admin_code: {
        Args: { _code: string; _restaurant: string }
        Returns: boolean
      }
      verify_guest_order_payment: {
        Args: { _approval?: string; _id: string }
        Returns: string
      }
      verify_void_approval_code: {
        Args: { _bill_uid: string; _code: string; _restaurant_id: string }
        Returns: boolean
      }
      void_gift_card: {
        Args: { _card: string; _restaurant: string }
        Returns: {
          account_id: string
          balance: number
          code: string
          confirmed_at: string | null
          confirmed_by: string | null
          created_at: string
          created_by: string | null
          expires_on: string | null
          guest_name: string | null
          guest_phone: string | null
          id: string
          initial_amount: number
          issued_restaurant_id: string
          status: string
        }
        SetofOptions: {
          from: "*"
          to: "gift_cards"
          isOneToOne: true
          isSetofReturn: false
        }
      }
    }
    Enums: {
      app_role: "owner" | "staff"
      restaurant_role: "owner" | "manager" | "cashier" | "captain" | "kitchen"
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
      app_role: ["owner", "staff"],
      restaurant_role: ["owner", "manager", "cashier", "captain", "kitchen"],
    },
  },
} as const
