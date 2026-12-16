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
    PostgrestVersion: "14.15"
  }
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
      auth_email_otps: {
        Row: {
          attempts: number
          code_hash: string
          consumed_at: string | null
          created_at: string
          email: string
          expires_at: string
          id: string
          ip: string | null
        }
        Insert: {
          attempts?: number
          code_hash: string
          consumed_at?: string | null
          created_at?: string
          email: string
          expires_at: string
          id?: string
          ip?: string | null
        }
        Update: {
          attempts?: number
          code_hash?: string
          consumed_at?: string | null
          created_at?: string
          email?: string
          expires_at?: string
          id?: string
          ip?: string | null
        }
        Relationships: []
      }
      boutique_document_series: {
        Row: {
          doc_kind: string
          fiscal_year: string
          last_serial: number
          vendor_id: string
        }
        Insert: {
          doc_kind: string
          fiscal_year: string
          last_serial?: number
          vendor_id: string
        }
        Update: {
          doc_kind?: string
          fiscal_year?: string
          last_serial?: number
          vendor_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "boutique_document_series_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      boutique_send_backs: {
        Row: {
          created_at: string
          id: string
          items: Json
          notes: string | null
          order_id: string
          reason: string
          return_request_id: string | null
          status: string
          updated_at: string
          vendor_id: string
          vendor_order_id: string | null
          warehouse_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          items?: Json
          notes?: string | null
          order_id: string
          reason: string
          return_request_id?: string | null
          status?: string
          updated_at?: string
          vendor_id: string
          vendor_order_id?: string | null
          warehouse_id: string
        }
        Update: {
          created_at?: string
          id?: string
          items?: Json
          notes?: string | null
          order_id?: string
          reason?: string
          return_request_id?: string | null
          status?: string
          updated_at?: string
          vendor_id?: string
          vendor_order_id?: string | null
          warehouse_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "boutique_send_backs_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "boutique_send_backs_return_request_id_fkey"
            columns: ["return_request_id"]
            isOneToOne: false
            referencedRelation: "return_requests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "boutique_send_backs_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "boutique_send_backs_vendor_order_id_fkey"
            columns: ["vendor_order_id"]
            isOneToOne: false
            referencedRelation: "vendor_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "boutique_send_backs_warehouse_id_fkey"
            columns: ["warehouse_id"]
            isOneToOne: false
            referencedRelation: "warehouses"
            referencedColumns: ["id"]
          },
        ]
      }
      categories: {
        Row: {
          created_at: string
          description: string | null
          how_to_measure_image_url: string | null
          hsn_code_id: string | null
          id: string
          image_url: string | null
          name: string
          show_in_header: boolean
          show_on_home: boolean
          slug: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          description?: string | null
          how_to_measure_image_url?: string | null
          hsn_code_id?: string | null
          id?: string
          image_url?: string | null
          name: string
          show_in_header?: boolean
          show_on_home?: boolean
          slug: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          description?: string | null
          how_to_measure_image_url?: string | null
          hsn_code_id?: string | null
          id?: string
          image_url?: string | null
          name?: string
          show_in_header?: boolean
          show_on_home?: boolean
          slug?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "categories_hsn_code_id_fkey"
            columns: ["hsn_code_id"]
            isOneToOne: false
            referencedRelation: "hsn_codes"
            referencedColumns: ["id"]
          },
        ]
      }
      courier_partner_transporters: {
        Row: {
          created_at: string
          id: string
          match_names: string
          partner: string
          sort_order: number
          transporter_id: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          created_at?: string
          id?: string
          match_names?: string
          partner: string
          sort_order?: number
          transporter_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          match_names?: string
          partner?: string
          sort_order?: number
          transporter_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      courier_transporters: {
        Row: {
          courier_id: number
          courier_name: string
          transporter_id: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          courier_id: number
          courier_name: string
          transporter_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          courier_id?: number
          courier_name?: string
          transporter_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      credit_note_lines: {
        Row: {
          cgst_amount: number
          credit_note_id: string
          description: string
          gst_rate: number
          hsn_code: string | null
          id: string
          igst_amount: number
          invoice_line_id: string
          line_no: number
          order_item_id: string | null
          quantity: number
          sgst_amount: number
          taxable_value: number
          total: number
        }
        Insert: {
          cgst_amount?: number
          credit_note_id: string
          description: string
          gst_rate: number
          hsn_code?: string | null
          id?: string
          igst_amount?: number
          invoice_line_id: string
          line_no: number
          order_item_id?: string | null
          quantity: number
          sgst_amount?: number
          taxable_value: number
          total: number
        }
        Update: {
          cgst_amount?: number
          credit_note_id?: string
          description?: string
          gst_rate?: number
          hsn_code?: string | null
          id?: string
          igst_amount?: number
          invoice_line_id?: string
          line_no?: number
          order_item_id?: string | null
          quantity?: number
          sgst_amount?: number
          taxable_value?: number
          total?: number
        }
        Relationships: [
          {
            foreignKeyName: "credit_note_lines_credit_note_id_fkey"
            columns: ["credit_note_id"]
            isOneToOne: false
            referencedRelation: "credit_notes"
            referencedColumns: ["id"]
          },
        ]
      }
      credit_notes: {
        Row: {
          billing_name: string | null
          billing_state: string | null
          cgst_amount: number
          created_at: string
          credit_note_number: string
          id: string
          igst_amount: number
          invoice_date: string
          invoice_id: string
          invoice_number: string
          invoice_total: number
          issued_at: string
          order_id: string
          place_of_supply_code: string | null
          reason: string
          return_request_id: string | null
          seller_gstin: string | null
          seller_legal_name: string | null
          seller_name: string
          seller_state_code: string | null
          sgst_amount: number
          supply_type: string | null
          taxable_value: number
          total: number
          updated_at: string
          vendor_id: string
          vendor_order_id: string
        }
        Insert: {
          billing_name?: string | null
          billing_state?: string | null
          cgst_amount?: number
          created_at?: string
          credit_note_number: string
          id?: string
          igst_amount?: number
          invoice_date: string
          invoice_id: string
          invoice_number: string
          invoice_total: number
          issued_at?: string
          order_id: string
          place_of_supply_code?: string | null
          reason: string
          return_request_id?: string | null
          seller_gstin?: string | null
          seller_legal_name?: string | null
          seller_name: string
          seller_state_code?: string | null
          sgst_amount?: number
          supply_type?: string | null
          taxable_value: number
          total: number
          updated_at?: string
          vendor_id: string
          vendor_order_id: string
        }
        Update: {
          billing_name?: string | null
          billing_state?: string | null
          cgst_amount?: number
          created_at?: string
          credit_note_number?: string
          id?: string
          igst_amount?: number
          invoice_date?: string
          invoice_id?: string
          invoice_number?: string
          invoice_total?: number
          issued_at?: string
          order_id?: string
          place_of_supply_code?: string | null
          reason?: string
          return_request_id?: string | null
          seller_gstin?: string | null
          seller_legal_name?: string | null
          seller_name?: string
          seller_state_code?: string | null
          sgst_amount?: number
          supply_type?: string | null
          taxable_value?: number
          total?: number
          updated_at?: string
          vendor_id?: string
          vendor_order_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "credit_notes_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      delivery_challans: {
        Row: {
          challan_number: string
          created_at: string
          dispatch_from_address: Json
          dispatch_from_name: string
          dispatch_id: string | null
          id: string
          invoice_id: string
          issued_at: string
          order_id: string
          reason: string
          return_request_id: string | null
          send_back_id: string | null
          ship_to_address: Json
          ship_to_name: string
          value: number
          vendor_id: string
          vendor_order_id: string
        }
        Insert: {
          challan_number: string
          created_at?: string
          dispatch_from_address: Json
          dispatch_from_name: string
          dispatch_id?: string | null
          id?: string
          invoice_id: string
          issued_at?: string
          order_id: string
          reason?: string
          return_request_id?: string | null
          send_back_id?: string | null
          ship_to_address: Json
          ship_to_name: string
          value: number
          vendor_id: string
          vendor_order_id: string
        }
        Update: {
          challan_number?: string
          created_at?: string
          dispatch_from_address?: Json
          dispatch_from_name?: string
          dispatch_id?: string | null
          id?: string
          invoice_id?: string
          issued_at?: string
          order_id?: string
          reason?: string
          return_request_id?: string | null
          send_back_id?: string | null
          ship_to_address?: Json
          ship_to_name?: string
          value?: number
          vendor_id?: string
          vendor_order_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "delivery_challans_dispatch_id_fkey"
            columns: ["dispatch_id"]
            isOneToOne: false
            referencedRelation: "warehouse_dispatches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "delivery_challans_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "delivery_challans_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "delivery_challans_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "delivery_challans_vendor_order_id_fkey"
            columns: ["vendor_order_id"]
            isOneToOne: false
            referencedRelation: "vendor_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      discounts: {
        Row: {
          category_ids: string[] | null
          code: string
          created_at: string
          description: string | null
          discount_type: string
          discount_value: number
          expires_at: string | null
          id: string
          is_active: boolean
          max_uses: number | null
          min_order_amount: number | null
          name: string
          product_ids: string[] | null
          starts_at: string | null
          updated_at: string
          used_count: number
          vendor_id: string | null
        }
        Insert: {
          category_ids?: string[] | null
          code: string
          created_at?: string
          description?: string | null
          discount_type?: string
          discount_value?: number
          expires_at?: string | null
          id?: string
          is_active?: boolean
          max_uses?: number | null
          min_order_amount?: number | null
          name: string
          product_ids?: string[] | null
          starts_at?: string | null
          updated_at?: string
          used_count?: number
          vendor_id?: string | null
        }
        Update: {
          category_ids?: string[] | null
          code?: string
          created_at?: string
          description?: string | null
          discount_type?: string
          discount_value?: number
          expires_at?: string | null
          id?: string
          is_active?: boolean
          max_uses?: number | null
          min_order_amount?: number | null
          name?: string
          product_ids?: string[] | null
          starts_at?: string | null
          updated_at?: string
          used_count?: number
          vendor_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "discounts_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      disputes: {
        Row: {
          amount: number
          created_at: string
          id: string
          order_id: string | null
          payment_id: string | null
          razorpay_dispute_id: string
          reason_code: string | null
          respond_by: string | null
          status: string
          updated_at: string
        }
        Insert: {
          amount: number
          created_at?: string
          id?: string
          order_id?: string | null
          payment_id?: string | null
          razorpay_dispute_id: string
          reason_code?: string | null
          respond_by?: string | null
          status: string
          updated_at?: string
        }
        Update: {
          amount?: number
          created_at?: string
          id?: string
          order_id?: string | null
          payment_id?: string | null
          razorpay_dispute_id?: string
          reason_code?: string | null
          respond_by?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "disputes_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "disputes_payment_id_fkey"
            columns: ["payment_id"]
            isOneToOne: false
            referencedRelation: "payments"
            referencedColumns: ["id"]
          },
        ]
      }
      eway_bills: {
        Row: {
          cancel_alerted_at: string | null
          cancel_reason: string | null
          cancelled_at: string | null
          cancelled_by: string | null
          cgst_amount: number | null
          challan_id: string | null
          courier_chosen_at: string | null
          courier_id: number | null
          courier_name: string | null
          created_at: string
          dispatch_id: string | null
          document_date: string
          document_number: string
          document_type: string
          entered_at: string | null
          entered_by: string | null
          ewb_date: string | null
          ewb_number: string | null
          expiry_alerted_at: string | null
          exported_at: string | null
          exported_by: string | null
          extended_count: number
          from_address: Json
          from_name: string
          id: string
          igst_amount: number | null
          invoice_id: string | null
          items: Json | null
          last_extended_at: string | null
          leg: string
          order_id: string
          pdf_path: string | null
          pdf_uploaded_at: string | null
          reminded_at: string | null
          requested_by: string | null
          return_request_id: string | null
          send_back_id: string | null
          sgst_amount: number | null
          shipment_id: string | null
          status: string
          sub_supply_desc: string | null
          sub_supply_type: number
          supply_type: string
          taxable_value: number | null
          to_address: Json
          to_name: string
          transporter_id: string | null
          transporter_name: string | null
          updated_at: string
          valid_until: string | null
          value: number
          vendor_id: string
          vendor_order_id: string
        }
        Insert: {
          cancel_alerted_at?: string | null
          cancel_reason?: string | null
          cancelled_at?: string | null
          cancelled_by?: string | null
          cgst_amount?: number | null
          challan_id?: string | null
          courier_chosen_at?: string | null
          courier_id?: number | null
          courier_name?: string | null
          created_at?: string
          dispatch_id?: string | null
          document_date: string
          document_number: string
          document_type: string
          entered_at?: string | null
          entered_by?: string | null
          ewb_date?: string | null
          ewb_number?: string | null
          expiry_alerted_at?: string | null
          exported_at?: string | null
          exported_by?: string | null
          extended_count?: number
          from_address: Json
          from_name: string
          id?: string
          igst_amount?: number | null
          invoice_id?: string | null
          items?: Json | null
          last_extended_at?: string | null
          leg: string
          order_id: string
          pdf_path?: string | null
          pdf_uploaded_at?: string | null
          reminded_at?: string | null
          requested_by?: string | null
          return_request_id?: string | null
          send_back_id?: string | null
          sgst_amount?: number | null
          shipment_id?: string | null
          status?: string
          sub_supply_desc?: string | null
          sub_supply_type?: number
          supply_type?: string
          taxable_value?: number | null
          to_address: Json
          to_name: string
          transporter_id?: string | null
          transporter_name?: string | null
          updated_at?: string
          valid_until?: string | null
          value: number
          vendor_id: string
          vendor_order_id: string
        }
        Update: {
          cancel_alerted_at?: string | null
          cancel_reason?: string | null
          cancelled_at?: string | null
          cancelled_by?: string | null
          cgst_amount?: number | null
          challan_id?: string | null
          courier_chosen_at?: string | null
          courier_id?: number | null
          courier_name?: string | null
          created_at?: string
          dispatch_id?: string | null
          document_date?: string
          document_number?: string
          document_type?: string
          entered_at?: string | null
          entered_by?: string | null
          ewb_date?: string | null
          ewb_number?: string | null
          expiry_alerted_at?: string | null
          exported_at?: string | null
          exported_by?: string | null
          extended_count?: number
          from_address?: Json
          from_name?: string
          id?: string
          igst_amount?: number | null
          invoice_id?: string | null
          items?: Json | null
          last_extended_at?: string | null
          leg?: string
          order_id?: string
          pdf_path?: string | null
          pdf_uploaded_at?: string | null
          reminded_at?: string | null
          requested_by?: string | null
          return_request_id?: string | null
          send_back_id?: string | null
          sgst_amount?: number | null
          shipment_id?: string | null
          status?: string
          sub_supply_desc?: string | null
          sub_supply_type?: number
          supply_type?: string
          taxable_value?: number | null
          to_address?: Json
          to_name?: string
          transporter_id?: string | null
          transporter_name?: string | null
          updated_at?: string
          valid_until?: string | null
          value?: number
          vendor_id?: string
          vendor_order_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "eway_bills_challan_id_fkey"
            columns: ["challan_id"]
            isOneToOne: false
            referencedRelation: "delivery_challans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "eway_bills_dispatch_id_fkey"
            columns: ["dispatch_id"]
            isOneToOne: false
            referencedRelation: "warehouse_dispatches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "eway_bills_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "eway_bills_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "eway_bills_shipment_id_fkey"
            columns: ["shipment_id"]
            isOneToOne: false
            referencedRelation: "shipments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "eway_bills_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "eway_bills_vendor_order_id_fkey"
            columns: ["vendor_order_id"]
            isOneToOne: false
            referencedRelation: "vendor_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      fee_invoice_series: {
        Row: {
          fiscal_year: string
          last_serial: number
        }
        Insert: {
          fiscal_year: string
          last_serial?: number
        }
        Update: {
          fiscal_year?: string
          last_serial?: number
        }
        Relationships: []
      }
      fee_invoices: {
        Row: {
          cgst_amount: number
          commission_amount: number
          created_at: string
          founding_waiver: boolean
          gst_rate: number
          id: string
          logistics_fee_amount: number
          logistics_sac_code: string | null
          processing_fee_amount: number
          igst_amount: number
          invoice_number: string
          issued_at: string
          order_count: number
          payout_date: string
          period_end: string | null
          period_start: string | null
          product_value: number
          recipient_address: Json | null
          recipient_gstin: string | null
          recipient_legal_name: string | null
          recipient_name: string
          recipient_pan: string | null
          recipient_state_code: string | null
          sac_code: string
          sgst_amount: number
          supplier_cin: string
          supplier_gstin: string
          supplier_name: string
          supplier_state_code: string
          supply_type: string
          taxable_value: number
          tech_fee_amount: number
          total: number
          updated_at: string
          vendor_id: string
          vendor_order_ids: string[]
        }
        Insert: {
          cgst_amount?: number
          commission_amount: number
          created_at?: string
          founding_waiver?: boolean
          gst_rate: number
          id?: string
          logistics_fee_amount?: number
          logistics_sac_code?: string | null
          processing_fee_amount?: number
          igst_amount?: number
          invoice_number: string
          issued_at?: string
          order_count: number
          payout_date: string
          period_end?: string | null
          period_start?: string | null
          product_value: number
          recipient_address?: Json | null
          recipient_gstin?: string | null
          recipient_legal_name?: string | null
          recipient_name: string
          recipient_pan?: string | null
          recipient_state_code?: string | null
          sac_code: string
          sgst_amount?: number
          supplier_cin: string
          supplier_gstin: string
          supplier_name: string
          supplier_state_code: string
          supply_type: string
          taxable_value: number
          tech_fee_amount: number
          total: number
          updated_at?: string
          vendor_id: string
          vendor_order_ids: string[]
        }
        Update: {
          cgst_amount?: number
          commission_amount?: number
          created_at?: string
          founding_waiver?: boolean
          gst_rate?: number
          id?: string
          logistics_fee_amount?: number
          logistics_sac_code?: string | null
          processing_fee_amount?: number
          igst_amount?: number
          invoice_number?: string
          issued_at?: string
          order_count?: number
          payout_date?: string
          period_end?: string | null
          period_start?: string | null
          product_value?: number
          recipient_address?: Json | null
          recipient_gstin?: string | null
          recipient_legal_name?: string | null
          recipient_name?: string
          recipient_pan?: string | null
          recipient_state_code?: string | null
          sac_code?: string
          sgst_amount?: number
          supplier_cin?: string
          supplier_gstin?: string
          supplier_name?: string
          supplier_state_code?: string
          supply_type?: string
          taxable_value?: number
          tech_fee_amount?: number
          total?: number
          updated_at?: string
          vendor_id?: string
          vendor_order_ids?: string[]
        }
        Relationships: [
          {
            foreignKeyName: "fee_invoices_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      flash_sales: {
        Row: {
          created_at: string
          description: string | null
          discount_percentage: number
          ends_at: string
          id: string
          is_active: boolean
          name: string
          product_ids: string[]
          starts_at: string
          updated_at: string
          vendor_id: string | null
        }
        Insert: {
          created_at?: string
          description?: string | null
          discount_percentage?: number
          ends_at: string
          id?: string
          is_active?: boolean
          name: string
          product_ids?: string[]
          starts_at: string
          updated_at?: string
          vendor_id?: string | null
        }
        Update: {
          created_at?: string
          description?: string | null
          discount_percentage?: number
          ends_at?: string
          id?: string
          is_active?: boolean
          name?: string
          product_ids?: string[]
          starts_at?: string
          updated_at?: string
          vendor_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "flash_sales_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      gift_cards: {
        Row: {
          code: string
          created_at: string
          current_balance: number
          expires_at: string | null
          id: string
          initial_balance: number
          is_active: boolean
          message: string | null
          purchaser_user_id: string | null
          recipient_email: string | null
          recipient_name: string | null
          updated_at: string
        }
        Insert: {
          code: string
          created_at?: string
          current_balance: number
          expires_at?: string | null
          id?: string
          initial_balance: number
          is_active?: boolean
          message?: string | null
          purchaser_user_id?: string | null
          recipient_email?: string | null
          recipient_name?: string | null
          updated_at?: string
        }
        Update: {
          code?: string
          created_at?: string
          current_balance?: number
          expires_at?: string | null
          id?: string
          initial_balance?: number
          is_active?: boolean
          message?: string | null
          purchaser_user_id?: string | null
          recipient_email?: string | null
          recipient_name?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      hero_slides: {
        Row: {
          align: string
          created_at: string
          cta_href: string | null
          cta_label: string | null
          ends_at: string | null
          eyebrow: string | null
          id: string
          image_url: string | null
          is_active: boolean
          mobile_image_url: string | null
          position: number
          secondary_cta_href: string | null
          secondary_cta_label: string | null
          show_overlay: boolean
          starts_at: string | null
          subtitle: string | null
          title: string | null
          title_accent: string | null
          updated_at: string
          video_url: string | null
        }
        Insert: {
          align?: string
          created_at?: string
          cta_href?: string | null
          cta_label?: string | null
          ends_at?: string | null
          eyebrow?: string | null
          id?: string
          image_url?: string | null
          is_active?: boolean
          mobile_image_url?: string | null
          position?: number
          secondary_cta_href?: string | null
          secondary_cta_label?: string | null
          show_overlay?: boolean
          starts_at?: string | null
          subtitle?: string | null
          title?: string | null
          title_accent?: string | null
          updated_at?: string
          video_url?: string | null
        }
        Update: {
          align?: string
          created_at?: string
          cta_href?: string | null
          cta_label?: string | null
          ends_at?: string | null
          eyebrow?: string | null
          id?: string
          image_url?: string | null
          is_active?: boolean
          mobile_image_url?: string | null
          position?: number
          secondary_cta_href?: string | null
          secondary_cta_label?: string | null
          show_overlay?: boolean
          starts_at?: string | null
          subtitle?: string | null
          title?: string | null
          title_accent?: string | null
          updated_at?: string
          video_url?: string | null
        }
        Relationships: []
      }
      hsn_codes: {
        Row: {
          code: string
          created_at: string
          description: string
          gst_rate: number
          gst_rate_above_limit: number | null
          id: string
          is_active: boolean
          price_limit: number | null
          updated_at: string
        }
        Insert: {
          code: string
          created_at?: string
          description: string
          gst_rate: number
          gst_rate_above_limit?: number | null
          id?: string
          is_active?: boolean
          price_limit?: number | null
          updated_at?: string
        }
        Update: {
          code?: string
          created_at?: string
          description?: string
          gst_rate?: number
          gst_rate_above_limit?: number | null
          id?: string
          is_active?: boolean
          price_limit?: number | null
          updated_at?: string
        }
        Relationships: []
      }
      indian_states: {
        Row: {
          gst_code: string
          name: string
        }
        Insert: {
          gst_code: string
          name: string
        }
        Update: {
          gst_code?: string
          name?: string
        }
        Relationships: []
      }
      invoice_lines: {
        Row: {
          cgst_amount: number
          color: string | null
          description: string
          discount: number
          gst_rate: number
          hsn_code: string | null
          id: string
          igst_amount: number
          invoice_id: string
          line_no: number
          order_item_id: string | null
          quantity: number
          sgst_amount: number
          size: string | null
          sku: string | null
          taxable_value: number
          total: number
          unit_price: number
        }
        Insert: {
          cgst_amount?: number
          color?: string | null
          description: string
          discount?: number
          gst_rate: number
          hsn_code?: string | null
          id?: string
          igst_amount?: number
          invoice_id: string
          line_no: number
          order_item_id?: string | null
          quantity: number
          sgst_amount?: number
          size?: string | null
          sku?: string | null
          taxable_value: number
          total: number
          unit_price: number
        }
        Update: {
          cgst_amount?: number
          color?: string | null
          description?: string
          discount?: number
          gst_rate?: number
          hsn_code?: string | null
          id?: string
          igst_amount?: number
          invoice_id?: string
          line_no?: number
          order_item_id?: string | null
          quantity?: number
          sgst_amount?: number
          size?: string | null
          sku?: string | null
          taxable_value?: number
          total?: number
          unit_price?: number
        }
        Relationships: [
          {
            foreignKeyName: "invoice_lines_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id"]
          },
        ]
      }
      invoice_series: {
        Row: {
          fiscal_year: string
          last_serial: number
          vendor_id: string
        }
        Insert: {
          fiscal_year: string
          last_serial?: number
          vendor_id: string
        }
        Update: {
          fiscal_year?: string
          last_serial?: number
          vendor_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "invoice_series_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      invoices: {
        Row: {
          billing_address: Json
          billing_name: string
          billing_state: string | null
          cgst_amount: number
          created_at: string
          discount_amount: number
          discount_code: string | null
          id: string
          igst_amount: number
          invoice_number: string
          issued_at: string
          order_date: string | null
          order_id: string
          order_number: string | null
          place_of_supply_code: string | null
          seller_address: Json | null
          seller_gstin: string | null
          seller_legal_name: string | null
          seller_name: string
          seller_pan: string | null
          seller_state: string | null
          seller_state_code: string | null
          sgst_amount: number
          ship_to_address: Json | null
          ship_to_name: string | null
          shipping_cost: number
          subtotal: number
          supply_type: string | null
          tax_amount: number
          taxable_value: number | null
          total: number
          updated_at: string
          vendor_id: string
          vendor_order_id: string
        }
        Insert: {
          billing_address: Json
          billing_name: string
          billing_state?: string | null
          cgst_amount?: number
          created_at?: string
          discount_amount?: number
          discount_code?: string | null
          id?: string
          igst_amount?: number
          invoice_number: string
          issued_at?: string
          order_date?: string | null
          order_id: string
          order_number?: string | null
          place_of_supply_code?: string | null
          seller_address?: Json | null
          seller_gstin?: string | null
          seller_legal_name?: string | null
          seller_name: string
          seller_pan?: string | null
          seller_state?: string | null
          seller_state_code?: string | null
          sgst_amount?: number
          ship_to_address?: Json | null
          ship_to_name?: string | null
          shipping_cost?: number
          subtotal: number
          supply_type?: string | null
          tax_amount?: number
          taxable_value?: number | null
          total: number
          updated_at?: string
          vendor_id: string
          vendor_order_id: string
        }
        Update: {
          billing_address?: Json
          billing_name?: string
          billing_state?: string | null
          cgst_amount?: number
          created_at?: string
          discount_amount?: number
          discount_code?: string | null
          id?: string
          igst_amount?: number
          invoice_number?: string
          issued_at?: string
          order_date?: string | null
          order_id?: string
          order_number?: string | null
          place_of_supply_code?: string | null
          seller_address?: Json | null
          seller_gstin?: string | null
          seller_legal_name?: string | null
          seller_name?: string
          seller_pan?: string | null
          seller_state?: string | null
          seller_state_code?: string | null
          sgst_amount?: number
          ship_to_address?: Json | null
          ship_to_name?: string | null
          shipping_cost?: number
          subtotal?: number
          supply_type?: string | null
          tax_amount?: number
          taxable_value?: number | null
          total?: number
          updated_at?: string
          vendor_id?: string
          vendor_order_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "invoices_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_vendor_order_id_fkey"
            columns: ["vendor_order_id"]
            isOneToOne: true
            referencedRelation: "vendor_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      loyalty_points: {
        Row: {
          created_at: string
          id: string
          lifetime_points: number
          tier: string
          total_points: number
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          lifetime_points?: number
          tier?: string
          total_points?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          lifetime_points?: number
          tier?: string
          total_points?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      loyalty_transactions: {
        Row: {
          created_at: string
          description: string | null
          id: string
          order_id: string | null
          points: number
          transaction_type: string
          user_id: string
        }
        Insert: {
          created_at?: string
          description?: string | null
          id?: string
          order_id?: string | null
          points: number
          transaction_type: string
          user_id: string
        }
        Update: {
          created_at?: string
          description?: string | null
          id?: string
          order_id?: string | null
          points?: number
          transaction_type?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "loyalty_transactions_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      memberships: {
        Row: {
          amount_paid: number
          auto_renew: boolean
          cancelled_at: string | null
          created_at: string
          expires_at: string
          id: string
          plan: Database["public"]["Enums"]["membership_plan"]
          started_at: string
          status: Database["public"]["Enums"]["membership_status"]
          updated_at: string
          user_id: string
        }
        Insert: {
          amount_paid?: number
          auto_renew?: boolean
          cancelled_at?: string | null
          created_at?: string
          expires_at: string
          id?: string
          plan: Database["public"]["Enums"]["membership_plan"]
          started_at?: string
          status?: Database["public"]["Enums"]["membership_status"]
          updated_at?: string
          user_id: string
        }
        Update: {
          amount_paid?: number
          auto_renew?: boolean
          cancelled_at?: string | null
          created_at?: string
          expires_at?: string
          id?: string
          plan?: Database["public"]["Enums"]["membership_plan"]
          started_at?: string
          status?: Database["public"]["Enums"]["membership_status"]
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      newsletter_subscribers: {
        Row: {
          email: string
          id: string
          is_subscribed: boolean
          name: string | null
          subscribed_at: string
          unsubscribed_at: string | null
        }
        Insert: {
          email: string
          id?: string
          is_subscribed?: boolean
          name?: string | null
          subscribed_at?: string
          unsubscribed_at?: string | null
        }
        Update: {
          email?: string
          id?: string
          is_subscribed?: boolean
          name?: string | null
          subscribed_at?: string
          unsubscribed_at?: string | null
        }
        Relationships: []
      }
      notifications: {
        Row: {
          body: string | null
          category: string
          created_at: string
          id: string
          link_url: string | null
          read_at: string | null
          title: string
          type: string
          user_id: string
        }
        Insert: {
          body?: string | null
          category: string
          created_at?: string
          id?: string
          link_url?: string | null
          read_at?: string | null
          title: string
          type: string
          user_id: string
        }
        Update: {
          body?: string | null
          category?: string
          created_at?: string
          id?: string
          link_url?: string | null
          read_at?: string | null
          title?: string
          type?: string
          user_id?: string
        }
        Relationships: []
      }
      order_cancellations: {
        Row: {
          cancelled_by: string | null
          created_at: string
          id: string
          order_id: string
          reason: string | null
          refund_amount: number | null
          refund_fee: number
          refund_fee_gst: number
          refund_id: string | null
          refund_method: string | null
          updated_at: string
          vendor_order_id: string
          was_already_shipped: boolean
        }
        Insert: {
          cancelled_by?: string | null
          created_at?: string
          id?: string
          order_id: string
          reason?: string | null
          refund_amount?: number | null
          refund_fee?: number
          refund_fee_gst?: number
          refund_id?: string | null
          refund_method?: string | null
          updated_at?: string
          vendor_order_id: string
          was_already_shipped?: boolean
        }
        Update: {
          cancelled_by?: string | null
          created_at?: string
          id?: string
          order_id?: string
          reason?: string | null
          refund_amount?: number | null
          refund_fee?: number
          refund_fee_gst?: number
          refund_id?: string | null
          refund_method?: string | null
          updated_at?: string
          vendor_order_id?: string
          was_already_shipped?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "order_cancellations_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_cancellations_refund_id_fkey"
            columns: ["refund_id"]
            isOneToOne: false
            referencedRelation: "refunds"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_cancellations_vendor_order_id_fkey"
            columns: ["vendor_order_id"]
            isOneToOne: false
            referencedRelation: "vendor_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      order_items: {
        Row: {
          color: string | null
          created_at: string
          customisation: Json | null
          customisation_price: number
          discount_amount: number | null
          id: string
          is_returnable: boolean
          made_to_order: boolean
          order_id: string
          prep_days: number | null
          price: number
          product_id: string
          product_title: string
          quantity: number
          size: string | null
          sku: string | null
          sold_out_extra: number
          sold_out_terms: Json | null
          variant_id: string
          variant_title: string | null
          vendor_id: string | null
          vendor_order_id: string | null
        }
        Insert: {
          color?: string | null
          created_at?: string
          customisation?: Json | null
          customisation_price?: number
          discount_amount?: number | null
          id?: string
          is_returnable?: boolean
          made_to_order?: boolean
          order_id: string
          prep_days?: number | null
          price: number
          product_id: string
          product_title: string
          quantity: number
          size?: string | null
          sku?: string | null
          sold_out_extra?: number
          sold_out_terms?: Json | null
          variant_id: string
          variant_title?: string | null
          vendor_id?: string | null
          vendor_order_id?: string | null
        }
        Update: {
          color?: string | null
          created_at?: string
          customisation?: Json | null
          customisation_price?: number
          discount_amount?: number | null
          id?: string
          is_returnable?: boolean
          made_to_order?: boolean
          order_id?: string
          prep_days?: number | null
          price?: number
          product_id?: string
          product_title?: string
          quantity?: number
          size?: string | null
          sku?: string | null
          sold_out_extra?: number
          sold_out_terms?: Json | null
          variant_id?: string
          variant_title?: string | null
          vendor_id?: string | null
          vendor_order_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "order_items_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_items_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_items_vendor_order_id_fkey"
            columns: ["vendor_order_id"]
            isOneToOne: false
            referencedRelation: "vendor_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      order_list_seen: {
        Row: {
          last_seen_at: string
          list_key: string
          user_id: string
        }
        Insert: {
          last_seen_at?: string
          list_key: string
          user_id: string
        }
        Update: {
          last_seen_at?: string
          list_key?: string
          user_id?: string
        }
        Relationships: []
      }
      orders: {
        Row: {
          cod_charge: number
          confirmation_email_sent_at: string | null
          created_at: string
          customer_email: string
          customer_name: string
          customer_phone: string
          discount_amount: number
          discount_code: string | null
          estimated_delivery_date: string | null
          fulfilment_route: string
          guest_attached_at: string | null
          guest_checkout: boolean
          id: string
          marketing_opt_in: boolean | null
          notes: string | null
          order_status: string
          paid_via: string | null
          payment_method: string
          payment_status: string
          razorpay_order_id: string | null
          razorpay_payment_id: string | null
          shipping_address: Json
          shipping_cost: number
          site_url: string | null
          subtotal: number
          terms_accepted_at: string | null
          terms_version: string | null
          total: number
          unpaid_alert_sent_at: string | null
          updated_at: string
          user_id: string | null
          vendor_email_sent_at: string | null
          wallet_amount: number
          warehouse_id: string | null
        }
        Insert: {
          cod_charge?: number
          confirmation_email_sent_at?: string | null
          created_at?: string
          customer_email: string
          customer_name: string
          customer_phone: string
          discount_amount?: number
          discount_code?: string | null
          estimated_delivery_date?: string | null
          fulfilment_route?: string
          guest_attached_at?: string | null
          guest_checkout?: boolean
          id?: string
          marketing_opt_in?: boolean | null
          notes?: string | null
          order_status?: string
          paid_via?: string | null
          payment_method: string
          payment_status?: string
          razorpay_order_id?: string | null
          razorpay_payment_id?: string | null
          shipping_address: Json
          shipping_cost?: number
          site_url?: string | null
          subtotal: number
          terms_accepted_at?: string | null
          terms_version?: string | null
          total: number
          unpaid_alert_sent_at?: string | null
          updated_at?: string
          user_id?: string | null
          vendor_email_sent_at?: string | null
          wallet_amount?: number
          warehouse_id?: string | null
        }
        Update: {
          cod_charge?: number
          confirmation_email_sent_at?: string | null
          created_at?: string
          customer_email?: string
          customer_name?: string
          customer_phone?: string
          discount_amount?: number
          discount_code?: string | null
          estimated_delivery_date?: string | null
          fulfilment_route?: string
          guest_attached_at?: string | null
          guest_checkout?: boolean
          id?: string
          marketing_opt_in?: boolean | null
          notes?: string | null
          order_status?: string
          paid_via?: string | null
          payment_method?: string
          payment_status?: string
          razorpay_order_id?: string | null
          razorpay_payment_id?: string | null
          shipping_address?: Json
          shipping_cost?: number
          site_url?: string | null
          subtotal?: number
          terms_accepted_at?: string | null
          terms_version?: string | null
          total?: number
          unpaid_alert_sent_at?: string | null
          updated_at?: string
          user_id?: string | null
          vendor_email_sent_at?: string | null
          wallet_amount?: number
          warehouse_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "orders_warehouse_id_fkey"
            columns: ["warehouse_id"]
            isOneToOne: false
            referencedRelation: "warehouses"
            referencedColumns: ["id"]
          },
        ]
      }
      payment_events: {
        Row: {
          event_type: string
          id: string
          order_id: string | null
          payment_id: string | null
          raw_payload: Json
          razorpay_entity_id: string | null
          received_at: string
        }
        Insert: {
          event_type: string
          id?: string
          order_id?: string | null
          payment_id?: string | null
          raw_payload: Json
          razorpay_entity_id?: string | null
          received_at?: string
        }
        Update: {
          event_type?: string
          id?: string
          order_id?: string | null
          payment_id?: string | null
          raw_payload?: Json
          razorpay_entity_id?: string | null
          received_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "payment_events_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_events_payment_id_fkey"
            columns: ["payment_id"]
            isOneToOne: false
            referencedRelation: "payments"
            referencedColumns: ["id"]
          },
        ]
      }
      payments: {
        Row: {
          amount: number
          created_at: string
          gateway_fee: number | null
          gateway_tax: number | null
          id: string
          metadata: Json | null
          order_id: string
          payment_method: string
          payment_status: string
          refund_amount: number | null
          refund_reason: string | null
          transaction_id: string | null
          updated_at: string
        }
        Insert: {
          amount: number
          created_at?: string
          gateway_fee?: number | null
          gateway_tax?: number | null
          id?: string
          metadata?: Json | null
          order_id: string
          payment_method: string
          payment_status?: string
          refund_amount?: number | null
          refund_reason?: string | null
          transaction_id?: string | null
          updated_at?: string
        }
        Update: {
          amount?: number
          created_at?: string
          gateway_fee?: number | null
          gateway_tax?: number | null
          id?: string
          metadata?: Json | null
          order_id?: string
          payment_method?: string
          payment_status?: string
          refund_amount?: number | null
          refund_reason?: string | null
          transaction_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "payments_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      platform_credit_notes: {
        Row: {
          billing_address: Json | null
          billing_name: string | null
          billing_state: string | null
          cgst_amount: number
          cod_amount: number
          created_at: string
          credit_note_number: string
          gst_rate: number
          id: string
          igst_amount: number
          invoice_date: string
          invoice_number: string
          invoice_total: number
          issued_at: string
          order_id: string
          place_of_supply_code: string | null
          platform_invoice_id: string
          reason: string
          sac_code: string
          sgst_amount: number
          shipping_amount: number
          supplier_gstin: string
          supplier_name: string
          supplier_state_code: string
          supply_type: string
          taxable_value: number
          total: number
          updated_at: string
          vendor_order_id: string
        }
        Insert: {
          billing_address?: Json | null
          billing_name?: string | null
          billing_state?: string | null
          cgst_amount?: number
          cod_amount?: number
          created_at?: string
          credit_note_number: string
          gst_rate: number
          id?: string
          igst_amount?: number
          invoice_date: string
          invoice_number: string
          invoice_total: number
          issued_at?: string
          order_id: string
          place_of_supply_code?: string | null
          platform_invoice_id: string
          reason: string
          sac_code: string
          sgst_amount?: number
          shipping_amount?: number
          supplier_gstin: string
          supplier_name: string
          supplier_state_code: string
          supply_type: string
          taxable_value: number
          total: number
          updated_at?: string
          vendor_order_id: string
        }
        Update: {
          billing_address?: Json | null
          billing_name?: string | null
          billing_state?: string | null
          cgst_amount?: number
          cod_amount?: number
          created_at?: string
          credit_note_number?: string
          gst_rate?: number
          id?: string
          igst_amount?: number
          invoice_date?: string
          invoice_number?: string
          invoice_total?: number
          issued_at?: string
          order_id?: string
          place_of_supply_code?: string | null
          platform_invoice_id?: string
          reason?: string
          sac_code?: string
          sgst_amount?: number
          shipping_amount?: number
          supplier_gstin?: string
          supplier_name?: string
          supplier_state_code?: string
          supply_type?: string
          taxable_value?: number
          total?: number
          updated_at?: string
          vendor_order_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "platform_credit_notes_platform_invoice_id_fkey"
            columns: ["platform_invoice_id"]
            isOneToOne: true
            referencedRelation: "platform_invoices"
            referencedColumns: ["id"]
          },
        ]
      }
      platform_invoices: {
        Row: {
          billing_address: Json | null
          billing_name: string | null
          billing_state: string | null
          cancellation_fee_amount: number
          cgst_amount: number
          cod_amount: number
          created_at: string
          goods_invoice_id: string | null
          gst_rate: number
          id: string
          igst_amount: number
          invoice_number: string
          issued_at: string
          order_cancellation_id: string | null
          order_id: string
          place_of_supply_code: string | null
          sac_code: string
          sgst_amount: number
          shipping_amount: number
          supplier_gstin: string
          supplier_name: string
          supplier_state_code: string
          supply_type: string
          taxable_value: number
          total: number
          updated_at: string
          vendor_order_id: string
        }
        Insert: {
          billing_address?: Json | null
          billing_name?: string | null
          billing_state?: string | null
          cancellation_fee_amount?: number
          cgst_amount?: number
          cod_amount?: number
          created_at?: string
          goods_invoice_id?: string | null
          gst_rate: number
          id?: string
          igst_amount?: number
          invoice_number: string
          issued_at?: string
          order_cancellation_id?: string | null
          order_id: string
          place_of_supply_code?: string | null
          sac_code: string
          sgst_amount?: number
          shipping_amount?: number
          supplier_gstin: string
          supplier_name: string
          supplier_state_code: string
          supply_type: string
          taxable_value: number
          total: number
          updated_at?: string
          vendor_order_id: string
        }
        Update: {
          billing_address?: Json | null
          billing_name?: string | null
          billing_state?: string | null
          cancellation_fee_amount?: number
          cgst_amount?: number
          cod_amount?: number
          created_at?: string
          goods_invoice_id?: string | null
          gst_rate?: number
          id?: string
          igst_amount?: number
          invoice_number?: string
          issued_at?: string
          order_cancellation_id?: string | null
          order_id?: string
          place_of_supply_code?: string | null
          sac_code?: string
          sgst_amount?: number
          shipping_amount?: number
          supplier_gstin?: string
          supplier_name?: string
          supplier_state_code?: string
          supply_type?: string
          taxable_value?: number
          total?: number
          updated_at?: string
          vendor_order_id?: string
        }
        Relationships: []
      }
      platform_rates: {
        Row: {
          charge_courier_to_boutique: boolean
          created_at: string
          created_by: string | null
          effective_from: string
          fee_gst_pct: number
          fee_sac_code: string
          gst_tcs_pct: number
          id: string
          logistics_fee_per_piece: number
          logistics_sac_code: string
          marketplace_commission_pct: number
          note: string | null
          payment_gateway_fee_pct: number
          processing_fee_pct: number
          emi_processing_fee_pct: number
          payout_cutoff_time: string
          payout_cutoff_weekday: number
          payout_hold_hours: number
          payout_weekday: number
          tds_individual_exempt_upto: number
          tds_no_pan_pct: number
          tds_pct: number
          technology_fee_pct: number
        }
        Insert: {
          charge_courier_to_boutique?: boolean
          created_at?: string
          created_by?: string | null
          effective_from: string
          fee_gst_pct?: number
          fee_sac_code?: string
          gst_tcs_pct?: number
          id?: string
          logistics_fee_per_piece?: number
          logistics_sac_code?: string
          marketplace_commission_pct?: number
          note?: string | null
          payment_gateway_fee_pct?: number
          processing_fee_pct?: number
          emi_processing_fee_pct?: number
          payout_cutoff_time?: string
          payout_cutoff_weekday?: number
          payout_hold_hours?: number
          payout_weekday?: number
          tds_individual_exempt_upto?: number
          tds_no_pan_pct?: number
          tds_pct?: number
          technology_fee_pct?: number
        }
        Update: {
          charge_courier_to_boutique?: boolean
          created_at?: string
          created_by?: string | null
          effective_from?: string
          fee_gst_pct?: number
          fee_sac_code?: string
          gst_tcs_pct?: number
          id?: string
          logistics_fee_per_piece?: number
          logistics_sac_code?: string
          marketplace_commission_pct?: number
          note?: string | null
          payment_gateway_fee_pct?: number
          processing_fee_pct?: number
          emi_processing_fee_pct?: number
          payout_cutoff_time?: string
          payout_cutoff_weekday?: number
          payout_hold_hours?: number
          payout_weekday?: number
          tds_individual_exempt_upto?: number
          tds_no_pan_pct?: number
          tds_pct?: number
          technology_fee_pct?: number
        }
        Relationships: []
      }
      platform_settings: {
        Row: {
          cod_fee_pct: number
          customer_shipping_enabled: boolean
          default_prep_days: number
          eway_bill_email: string
          eway_bill_portal_user_id: string | null
          eway_bill_subuser_mobile: string | null
          eway_bill_threshold: number
          eway_bill_transporter_id: string | null
          eway_bill_transporter_name: string
          founding_from: string | null
          founding_until: string | null
          guest_cod_enabled: boolean
          id: boolean
          launch_date: string | null
          payout_auto_send: boolean
          payout_rail: string
          payout_settlement_days: number
          refund_charge_gst_pct: number
          refund_charge_pct: number
          return_evidence_required: boolean
          return_vendor_sla_hours: number
          return_window_hours: number
          review_images_require_approval: boolean
          updated_at: string
          updated_by: string | null
          warehouse_cutoff_hour: number
          warehouse_handling_days: number
          warehouse_inbound_transit_days: number
          warehouse_max_wait_days: number
          warehouse_routing_enabled: boolean
        }
        Insert: {
          cod_fee_pct?: number
          customer_shipping_enabled?: boolean
          default_prep_days?: number
          eway_bill_email?: string
          eway_bill_portal_user_id?: string | null
          eway_bill_subuser_mobile?: string | null
          eway_bill_threshold?: number
          eway_bill_transporter_id?: string | null
          eway_bill_transporter_name?: string
          founding_from?: string | null
          founding_until?: string | null
          guest_cod_enabled?: boolean
          id?: boolean
          launch_date?: string | null
          payout_auto_send?: boolean
          payout_rail?: string
          payout_settlement_days?: number
          refund_charge_gst_pct?: number
          refund_charge_pct?: number
          return_evidence_required?: boolean
          return_vendor_sla_hours?: number
          return_window_hours?: number
          review_images_require_approval?: boolean
          updated_at?: string
          updated_by?: string | null
          warehouse_cutoff_hour?: number
          warehouse_handling_days?: number
          warehouse_inbound_transit_days?: number
          warehouse_max_wait_days?: number
          warehouse_routing_enabled?: boolean
        }
        Update: {
          cod_fee_pct?: number
          customer_shipping_enabled?: boolean
          default_prep_days?: number
          eway_bill_email?: string
          eway_bill_portal_user_id?: string | null
          eway_bill_subuser_mobile?: string | null
          eway_bill_threshold?: number
          eway_bill_transporter_id?: string | null
          eway_bill_transporter_name?: string
          founding_from?: string | null
          founding_until?: string | null
          guest_cod_enabled?: boolean
          id?: boolean
          launch_date?: string | null
          payout_auto_send?: boolean
          payout_rail?: string
          payout_settlement_days?: number
          refund_charge_gst_pct?: number
          refund_charge_pct?: number
          return_evidence_required?: boolean
          return_vendor_sla_hours?: number
          return_window_hours?: number
          review_images_require_approval?: boolean
          updated_at?: string
          updated_by?: string | null
          warehouse_cutoff_hour?: number
          warehouse_handling_days?: number
          warehouse_inbound_transit_days?: number
          warehouse_max_wait_days?: number
          warehouse_routing_enabled?: boolean
        }
        Relationships: []
      }
      problem_reports: {
        Row: {
          admin_note: string | null
          admins_emailed_at: string | null
          boutiques_emailed_at: string | null
          created_at: string
          customer_emailed_at: string | null
          id: string
          items: Json
          note: string
          order_id: string
          photo_urls: string[]
          reason: string
          resolved_at: string | null
          resolved_by: string | null
          status: string
          ticket: string
          updated_at: string
          user_id: string | null
          vendor_ids: string[]
          vendor_order_ids: string[]
          video_url: string
        }
        Insert: {
          admin_note?: string | null
          admins_emailed_at?: string | null
          boutiques_emailed_at?: string | null
          created_at?: string
          customer_emailed_at?: string | null
          id?: string
          items: Json
          note: string
          order_id: string
          photo_urls: string[]
          reason: string
          resolved_at?: string | null
          resolved_by?: string | null
          status?: string
          ticket: string
          updated_at?: string
          user_id?: string | null
          vendor_ids: string[]
          vendor_order_ids: string[]
          video_url: string
        }
        Update: {
          admin_note?: string | null
          admins_emailed_at?: string | null
          boutiques_emailed_at?: string | null
          created_at?: string
          customer_emailed_at?: string | null
          id?: string
          items?: Json
          note?: string
          order_id?: string
          photo_urls?: string[]
          reason?: string
          resolved_at?: string | null
          resolved_by?: string | null
          status?: string
          ticket?: string
          updated_at?: string
          user_id?: string | null
          vendor_ids?: string[]
          vendor_order_ids?: string[]
          video_url?: string
        }
        Relationships: [
          {
            foreignKeyName: "problem_reports_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      product_comparisons: {
        Row: {
          created_at: string
          id: string
          product_ids: string[]
          session_id: string | null
          updated_at: string
          user_id: string | null
        }
        Insert: {
          created_at?: string
          id?: string
          product_ids?: string[]
          session_id?: string | null
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          product_ids?: string[]
          session_id?: string | null
          updated_at?: string
          user_id?: string | null
        }
        Relationships: []
      }
      product_reviews: {
        Row: {
          created_at: string
          helpful_count: number
          id: string
          is_approved: boolean
          is_verified_purchase: boolean
          product_id: string
          rating: number
          review_text: string | null
          title: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          helpful_count?: number
          id?: string
          is_approved?: boolean
          is_verified_purchase?: boolean
          product_id: string
          rating: number
          review_text?: string | null
          title?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          helpful_count?: number
          id?: string
          is_approved?: boolean
          is_verified_purchase?: boolean
          product_id?: string
          rating?: number
          review_text?: string | null
          title?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_reviews_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      product_variants: {
        Row: {
          created_at: string
          id: string
          image_url: string | null
          low_stock_threshold: number | null
          images: string[]
          name: string
          options: Json
          price: number | null
          product_id: string
          product_value: number | null
          sku: string | null
          stock: number
          updated_at: string
        }
        Insert: {
          created_at?: string
          id?: string
          image_url?: string | null
          low_stock_threshold?: number | null
          images?: string[]
          name: string
          options?: Json
          price?: number | null
          product_id: string
          product_value?: number | null
          sku?: string | null
          stock?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          image_url?: string | null
          low_stock_threshold?: number | null
          images?: string[]
          name?: string
          options?: Json
          price?: number | null
          product_id?: string
          product_value?: number | null
          sku?: string | null
          stock?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_variants_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      products: {
        Row: {
          ai_content_status: string | null
          ai_original_photo_paths: string[]
          approval_status: string
          breadth_cm: number | null
          category_id: string | null
          cod_available: boolean
          compare_at_price: number | null
          compare_at_value: number | null
          country_of_origin: string
          created_at: string
          custom_size_price: number | null
          customisable: boolean
          customisation_days: number | null
          customisation_options: Json
          customisation_pct: number | null
          description: string | null
          height_cm: number | null
          id: string
          images: string[] | null
          is_active: boolean
          is_returnable: boolean
          length_cm: number | null
          low_stock_threshold: number
          made_to_order: boolean
          name: string
          net_quantity: string
          prep_days: number | null
          price: number
          product_value: number | null
          rejection_reason: string | null
          related_product_ids: string[] | null
          sku: string | null
          sold_out_action: string | null
          sold_out_extra_amount: number | null
          sold_out_extra_days: number | null
          sold_out_extra_pct: number | null
          specifications: Json
          stock_quantity: number
          tags: string[] | null
          updated_at: string
          vendor_id: string | null
          video_is_primary: boolean
          video_position: number | null
          video_status: string | null
          video_url: string | null
          weight_grams: number | null
        }
        Insert: {
          ai_content_status?: string | null
          ai_original_photo_paths?: string[]
          approval_status?: string
          breadth_cm?: number | null
          category_id?: string | null
          cod_available?: boolean
          compare_at_price?: number | null
          compare_at_value?: number | null
          country_of_origin?: string
          created_at?: string
          custom_size_price?: number | null
          customisable?: boolean
          customisation_days?: number | null
          customisation_options?: Json
          customisation_pct?: number | null
          description?: string | null
          height_cm?: number | null
          id?: string
          images?: string[] | null
          is_active?: boolean
          is_returnable?: boolean
          length_cm?: number | null
          low_stock_threshold?: number
          made_to_order?: boolean
          name: string
          net_quantity?: string
          prep_days?: number | null
          price?: number
          product_value?: number | null
          rejection_reason?: string | null
          related_product_ids?: string[] | null
          sku?: string | null
          sold_out_action?: string | null
          sold_out_extra_amount?: number | null
          sold_out_extra_days?: number | null
          sold_out_extra_pct?: number | null
          specifications?: Json
          stock_quantity?: number
          tags?: string[] | null
          updated_at?: string
          vendor_id?: string | null
          video_is_primary?: boolean
          video_position?: number | null
          video_status?: string | null
          video_url?: string | null
          weight_grams?: number | null
        }
        Update: {
          ai_content_status?: string | null
          ai_original_photo_paths?: string[]
          approval_status?: string
          breadth_cm?: number | null
          category_id?: string | null
          cod_available?: boolean
          compare_at_price?: number | null
          compare_at_value?: number | null
          country_of_origin?: string
          created_at?: string
          custom_size_price?: number | null
          customisable?: boolean
          customisation_days?: number | null
          customisation_options?: Json
          customisation_pct?: number | null
          description?: string | null
          height_cm?: number | null
          id?: string
          images?: string[] | null
          is_active?: boolean
          is_returnable?: boolean
          length_cm?: number | null
          low_stock_threshold?: number
          made_to_order?: boolean
          name?: string
          net_quantity?: string
          prep_days?: number | null
          price?: number
          product_value?: number | null
          rejection_reason?: string | null
          related_product_ids?: string[] | null
          sku?: string | null
          sold_out_action?: string | null
          sold_out_extra_amount?: number | null
          sold_out_extra_days?: number | null
          sold_out_extra_pct?: number | null
          specifications?: Json
          stock_quantity?: number
          tags?: string[] | null
          updated_at?: string
          vendor_id?: string | null
          video_is_primary?: boolean
          video_position?: number | null
          video_status?: string | null
          video_url?: string | null
          weight_grams?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "products_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "products_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          avatar_url: string | null
          created_at: string
          full_name: string | null
          id: string
          marketing_consent_at: string | null
          marketing_emails_opt_in: boolean
          phone: string | null
          seller_terms_accepted_at: string | null
          seller_terms_version: string | null
          terms_accepted_at: string | null
          terms_version: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          avatar_url?: string | null
          created_at?: string
          full_name?: string | null
          id?: string
          marketing_consent_at?: string | null
          marketing_emails_opt_in?: boolean
          phone?: string | null
          seller_terms_accepted_at?: string | null
          seller_terms_version?: string | null
          terms_accepted_at?: string | null
          terms_version?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          avatar_url?: string | null
          created_at?: string
          full_name?: string | null
          id?: string
          marketing_consent_at?: string | null
          marketing_emails_opt_in?: boolean
          phone?: string | null
          seller_terms_accepted_at?: string | null
          seller_terms_version?: string | null
          terms_accepted_at?: string | null
          terms_version?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      recently_viewed: {
        Row: {
          id: string
          product_id: string
          user_id: string
          viewed_at: string
        }
        Insert: {
          id?: string
          product_id: string
          user_id: string
          viewed_at?: string
        }
        Update: {
          id?: string
          product_id?: string
          user_id?: string
          viewed_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "recently_viewed_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      referrals: {
        Row: {
          completed_at: string | null
          created_at: string
          id: string
          referral_code: string
          referred_email: string | null
          referred_reward_points: number
          referred_user_id: string | null
          referrer_reward_points: number
          referrer_user_id: string
          status: string
        }
        Insert: {
          completed_at?: string | null
          created_at?: string
          id?: string
          referral_code: string
          referred_email?: string | null
          referred_reward_points?: number
          referred_user_id?: string | null
          referrer_reward_points?: number
          referrer_user_id: string
          status?: string
        }
        Update: {
          completed_at?: string | null
          created_at?: string
          id?: string
          referral_code?: string
          referred_email?: string | null
          referred_reward_points?: number
          referred_user_id?: string | null
          referrer_reward_points?: number
          referrer_user_id?: string
          status?: string
        }
        Relationships: []
      }
      refunds: {
        Row: {
          amount: number
          created_at: string
          failure_reason: string | null
          gateway_processed_at: string | null
          id: string
          initiated_at: string
          initiated_by: string | null
          order_id: string
          payment_id: string
          razorpay_payment_id: string
          razorpay_refund_id: string | null
          reason: string | null
          return_request_id: string | null
          speed: string
          status: string
          updated_at: string
        }
        Insert: {
          amount: number
          created_at?: string
          failure_reason?: string | null
          gateway_processed_at?: string | null
          id?: string
          initiated_at?: string
          initiated_by?: string | null
          order_id: string
          payment_id: string
          razorpay_payment_id: string
          razorpay_refund_id?: string | null
          reason?: string | null
          return_request_id?: string | null
          speed?: string
          status?: string
          updated_at?: string
        }
        Update: {
          amount?: number
          created_at?: string
          failure_reason?: string | null
          gateway_processed_at?: string | null
          id?: string
          initiated_at?: string
          initiated_by?: string | null
          order_id?: string
          payment_id?: string
          razorpay_payment_id?: string
          razorpay_refund_id?: string | null
          reason?: string | null
          return_request_id?: string | null
          speed?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "refunds_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "refunds_payment_id_fkey"
            columns: ["payment_id"]
            isOneToOne: false
            referencedRelation: "payments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "refunds_return_request_id_fkey"
            columns: ["return_request_id"]
            isOneToOne: false
            referencedRelation: "return_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      return_requests: {
        Row: {
          additional_notes: string | null
          admin_notes: string | null
          created_at: string
          escalated_at: string | null
          evidence_video_url: string | null
          exchange_details: Json | null
          handled_by: string
          id: string
          items: Json
          order_id: string
          reason: string
          received_at_warehouse_at: string | null
          received_by: string | null
          refund_amount: number | null
          refund_fee: number
          refund_fee_gst: number
          refund_method: string | null
          replacement_qc_notes: string | null
          replacement_qc_status: string | null
          replacement_received_at: string | null
          request_type: string
          return_destination: string | null
          status: string
          updated_at: string
          user_id: string
          vendor_decision_at: string | null
          vendor_notes: string | null
          warehouse_qc_at: string | null
          warehouse_qc_by: string | null
          warehouse_qc_notes: string | null
          warehouse_qc_status: string | null
          warehouse_shelf: string | null
        }
        Insert: {
          additional_notes?: string | null
          admin_notes?: string | null
          created_at?: string
          escalated_at?: string | null
          evidence_video_url?: string | null
          exchange_details?: Json | null
          handled_by?: string
          id?: string
          items?: Json
          order_id: string
          reason: string
          received_at_warehouse_at?: string | null
          received_by?: string | null
          refund_amount?: number | null
          refund_fee?: number
          refund_fee_gst?: number
          refund_method?: string | null
          replacement_qc_notes?: string | null
          replacement_qc_status?: string | null
          replacement_received_at?: string | null
          request_type?: string
          return_destination?: string | null
          status?: string
          updated_at?: string
          user_id: string
          vendor_decision_at?: string | null
          vendor_notes?: string | null
          warehouse_qc_at?: string | null
          warehouse_qc_by?: string | null
          warehouse_qc_notes?: string | null
          warehouse_qc_status?: string | null
          warehouse_shelf?: string | null
        }
        Update: {
          additional_notes?: string | null
          admin_notes?: string | null
          created_at?: string
          escalated_at?: string | null
          evidence_video_url?: string | null
          exchange_details?: Json | null
          handled_by?: string
          id?: string
          items?: Json
          order_id?: string
          reason?: string
          received_at_warehouse_at?: string | null
          received_by?: string | null
          refund_amount?: number | null
          refund_fee?: number
          refund_fee_gst?: number
          refund_method?: string | null
          replacement_qc_notes?: string | null
          replacement_qc_status?: string | null
          replacement_received_at?: string | null
          request_type?: string
          return_destination?: string | null
          status?: string
          updated_at?: string
          user_id?: string
          vendor_decision_at?: string | null
          vendor_notes?: string | null
          warehouse_qc_at?: string | null
          warehouse_qc_by?: string | null
          warehouse_qc_notes?: string | null
          warehouse_qc_status?: string | null
          warehouse_shelf?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "return_requests_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      review_images: {
        Row: {
          created_at: string
          id: string
          review_id: string
          status: string
          url: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          review_id: string
          status?: string
          url: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          review_id?: string
          status?: string
          url?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "review_images_review_id_fkey"
            columns: ["review_id"]
            isOneToOne: false
            referencedRelation: "product_reviews"
            referencedColumns: ["id"]
          },
        ]
      }
      saved_addresses: {
        Row: {
          address_line_1: string
          address_line_2: string | null
          city: string
          created_at: string
          full_name: string
          id: string
          is_default: boolean
          label: string
          phone: string
          pincode: string
          state: string
          user_id: string
        }
        Insert: {
          address_line_1: string
          address_line_2?: string | null
          city: string
          created_at?: string
          full_name: string
          id?: string
          is_default?: boolean
          label?: string
          phone: string
          pincode: string
          state: string
          user_id: string
        }
        Update: {
          address_line_1?: string
          address_line_2?: string | null
          city?: string
          created_at?: string
          full_name?: string
          id?: string
          is_default?: boolean
          label?: string
          phone?: string
          pincode?: string
          state?: string
          user_id?: string
        }
        Relationships: []
      }
      settlements: {
        Row: {
          amount: number
          created_at: string
          fees: number | null
          id: string
          razorpay_settlement_id: string
          settled_at: string
          tax: number | null
          updated_at: string
          utr: string | null
        }
        Insert: {
          amount: number
          created_at?: string
          fees?: number | null
          id?: string
          razorpay_settlement_id: string
          settled_at: string
          tax?: number | null
          updated_at?: string
          utr?: string | null
        }
        Update: {
          amount?: number
          created_at?: string
          fees?: number | null
          id?: string
          razorpay_settlement_id?: string
          settled_at?: string
          tax?: number | null
          updated_at?: string
          utr?: string | null
        }
        Relationships: []
      }
      shipment_events: {
        Row: {
          activity: string | null
          awb_code: string
          event_status: string | null
          event_status_id: number | null
          event_timestamp: string | null
          id: string
          location: string | null
          raw_payload: Json
          received_at: string
          shipment_id: string | null
        }
        Insert: {
          activity?: string | null
          awb_code: string
          event_status?: string | null
          event_status_id?: number | null
          event_timestamp?: string | null
          id?: string
          location?: string | null
          raw_payload: Json
          received_at?: string
          shipment_id?: string | null
        }
        Update: {
          activity?: string | null
          awb_code?: string
          event_status?: string | null
          event_status_id?: number | null
          event_timestamp?: string | null
          id?: string
          location?: string | null
          raw_payload?: Json
          received_at?: string
          shipment_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "shipment_events_shipment_id_fkey"
            columns: ["shipment_id"]
            isOneToOne: false
            referencedRelation: "shipments"
            referencedColumns: ["id"]
          },
        ]
      }
      shipments: {
        Row: {
          awb_code: string | null
          cod_amount: number | null
          cod_charge: number | null
          cod_remittance_status: string | null
          cod_remittance_utr: string | null
          cod_remitted_on: string | null
          cod_synced_at: string | null
          cost_borne_by: string
          courier_cost: number | null
          courier_id: number | null
          courier_name: string | null
          created_at: string
          delivered_at: string | null
          dispatch_id: string | null
          estimated_delivery_date: string | null
          id: string
          invoice_url: string | null
          label_url: string | null
          manifest_url: string | null
          order_id: string | null
          picked_up_at: string | null
          pickup_scheduled_at: string | null
          return_request_id: string | null
          rto_initiated_at: string | null
          send_back_id: string | null
          shipment_type: string
          shiprocket_channel_order_id: string | null
          shiprocket_order_id: number | null
          shiprocket_shipment_id: number | null
          status: string
          status_raw: string | null
          updated_at: string
          vendor_order_id: string | null
          warehouse_id: string | null
        }
        Insert: {
          awb_code?: string | null
          cod_amount?: number | null
          cod_charge?: number | null
          cod_remittance_status?: string | null
          cod_remittance_utr?: string | null
          cod_remitted_on?: string | null
          cod_synced_at?: string | null
          cost_borne_by?: string
          courier_cost?: number | null
          courier_id?: number | null
          courier_name?: string | null
          created_at?: string
          delivered_at?: string | null
          dispatch_id?: string | null
          estimated_delivery_date?: string | null
          id?: string
          invoice_url?: string | null
          label_url?: string | null
          manifest_url?: string | null
          order_id?: string | null
          picked_up_at?: string | null
          pickup_scheduled_at?: string | null
          return_request_id?: string | null
          rto_initiated_at?: string | null
          send_back_id?: string | null
          shipment_type?: string
          shiprocket_channel_order_id?: string | null
          shiprocket_order_id?: number | null
          shiprocket_shipment_id?: number | null
          status?: string
          status_raw?: string | null
          updated_at?: string
          vendor_order_id?: string | null
          warehouse_id?: string | null
        }
        Update: {
          awb_code?: string | null
          cod_amount?: number | null
          cod_charge?: number | null
          cod_remittance_status?: string | null
          cod_remittance_utr?: string | null
          cod_remitted_on?: string | null
          cod_synced_at?: string | null
          cost_borne_by?: string
          courier_cost?: number | null
          courier_id?: number | null
          courier_name?: string | null
          created_at?: string
          delivered_at?: string | null
          dispatch_id?: string | null
          estimated_delivery_date?: string | null
          id?: string
          invoice_url?: string | null
          label_url?: string | null
          manifest_url?: string | null
          order_id?: string | null
          picked_up_at?: string | null
          pickup_scheduled_at?: string | null
          return_request_id?: string | null
          rto_initiated_at?: string | null
          send_back_id?: string | null
          shipment_type?: string
          shiprocket_channel_order_id?: string | null
          shiprocket_order_id?: number | null
          shiprocket_shipment_id?: number | null
          status?: string
          status_raw?: string | null
          updated_at?: string
          vendor_order_id?: string | null
          warehouse_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "shipments_dispatch_id_fkey"
            columns: ["dispatch_id"]
            isOneToOne: false
            referencedRelation: "warehouse_dispatches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shipments_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shipments_return_request_id_fkey"
            columns: ["return_request_id"]
            isOneToOne: false
            referencedRelation: "return_requests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shipments_send_back_id_fkey"
            columns: ["send_back_id"]
            isOneToOne: false
            referencedRelation: "boutique_send_backs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shipments_vendor_order_id_fkey"
            columns: ["vendor_order_id"]
            isOneToOne: false
            referencedRelation: "vendor_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shipments_warehouse_id_fkey"
            columns: ["warehouse_id"]
            isOneToOne: false
            referencedRelation: "warehouses"
            referencedColumns: ["id"]
          },
        ]
      }
      shiprocket_tokens: {
        Row: {
          expires_at: string
          id: number
          token: string
          updated_at: string
        }
        Insert: {
          expires_at: string
          id?: number
          token: string
          updated_at?: string
        }
        Update: {
          expires_at?: string
          id?: number
          token?: string
          updated_at?: string
        }
        Relationships: []
      }
      size_guides: {
        Row: {
          category_id: string | null
          created_at: string
          id: string
          measurements: Json
          name: string
          sizes: Json
          unit: string
          updated_at: string
        }
        Insert: {
          category_id?: string | null
          created_at?: string
          id?: string
          measurements?: Json
          name: string
          sizes?: Json
          unit?: string
          updated_at?: string
        }
        Update: {
          category_id?: string | null
          created_at?: string
          id?: string
          measurements?: Json
          name?: string
          sizes?: Json
          unit?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "size_guides_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id"]
          },
        ]
      }
      stock_movements: {
        Row: {
          change_quantity: number
          changed_by: string | null
          created_at: string
          id: string
          movement_type: string
          product_id: string | null
          reason: string | null
          reference_order_id: string | null
          resulting_quantity: number
          updated_at: string
          variant_id: string | null
          vendor_id: string | null
        }
        Insert: {
          change_quantity: number
          changed_by?: string | null
          created_at?: string
          id?: string
          movement_type: string
          product_id?: string | null
          reason?: string | null
          reference_order_id?: string | null
          resulting_quantity: number
          updated_at?: string
          variant_id?: string | null
          vendor_id?: string | null
        }
        Update: {
          change_quantity?: number
          changed_by?: string | null
          created_at?: string
          id?: string
          movement_type?: string
          product_id?: string | null
          reason?: string | null
          reference_order_id?: string | null
          resulting_quantity?: number
          updated_at?: string
          variant_id?: string | null
          vendor_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "stock_movements_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_movements_reference_order_id_fkey"
            columns: ["reference_order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_movements_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "product_variants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_movements_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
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
      vendor_documents: {
        Row: {
          created_at: string
          doc_type: string
          file_name: string
          file_path: string
          file_size: number | null
          id: string
          uploaded_by: string | null
          vendor_id: string
        }
        Insert: {
          created_at?: string
          doc_type: string
          file_name: string
          file_path: string
          file_size?: number | null
          id?: string
          uploaded_by?: string | null
          vendor_id: string
        }
        Update: {
          created_at?: string
          doc_type?: string
          file_name?: string
          file_path?: string
          file_size?: number | null
          id?: string
          uploaded_by?: string | null
          vendor_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "vendor_documents_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      vendor_eway_bill_setup: {
        Row: {
          admin_notes: string | null
          mode: string
          submitted_at: string | null
          subuser_username: string | null
          updated_at: string
          vendor_id: string
          verified_at: string | null
          verified_by: string | null
        }
        Insert: {
          admin_notes?: string | null
          mode?: string
          submitted_at?: string | null
          subuser_username?: string | null
          updated_at?: string
          vendor_id: string
          verified_at?: string | null
          verified_by?: string | null
        }
        Update: {
          admin_notes?: string | null
          mode?: string
          submitted_at?: string | null
          subuser_username?: string | null
          updated_at?: string
          vendor_id?: string
          verified_at?: string | null
          verified_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "vendor_eway_bill_setup_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: true
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      vendor_kyc: {
        Row: {
          alternate_mobile: string
          authorized_designation: string
          authorized_email: string
          authorized_mobile: string
          authorized_name: string
          bank_proof_type: string
          brand_legal_declared_at: string | null
          brand_same_as_legal: boolean
          business_constitution: string
          business_email: string
          contact_designation: string | null
          contact_email: string | null
          contact_mobile: string | null
          contact_name: string | null
          contact_same_as_authorized: boolean
          gstin: string | null
          instagram_url: string | null
          legal_business_name: string
          marketing_consent_at: string | null
          marketing_emails_opt_in: boolean
          pan: string
          primary_mobile: string
          submitted_at: string
          terms_accepted_at: string | null
          terms_version: string | null
          updated_at: string
          vendor_id: string
          website_url: string | null
        }
        Insert: {
          alternate_mobile: string
          authorized_designation: string
          authorized_email: string
          authorized_mobile: string
          authorized_name: string
          bank_proof_type: string
          brand_legal_declared_at?: string | null
          brand_same_as_legal?: boolean
          business_constitution: string
          business_email: string
          contact_designation?: string | null
          contact_email?: string | null
          contact_mobile?: string | null
          contact_name?: string | null
          contact_same_as_authorized?: boolean
          gstin?: string | null
          instagram_url?: string | null
          legal_business_name: string
          marketing_consent_at?: string | null
          marketing_emails_opt_in?: boolean
          pan: string
          primary_mobile: string
          submitted_at?: string
          terms_accepted_at?: string | null
          terms_version?: string | null
          updated_at?: string
          vendor_id: string
          website_url?: string | null
        }
        Update: {
          alternate_mobile?: string
          authorized_designation?: string
          authorized_email?: string
          authorized_mobile?: string
          authorized_name?: string
          bank_proof_type?: string
          brand_legal_declared_at?: string | null
          brand_same_as_legal?: boolean
          business_constitution?: string
          business_email?: string
          contact_designation?: string | null
          contact_email?: string | null
          contact_mobile?: string | null
          contact_name?: string | null
          contact_same_as_authorized?: boolean
          gstin?: string | null
          instagram_url?: string | null
          legal_business_name?: string
          marketing_consent_at?: string | null
          marketing_emails_opt_in?: boolean
          pan?: string
          primary_mobile?: string
          submitted_at?: string
          terms_accepted_at?: string | null
          terms_version?: string | null
          updated_at?: string
          vendor_id?: string
          website_url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "vendor_kyc_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: true
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      vendor_members: {
        Row: {
          created_at: string
          id: string
          role: string
          user_id: string
          vendor_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          role?: string
          user_id: string
          vendor_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: string
          user_id?: string
          vendor_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "vendor_members_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      vendor_orders: {
        Row: {
          arrived_at_warehouse_at: string | null
          carrier: string | null
          cod_handling_charge: number
          cod_fee_amount: number
          cod_fee_gst_amount: number
          cod_received_at: string | null
          cod_received_source: string | null
          cod_received_utr: string | null
          commission_amount: number
          commission_rate: number
          courier_charge: number
          created_at: string
          delivered_at: string | null
          dispatch_id: string | null
          due_notified_at: string | null
          expected_at_warehouse_on: string | null
          fee_gst_amount: number
          fee_gst_rate: number
          fee_invoice_id: string | null
          fees_computed_at: string | null
          gateway_fee_amount: number
          gateway_fee_gst_amount: number | null
          gateway_fee_rate: number
          goods_gst: number
          goods_value: number
          hsn_missing: boolean
          id: string
          logistics_fee_amount: number
          logistics_fee_rate: number
          logistics_kept: boolean
          late_reminder_sent_at: string | null
          net_payable: number
          order_id: string
          overdue_alerted_at: string | null
          payout_eligible_on: string | null
          payout_id: string | null
          payout_notified_at: string | null
          product_value: number
          qc_at: string | null
          qc_by: string | null
          qc_notes: string | null
          qc_status: string | null
          rates_effective_from: string | null
          ready_by: string | null
          received_at_warehouse_at: string | null
          received_by: string | null
          reminder_sent_at: string | null
          return_window_ends_on: string | null
          return_window_ends_at: string | null
          rzp_released_at: string | null
          rzp_reversed_amount: number
          rzp_settled_at: string | null
          rzp_settlement_id: string | null
          rzp_settlement_utr: string | null
          rzp_transfer_amount: number | null
          rzp_transfer_error: string | null
          rzp_transfer_id: string | null
          rzp_transfer_kind: string | null
          rzp_transfer_status: string | null
          shipping_cost: number
          shipping_to_boutique: boolean
          status: string
          subtotal: number
          supply_type: string | null
          tcs_amount: number
          tcs_rate: number
          tds_amount: number
          tds_rate: number
          tech_fee_amount: number
          tech_fee_rate: number
          tracking_number: string | null
          updated_at: string
          vendor_id: string
          warehouse_shelf: string | null
        }
        Insert: {
          arrived_at_warehouse_at?: string | null
          carrier?: string | null
          cod_handling_charge?: number
          cod_fee_amount?: number
          cod_fee_gst_amount?: number
          cod_received_at?: string | null
          cod_received_source?: string | null
          cod_received_utr?: string | null
          commission_amount?: number
          commission_rate?: number
          courier_charge?: number
          created_at?: string
          delivered_at?: string | null
          dispatch_id?: string | null
          due_notified_at?: string | null
          expected_at_warehouse_on?: string | null
          fee_gst_amount?: number
          fee_gst_rate?: number
          fee_invoice_id?: string | null
          fees_computed_at?: string | null
          gateway_fee_amount?: number
          gateway_fee_gst_amount?: number | null
          gateway_fee_rate?: number
          goods_gst?: number
          goods_value?: number
          hsn_missing?: boolean
          id?: string
          logistics_fee_amount?: number
          logistics_fee_rate?: number
          logistics_kept?: boolean
          late_reminder_sent_at?: string | null
          net_payable?: number
          order_id: string
          overdue_alerted_at?: string | null
          payout_eligible_on?: string | null
          payout_id?: string | null
          payout_notified_at?: string | null
          product_value?: number
          qc_at?: string | null
          qc_by?: string | null
          qc_notes?: string | null
          qc_status?: string | null
          rates_effective_from?: string | null
          ready_by?: string | null
          received_at_warehouse_at?: string | null
          received_by?: string | null
          reminder_sent_at?: string | null
          return_window_ends_on?: string | null
          return_window_ends_at?: string | null
          rzp_released_at?: string | null
          rzp_reversed_amount?: number
          rzp_settled_at?: string | null
          rzp_settlement_id?: string | null
          rzp_settlement_utr?: string | null
          rzp_transfer_amount?: number | null
          rzp_transfer_error?: string | null
          rzp_transfer_id?: string | null
          rzp_transfer_kind?: string | null
          rzp_transfer_status?: string | null
          shipping_cost?: number
          shipping_to_boutique?: boolean
          status?: string
          subtotal?: number
          supply_type?: string | null
          tcs_amount?: number
          tcs_rate?: number
          tds_amount?: number
          tds_rate?: number
          tech_fee_amount?: number
          tech_fee_rate?: number
          tracking_number?: string | null
          updated_at?: string
          vendor_id: string
          warehouse_shelf?: string | null
        }
        Update: {
          arrived_at_warehouse_at?: string | null
          carrier?: string | null
          cod_handling_charge?: number
          cod_fee_amount?: number
          cod_fee_gst_amount?: number
          cod_received_at?: string | null
          cod_received_source?: string | null
          cod_received_utr?: string | null
          commission_amount?: number
          commission_rate?: number
          courier_charge?: number
          created_at?: string
          delivered_at?: string | null
          dispatch_id?: string | null
          due_notified_at?: string | null
          expected_at_warehouse_on?: string | null
          fee_gst_amount?: number
          fee_gst_rate?: number
          fee_invoice_id?: string | null
          fees_computed_at?: string | null
          gateway_fee_amount?: number
          gateway_fee_gst_amount?: number | null
          gateway_fee_rate?: number
          goods_gst?: number
          goods_value?: number
          hsn_missing?: boolean
          id?: string
          logistics_fee_amount?: number
          logistics_fee_rate?: number
          logistics_kept?: boolean
          late_reminder_sent_at?: string | null
          net_payable?: number
          order_id?: string
          overdue_alerted_at?: string | null
          payout_eligible_on?: string | null
          payout_id?: string | null
          payout_notified_at?: string | null
          product_value?: number
          qc_at?: string | null
          qc_by?: string | null
          qc_notes?: string | null
          qc_status?: string | null
          rates_effective_from?: string | null
          ready_by?: string | null
          received_at_warehouse_at?: string | null
          received_by?: string | null
          reminder_sent_at?: string | null
          return_window_ends_on?: string | null
          return_window_ends_at?: string | null
          rzp_released_at?: string | null
          rzp_reversed_amount?: number
          rzp_settled_at?: string | null
          rzp_settlement_id?: string | null
          rzp_settlement_utr?: string | null
          rzp_transfer_amount?: number | null
          rzp_transfer_error?: string | null
          rzp_transfer_id?: string | null
          rzp_transfer_kind?: string | null
          rzp_transfer_status?: string | null
          shipping_cost?: number
          shipping_to_boutique?: boolean
          status?: string
          subtotal?: number
          supply_type?: string | null
          tcs_amount?: number
          tcs_rate?: number
          tds_amount?: number
          tds_rate?: number
          tech_fee_amount?: number
          tech_fee_rate?: number
          tracking_number?: string | null
          updated_at?: string
          vendor_id?: string
          warehouse_shelf?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "vendor_orders_dispatch_id_fkey"
            columns: ["dispatch_id"]
            isOneToOne: false
            referencedRelation: "warehouse_dispatches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendor_orders_fee_invoice_id_fkey"
            columns: ["fee_invoice_id"]
            isOneToOne: false
            referencedRelation: "fee_invoices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendor_orders_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendor_orders_payout_id_fkey"
            columns: ["payout_id"]
            isOneToOne: false
            referencedRelation: "vendor_payouts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendor_orders_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      vendor_payout_accounts: {
        Row: {
          account_holder_name: string
          bank_account_number: string
          bank_ifsc: string
          bank_name: string | null
          business_type: string
          created_at: string
          id: string
          legal_business_name: string | null
          pan: string | null
          razorpay_account_id: string | null
          razorpay_error: string | null
          razorpay_product_id: string | null
          razorpay_requirements: Json | null
          razorpay_status: string
          razorpay_synced_at: string | null
          rzpx_contact_id: string | null
          rzpx_error: string | null
          rzpx_fund_account_id: string | null
          rzpx_name_approved_by: string | null
          rzpx_registered_name: string | null
          rzpx_status: string
          rzpx_validation_id: string | null
          rzpx_verified_at: string | null
          updated_at: string
          vendor_id: string
        }
        Insert: {
          account_holder_name: string
          bank_account_number: string
          bank_ifsc: string
          bank_name?: string | null
          business_type?: string
          created_at?: string
          id?: string
          legal_business_name?: string | null
          pan?: string | null
          razorpay_account_id?: string | null
          razorpay_error?: string | null
          razorpay_product_id?: string | null
          razorpay_requirements?: Json | null
          razorpay_status?: string
          razorpay_synced_at?: string | null
          rzpx_contact_id?: string | null
          rzpx_error?: string | null
          rzpx_fund_account_id?: string | null
          rzpx_name_approved_by?: string | null
          rzpx_registered_name?: string | null
          rzpx_status?: string
          rzpx_validation_id?: string | null
          rzpx_verified_at?: string | null
          updated_at?: string
          vendor_id: string
        }
        Update: {
          account_holder_name?: string
          bank_account_number?: string
          bank_ifsc?: string
          bank_name?: string | null
          business_type?: string
          created_at?: string
          id?: string
          legal_business_name?: string | null
          pan?: string | null
          razorpay_account_id?: string | null
          razorpay_error?: string | null
          razorpay_product_id?: string | null
          razorpay_requirements?: Json | null
          razorpay_status?: string
          razorpay_synced_at?: string | null
          rzpx_contact_id?: string | null
          rzpx_error?: string | null
          rzpx_fund_account_id?: string | null
          rzpx_name_approved_by?: string | null
          rzpx_registered_name?: string | null
          rzpx_status?: string
          rzpx_validation_id?: string | null
          rzpx_verified_at?: string | null
          updated_at?: string
          vendor_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "vendor_payout_accounts_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: true
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      vendor_payouts: {
        Row: {
          bank_account_last4: string | null
          commission_amount: number
          created_at: string
          failed_at: string | null
          failure_reason: string | null
          gross_sales: number
          id: string
          method: string
          net_payable: number
          order_count: number
          paid_at: string | null
          payment_reference: string | null
          payment_proof_path: string | null
          payout_date: string | null
          period_end: string
          period_start: string
          rzpx_error: string | null
          rzpx_fees: number | null
          rzpx_mode: string | null
          rzpx_payout_id: string | null
          rzpx_status: string | null
          rzpx_tax: number | null
          sent_at: string | null
          sent_by: string | null
          status: string
          updated_at: string
          vendor_id: string
          vendor_order_ids: string[]
        }
        Insert: {
          bank_account_last4?: string | null
          commission_amount?: number
          created_at?: string
          failed_at?: string | null
          failure_reason?: string | null
          gross_sales?: number
          id?: string
          method?: string
          net_payable?: number
          order_count?: number
          paid_at?: string | null
          payment_reference?: string | null
          payment_proof_path?: string | null
          payout_date?: string | null
          period_end: string
          period_start: string
          rzpx_error?: string | null
          rzpx_fees?: number | null
          rzpx_mode?: string | null
          rzpx_payout_id?: string | null
          rzpx_status?: string | null
          rzpx_tax?: number | null
          sent_at?: string | null
          sent_by?: string | null
          status?: string
          updated_at?: string
          vendor_id: string
          vendor_order_ids?: string[]
        }
        Update: {
          bank_account_last4?: string | null
          commission_amount?: number
          created_at?: string
          failed_at?: string | null
          failure_reason?: string | null
          gross_sales?: number
          id?: string
          method?: string
          net_payable?: number
          order_count?: number
          paid_at?: string | null
          payment_reference?: string | null
          payment_proof_path?: string | null
          payout_date?: string | null
          period_end?: string
          period_start?: string
          rzpx_error?: string | null
          rzpx_fees?: number | null
          rzpx_mode?: string | null
          rzpx_payout_id?: string | null
          rzpx_status?: string | null
          rzpx_tax?: number | null
          sent_at?: string | null
          sent_by?: string | null
          status?: string
          updated_at?: string
          vendor_id?: string
          vendor_order_ids?: string[]
        }
        Relationships: [
          {
            foreignKeyName: "vendor_payouts_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      vendor_quality_tags: {
        Row: {
          note: string | null
          tag: string
          updated_at: string
          updated_by: string | null
          vendor_id: string
        }
        Insert: {
          note?: string | null
          tag: string
          updated_at?: string
          updated_by?: string | null
          vendor_id: string
        }
        Update: {
          note?: string | null
          tag?: string
          updated_at?: string
          updated_by?: string | null
          vendor_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "vendor_quality_tags_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: true
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      vendor_size_charts: {
        Row: {
          category_id: string
          created_at: string
          id: string
          updated_at: string
          values: Json
          vendor_id: string
        }
        Insert: {
          category_id: string
          created_at?: string
          id?: string
          updated_at?: string
          values?: Json
          vendor_id: string
        }
        Update: {
          category_id?: string
          created_at?: string
          id?: string
          updated_at?: string
          values?: Json
          vendor_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "vendor_size_charts_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendor_size_charts_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      vendors: {
        Row: {
          address: Json | null
          approved_at: string | null
          approved_by: string | null
          banner_url: string | null
          boutique_code: string
          cod_enabled: boolean
          commission_rate: number | null
          contact_email: string | null
          contact_phone: string | null
          created_at: string
          default_prep_days: number | null
          description: string | null
          founding_from: string | null
          founding_until: string | null
          free_shipping_threshold: number | null
          gst_number: string | null
          id: string
          is_founding: boolean
          is_trusted: boolean
          is_verified: boolean
          logo_url: string | null
          mobile_banner_url: string | null
          name: string
          owner_user_id: string | null
          pan_number: string | null
          payout_account_status: string
          payout_reminder_sent_at: string | null
          rating: number | null
          return_policy: string | null
          return_window_days: number
          returns_enabled: boolean
          shipping_flat_rate: number
          shiprocket_pickup_id: number | null
          shiprocket_pickup_location: string | null
          shiprocket_pickup_registered_at: string | null
          slug: string
          status: string
          updated_at: string
        }
        Insert: {
          address?: Json | null
          approved_at?: string | null
          approved_by?: string | null
          banner_url?: string | null
          boutique_code?: string
          cod_enabled?: boolean
          commission_rate?: number | null
          contact_email?: string | null
          contact_phone?: string | null
          created_at?: string
          default_prep_days?: number | null
          description?: string | null
          founding_from?: string | null
          founding_until?: string | null
          free_shipping_threshold?: number | null
          gst_number?: string | null
          id?: string
          is_founding?: boolean
          is_trusted?: boolean
          is_verified?: boolean
          logo_url?: string | null
          mobile_banner_url?: string | null
          name: string
          owner_user_id?: string | null
          pan_number?: string | null
          payout_account_status?: string
          payout_reminder_sent_at?: string | null
          rating?: number | null
          return_policy?: string | null
          return_window_days?: number
          returns_enabled?: boolean
          shipping_flat_rate?: number
          shiprocket_pickup_id?: number | null
          shiprocket_pickup_location?: string | null
          shiprocket_pickup_registered_at?: string | null
          slug: string
          status?: string
          updated_at?: string
        }
        Update: {
          address?: Json | null
          approved_at?: string | null
          approved_by?: string | null
          banner_url?: string | null
          boutique_code?: string
          cod_enabled?: boolean
          commission_rate?: number | null
          contact_email?: string | null
          contact_phone?: string | null
          created_at?: string
          default_prep_days?: number | null
          description?: string | null
          founding_from?: string | null
          founding_until?: string | null
          free_shipping_threshold?: number | null
          gst_number?: string | null
          id?: string
          is_founding?: boolean
          is_trusted?: boolean
          is_verified?: boolean
          logo_url?: string | null
          mobile_banner_url?: string | null
          name?: string
          owner_user_id?: string | null
          pan_number?: string | null
          payout_account_status?: string
          payout_reminder_sent_at?: string | null
          rating?: number | null
          return_policy?: string | null
          return_window_days?: number
          returns_enabled?: boolean
          shipping_flat_rate?: number
          shiprocket_pickup_id?: number | null
          shiprocket_pickup_location?: string | null
          shiprocket_pickup_registered_at?: string | null
          slug?: string
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      wallet_transactions: {
        Row: {
          amount: number
          created_at: string
          created_by: string | null
          id: string
          kind: string
          note: string | null
          order_id: string | null
          return_request_id: string | null
          source_key: string
          user_id: string | null
          vendor_order_id: string | null
        }
        Insert: {
          amount: number
          created_at?: string
          created_by?: string | null
          id?: string
          kind: string
          note?: string | null
          order_id?: string | null
          return_request_id?: string | null
          source_key: string
          user_id?: string | null
          vendor_order_id?: string | null
        }
        Update: {
          amount?: number
          created_at?: string
          created_by?: string | null
          id?: string
          kind?: string
          note?: string | null
          order_id?: string | null
          return_request_id?: string | null
          source_key?: string
          user_id?: string | null
          vendor_order_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "wallet_transactions_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wallet_transactions_return_request_id_fkey"
            columns: ["return_request_id"]
            isOneToOne: false
            referencedRelation: "return_requests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wallet_transactions_vendor_order_id_fkey"
            columns: ["vendor_order_id"]
            isOneToOne: false
            referencedRelation: "vendor_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      warehouse_dispatches: {
        Row: {
          breadth_cm: number
          created_at: string
          height_cm: number
          id: string
          length_cm: number
          order_id: string
          packed_at: string
          packed_by: string | null
          purpose: string
          return_request_id: string | null
          rto_received_at: string | null
          status: string
          updated_at: string
          warehouse_id: string
          weight_kg: number
        }
        Insert: {
          breadth_cm: number
          created_at?: string
          height_cm: number
          id?: string
          length_cm: number
          order_id: string
          packed_at?: string
          packed_by?: string | null
          purpose?: string
          return_request_id?: string | null
          rto_received_at?: string | null
          status?: string
          updated_at?: string
          warehouse_id: string
          weight_kg: number
        }
        Update: {
          breadth_cm?: number
          created_at?: string
          height_cm?: number
          id?: string
          length_cm?: number
          order_id?: string
          packed_at?: string
          packed_by?: string | null
          purpose?: string
          return_request_id?: string | null
          rto_received_at?: string | null
          status?: string
          updated_at?: string
          warehouse_id?: string
          weight_kg?: number
        }
        Relationships: [
          {
            foreignKeyName: "warehouse_dispatches_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "warehouse_dispatches_return_request_id_fkey"
            columns: ["return_request_id"]
            isOneToOne: false
            referencedRelation: "return_requests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "warehouse_dispatches_warehouse_id_fkey"
            columns: ["warehouse_id"]
            isOneToOne: false
            referencedRelation: "warehouses"
            referencedColumns: ["id"]
          },
        ]
      }
      warehouse_holidays: {
        Row: {
          created_at: string
          holiday_date: string
          name: string
        }
        Insert: {
          created_at?: string
          holiday_date: string
          name: string
        }
        Update: {
          created_at?: string
          holiday_date?: string
          name?: string
        }
        Relationships: []
      }
      warehouses: {
        Row: {
          address: Json
          code: string
          contact_email: string
          contact_name: string
          contact_phone: string
          created_at: string
          id: string
          is_active: boolean
          is_default: boolean
          name: string
          shiprocket_pickup_id: number | null
          shiprocket_pickup_location: string | null
          shiprocket_pickup_registered_at: string | null
          updated_at: string
        }
        Insert: {
          address: Json
          code: string
          contact_email: string
          contact_name: string
          contact_phone: string
          created_at?: string
          id?: string
          is_active?: boolean
          is_default?: boolean
          name: string
          shiprocket_pickup_id?: number | null
          shiprocket_pickup_location?: string | null
          shiprocket_pickup_registered_at?: string | null
          updated_at?: string
        }
        Update: {
          address?: Json
          code?: string
          contact_email?: string
          contact_name?: string
          contact_phone?: string
          created_at?: string
          id?: string
          is_active?: boolean
          is_default?: boolean
          name?: string
          shiprocket_pickup_id?: number | null
          shiprocket_pickup_location?: string | null
          shiprocket_pickup_registered_at?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      wishlists: {
        Row: {
          created_at: string
          id: string
          product_id: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          product_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          product_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "wishlists_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      abandon_checkout: { Args: { _order_id: string }; Returns: boolean }
      accept_terms: {
        Args: { _kind: string; _marketing?: boolean; _version: string }
        Returns: undefined
      }
      add_business_days: { Args: { _d: string; _n: number }; Returns: string }
      add_warehouse_working_days: {
        Args: { _d: string; _n: number }
        Returns: string
      }
      adjust_stock: {
        Args: {
          _delta: number
          _movement_type: string
          _product_id: string
          _reason: string
          _reference_order_id: string
          _variant_id: string
        }
        Returns: Json
      }
      admin_adjust_wallet: {
        Args: { _amount: number; _note: string; _user_id: string }
        Returns: string
      }
      admin_list_warehouse_staff: {
        Args: never
        Returns: {
          added_at: string
          email: string
          user_id: string
        }[]
      }
      admin_redispatch_after_rto: {
        Args: { _dispatch_id: string }
        Returns: undefined
      }
      admin_set_vendor_gstin: {
        Args: { _gstin: string; _vendor_id: string }
        Returns: undefined
      }
      admin_set_warehouse_staff: {
        Args: { _email: string; _enabled: boolean }
        Returns: string
      }
      admin_money_summary: { Args: never; Returns: Json }
      admin_user_ids: { Args: never; Returns: string[] }
      admin_user_ids_and_warehouse: { Args: never; Returns: string[] }
      announce_vendor_order: {
        Args: { _vendor_order_id: string }
        Returns: undefined
      }
      apply_shipment_cod: { Args: { _shipment_id: string }; Returns: undefined }
      apply_wallet_to_order: {
        Args: { _amount: number; _order_id: string }
        Returns: number
      }
      assert_warehouse_operator: { Args: never; Returns: undefined }
      auth_account_exists: {
        Args: { _email?: string; _phone?: string }
        Returns: boolean
      }
      auth_user_id_by_email: { Args: { _email: string }; Returns: string }
      can_access_product_original: {
        Args: { _object_name: string; _user_id: string }
        Returns: boolean
      }
      contact_taken: {
        Args: { _email?: string; _phone?: string }
        Returns: boolean
      }
      can_operate_warehouse: { Args: { _user_id: string }; Returns: boolean }
      can_view_customisation_photo: {
        Args: { _path: string }
        Returns: boolean
      }
      cancel_pending_order: { Args: { _order_id: string }; Returns: undefined }
      claim_email_otp_attempt: {
        Args: { _id: string; _max_attempts: number }
        Returns: number
      }
      cod_tracking: {
        Args: { _vendor_id: string }
        Returns: {
          awb_code: string
          boutique_code: string
          boutique_name: string
          cod_amount: number
          cod_charge: number
          cod_received_at: string
          cod_received_source: string
          cod_received_utr: string
          courier_name: string
          delivered_at: string
          net_payable: number
          order_date: string
          order_number: string
          paid_at: string
          payout_on: string
          payout_utr: string
          shiprocket_status: string
          stage: string
          status: string
          vendor_id: string
          vendor_order_id: string
        }[]
      }
      compute_vendor_order_fees: {
        Args: { _vendor_order_id: string }
        Returns: undefined
      }
      create_boutique_send_back: {
        Args: { _notes?: string; _reason: string; _vendor_order_id: string }
        Returns: string
      }
      derive_order_status: { Args: { _order_id: string }; Returns: string }
      dispatch_lead_vendor_order: {
        Args: { _dispatch_id: string }
        Returns: string
      }
      effective_commission_pct: {
        Args: { _at: string; _vendor_id: string }
        Returns: number
      }
      escalate_overdue_return_requests: { Args: never; Returns: undefined }
      eway_bill_requirements: {
        Args: { _vendor_order_ids: string[] }
        Returns: {
          invoice_value: number
          required: boolean
          vendor_order_id: string
        }[]
      }
      fiscal_year_code: { Args: { _at: string }; Returns: string }
      generate_fee_invoices: { Args: { _upto?: string }; Returns: number }
      get_user_vendor_id: { Args: { _user_id: string }; Returns: string }
      gst_rate_for: {
        Args: { _hsn_code_id: string; _unit_price: number }
        Returns: number
      }
      gst_rate_for_value: {
        Args: { _category_id: string; _value: number }
        Returns: number
      }
      gst_state_code: { Args: { _state: string }; Returns: string }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      increment_discount_usage: {
        Args: { _discount_id: string }
        Returns: undefined
      }
      inr: { Args: { _amount: number }; Returns: string }
      invoke_edge_function: {
        Args: { _body: Json; _name: string }
        Returns: undefined
      }
      is_privileged_writer: { Args: never; Returns: boolean }
      is_server_or_warehouse: { Args: never; Returns: boolean }
      is_vendor_member: {
        Args: { _user_id: string; _vendor_id: string }
        Returns: boolean
      }
      is_warehouse_working_day: { Args: { _d: string }; Returns: boolean }
      mark_cod_received: {
        Args: {
          _received_on: string
          _utr: string
          _vendor_order_ids: string[]
        }
        Returns: number
      }
      my_wallet_balance: { Args: never; Returns: number }
      next_boutique_challan_number: {
        Args: { _at: string; _vendor_id: string }
        Returns: string
      }
      next_boutique_invoice_number: {
        Args: { _at: string; _vendor_id: string }
        Returns: string
      }
      next_fee_invoice_number: { Args: { _at: string }; Returns: string }
      next_invoice_seq: { Args: never; Returns: number }
      next_payout_date: { Args: { _ready_at: string }; Returns: string }
      nlink: {
        Args: { _focus?: string; _path: string; _tab: string }
        Returns: string
      }
      normalize_indian_mobile: { Args: { _raw: string }; Returns: string }
      normalize_instagram_profile: { Args: { _raw: string }; Returns: string }
      normalize_website_url: { Args: { _raw: string }; Returns: string }
      notify_admins: {
        Args: {
          _body: string
          _category: string
          _link: string
          _title: string
          _type: string
        }
        Returns: undefined
      }
      notify_customer: {
        Args: {
          _body: string
          _order_id: string
          _title: string
          _type: string
        }
        Returns: undefined
      }
      notify_vendor_members:
        | {
            Args: {
              _body: string
              _title: string
              _type: string
              _vendor_id: string
            }
            Returns: undefined
          }
        | {
            Args: {
              _body: string
              _link: string
              _title: string
              _type: string
              _vendor_id: string
            }
            Returns: undefined
          }
      notify_warehouse: {
        Args: { _body: string; _link: string; _title: string; _type: string }
        Returns: undefined
      }
      order_contains_vendor_sale: {
        Args: { _order_id: string; _user_id: string }
        Returns: boolean
      }
      order_id_is_placed: { Args: { _order_id: string }; Returns: boolean }
      order_is_placed: {
        Args: { _payment_method: string; _payment_status: string }
        Returns: boolean
      }
      order_ref: { Args: { _order_id: string }; Returns: string }
      order_refundable_amount: { Args: { _order_id: string }; Returns: number }
      pickup_address_problem: { Args: { _addr: Json }; Returns: string }
      prepare_vendor_payouts: {
        Args: { _payout_date?: string }
        Returns: {
          net_payable: number
          order_count: number
          payout_id: string
          skipped_reason: string
          vendor_id: string
          vendor_name: string
        }[]
      }
      issue_missing_credit_notes: { Args: never; Returns: number }
      issue_missing_platform_invoices: { Args: never; Returns: number }
      money_checks: {
        Args: { _from: string; _payout_day?: string; _to: string; _vendor_id: string }
        Returns: {
          actual: number
          boutique_name: string
          check_name: string
          difference: number
          expected: number
          reference: string
        }[]
      }
      price_with_gst: {
        Args: { _category_id: string; _value: number }
        Returns: number
      }
      process_vendor_payout_queue: { Args: never; Returns: undefined }
      rates_on: {
        Args: { _at: string }
        Returns: {
          charge_courier_to_boutique: boolean
          created_at: string
          created_by: string | null
          effective_from: string
          fee_gst_pct: number
          fee_sac_code: string
          gst_tcs_pct: number
          id: string
          marketplace_commission_pct: number
          note: string | null
          payment_gateway_fee_pct: number
          processing_fee_pct: number
          emi_processing_fee_pct: number
          payout_cutoff_time: string
          payout_cutoff_weekday: number
          payout_hold_hours: number
          payout_weekday: number
          tds_individual_exempt_upto: number
          tds_no_pan_pct: number
          tds_pct: number
          technology_fee_pct: number
        }
        SetofOptions: {
          from: "*"
          to: "platform_rates"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      recheck_vendor_payout: { Args: { _payout_id: string }; Returns: number }
      record_cod_received: {
        Args: {
          _received_at: string
          _source: string
          _utr: string
          _vendor_order_ids: string[]
        }
        Returns: number
      }
      remind_unconfirmed_orders: { Args: never; Returns: undefined }
      return_request_contains_vendor_item: {
        Args: { _return_request_id: string; _user_id: string }
        Returns: boolean
      }
      return_request_items_sole_vendor: {
        Args: { _items: Json }
        Returns: string
      }
      return_request_sole_vendor: {
        Args: { _request_id: string }
        Returns: string
      }
      save_eway_bill_subuser: {
        Args: { _username: string; _vendor_id: string }
        Returns: {
          admin_notes: string | null
          mode: string
          submitted_at: string | null
          subuser_username: string | null
          updated_at: string
          vendor_id: string
          verified_at: string | null
          verified_by: string | null
        }
      }
      tcs_document_lines: {
        Args: { _from: string; _to: string; _vendor_id: string }
        Returns: {
          boutique_code: string
          boutique_name: string
          doc_date: string
          doc_number: string
          doc_type: string
          gstin: string
          supply_type: string
          taxable: number
          tcs_cgst: number
          tcs_igst: number
          tcs_rate: number
          tcs_sgst: number
          vendor_id: string
          vendor_order_id: string
        }[]
      }
      statement_lines: {
        Args: { _from: string; _payout_day?: string; _to: string; _vendor_id: string }
        Returns: {
          boutique_code: string
          boutique_name: string
          cod_charge: number
          commission: number
          courier: number
          delivered_on: string
          discount: number
          fee_gst: number
          fee_invoice_number: string
          gateway_fee: number
          goods_value: number
          gst: number
          net_payout: number
          net_taxable: number
          order_date: string
          order_number: string
          payment_date: string
          payment_method: string
          payout_status: string
          product_value: number
          refunded: number
          returned_value: number
          processing_fee_gst: number
          processing_fee_rate: number
          paid_via: string
          refund_fee: number | null
          refunded_to_customer: number | null
          shipping_credit: number
          status: string
          supply_type: string
          tcs_cgst: number
          tcs_igst: number
          tcs_rate: number
          tcs_sgst: number
          tds: number
          tds_rate: number
          tech_fee: number
          utr: string
          vendor_id: string
          vendor_order_id: string
        }[]
      }
      storefront_cards: { Args: { p_ids: string[] }; Returns: Json }
      storefront_home: { Args: never; Returns: Json }
      storefront_listing: {
        Args: {
          p_availability?: string
          p_boutiques?: string[]
          p_categories?: string[]
          p_colors?: string[]
          p_in_stock?: boolean
          p_limit?: number
          p_max?: number
          p_min?: number
          p_offset?: number
          p_sale?: boolean
          p_scope_category?: string
          p_scope_vendor?: string
          p_search?: string
          p_seed?: string
          p_sizes?: string[]
          p_sort?: string
          p_with_facets?: boolean
        }
        Returns: Json
      }
      storefront_related: { Args: { p_product: string }; Returns: Json }
      storefront_summary: { Args: never; Returns: Json }
      submit_vendor_application: { Args: { _app: Json }; Returns: string }
      value_from_price: {
        Args: { _category_id: string; _price: number }
        Returns: number
      }
      vendor_bank_last4: { Args: { _vendor_id: string }; Returns: string }
      vendor_document_label: { Args: { _doc_type: string }; Returns: string }
      vendor_identity_taken: {
        Args: { _values: Json; _vendor_id?: string | null }
        Returns: string[]
      }
      vendor_optional_documents: {
        Args: { _constitution: string }
        Returns: string[]
      }
      vendor_order_invoice_value: {
        Args: { _vendor_order_id: string }
        Returns: number
      }
      vendor_order_items_snapshot: {
        Args: { _vendor_order_id: string }
        Returns: Json
      }
      vendor_order_payout_blocker: {
        Args: { _vendor_order_id: string }
        Returns: string
      }
      vendor_order_payout_blockers: {
        Args: { _vendor_order_ids: string[] }
        Returns: {
          blocker: string
          vendor_order_id: string
        }[]
      }
      vendor_order_payout_date: {
        Args: { _delivered_at: string; _vendor_order_id: string }
        Returns: string
      }
      vendor_order_payout_date_for: {
        Args: {
          _delivered_at: string
          _vendor_order_id: string
          _window_end: string
        }
        Returns: string
      }
      vendor_order_payout_hold_days: {
        Args: { _vendor_order_id: string }
        Returns: number
      }
      vendor_order_window_end: {
        Args: {
          _delivered_at: string
          _vendor_order_id: string
          _window_end: string
        }
        Returns: string
      }
      vendor_payout_account_link: { Args: never; Returns: string }
      vendor_required_documents: {
        Args: { _constitution: string }
        Returns: string[]
      }
      vendor_respond_to_return: {
        Args: { _decision: string; _note?: string; _request_id: string }
        Returns: {
          additional_notes: string | null
          admin_notes: string | null
          created_at: string
          escalated_at: string | null
          evidence_video_url: string | null
          exchange_details: Json | null
          handled_by: string
          id: string
          items: Json
          order_id: string
          reason: string
          received_at_warehouse_at: string | null
          received_by: string | null
          refund_amount: number | null
          replacement_qc_notes: string | null
          replacement_qc_status: string | null
          replacement_received_at: string | null
          request_type: string
          return_destination: string | null
          status: string
          updated_at: string
          user_id: string
          vendor_decision_at: string | null
          vendor_notes: string | null
          warehouse_qc_at: string | null
          warehouse_qc_by: string | null
          warehouse_qc_notes: string | null
          warehouse_qc_status: string | null
          warehouse_shelf: string | null
        }
        SetofOptions: {
          from: "*"
          to: "return_requests"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      wallet_balance: { Args: { _user_id: string }; Returns: number }
      wallet_refund: {
        Args: {
          _amount: number
          _created_by?: string
          _kind: string
          _note?: string
          _order_id: string
          _return_request_id?: string
          _source_key: string
          _vendor_order_id?: string
        }
        Returns: string
      }
      warehouse_cancel_dispatch: {
        Args: { _dispatch_id: string }
        Returns: undefined
      }
      warehouse_create_dispatch: {
        Args: {
          _allow_partial?: boolean
          _breadth_cm: number
          _height_cm: number
          _length_cm: number
          _order_id: string
          _vendor_order_ids: string[]
          _weight_kg: number
        }
        Returns: {
          breadth_cm: number
          created_at: string
          height_cm: number
          id: string
          length_cm: number
          order_id: string
          packed_at: string
          packed_by: string | null
          purpose: string
          return_request_id: string | null
          rto_received_at: string | null
          status: string
          updated_at: string
          warehouse_id: string
          weight_kg: number
        }
        SetofOptions: {
          from: "*"
          to: "warehouse_dispatches"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      warehouse_dispatch_by: { Args: { _received_at: string }; Returns: string }
      warehouse_receive_parcel: {
        Args: { _shelf?: string; _vendor_order_id: string }
        Returns: {
          arrived_at_warehouse_at: string | null
          carrier: string | null
          cod_handling_charge: number
          cod_received_at: string | null
          cod_received_source: string | null
          cod_received_utr: string | null
          commission_amount: number
          commission_rate: number
          courier_charge: number
          created_at: string
          delivered_at: string | null
          dispatch_id: string | null
          due_notified_at: string | null
          expected_at_warehouse_on: string | null
          fee_gst_amount: number
          fee_gst_rate: number
          fee_invoice_id: string | null
          fees_computed_at: string | null
          gateway_fee_amount: number
          gateway_fee_gst_amount: number | null
          gateway_fee_rate: number
          goods_gst: number
          goods_value: number
          hsn_missing: boolean
          id: string
          late_reminder_sent_at: string | null
          net_payable: number
          order_id: string
          overdue_alerted_at: string | null
          payout_eligible_on: string | null
          payout_id: string | null
          payout_notified_at: string | null
          product_value: number
          qc_at: string | null
          qc_by: string | null
          qc_notes: string | null
          qc_status: string | null
          rates_effective_from: string | null
          ready_by: string | null
          received_at_warehouse_at: string | null
          received_by: string | null
          reminder_sent_at: string | null
          return_window_ends_on: string | null
          rzp_released_at: string | null
          rzp_reversed_amount: number
          rzp_settled_at: string | null
          rzp_settlement_id: string | null
          rzp_settlement_utr: string | null
          rzp_transfer_amount: number | null
          rzp_transfer_error: string | null
          rzp_transfer_id: string | null
          rzp_transfer_kind: string | null
          rzp_transfer_status: string | null
          shipping_cost: number
          shipping_to_boutique: boolean
          status: string
          subtotal: number
          supply_type: string | null
          tcs_amount: number
          tcs_rate: number
          tds_amount: number
          tds_rate: number
          tech_fee_amount: number
          tech_fee_rate: number
          tracking_number: string | null
          updated_at: string
          vendor_id: string
          warehouse_shelf: string | null
        }
        SetofOptions: {
          from: "*"
          to: "vendor_orders"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      warehouse_receive_replacement: {
        Args: { _return_request_id: string }
        Returns: {
          additional_notes: string | null
          admin_notes: string | null
          created_at: string
          escalated_at: string | null
          evidence_video_url: string | null
          exchange_details: Json | null
          handled_by: string
          id: string
          items: Json
          order_id: string
          reason: string
          received_at_warehouse_at: string | null
          received_by: string | null
          refund_amount: number | null
          replacement_qc_notes: string | null
          replacement_qc_status: string | null
          replacement_received_at: string | null
          request_type: string
          return_destination: string | null
          status: string
          updated_at: string
          user_id: string
          vendor_decision_at: string | null
          vendor_notes: string | null
          warehouse_qc_at: string | null
          warehouse_qc_by: string | null
          warehouse_qc_notes: string | null
          warehouse_qc_status: string | null
          warehouse_shelf: string | null
        }
        SetofOptions: {
          from: "*"
          to: "return_requests"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      warehouse_receive_return: {
        Args: { _return_request_id: string; _shelf?: string }
        Returns: {
          additional_notes: string | null
          admin_notes: string | null
          created_at: string
          escalated_at: string | null
          evidence_video_url: string | null
          exchange_details: Json | null
          handled_by: string
          id: string
          items: Json
          order_id: string
          reason: string
          received_at_warehouse_at: string | null
          received_by: string | null
          refund_amount: number | null
          replacement_qc_notes: string | null
          replacement_qc_status: string | null
          replacement_received_at: string | null
          request_type: string
          return_destination: string | null
          status: string
          updated_at: string
          user_id: string
          vendor_decision_at: string | null
          vendor_notes: string | null
          warehouse_qc_at: string | null
          warehouse_qc_by: string | null
          warehouse_qc_notes: string | null
          warehouse_qc_status: string | null
          warehouse_shelf: string | null
        }
        SetofOptions: {
          from: "*"
          to: "return_requests"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      warehouse_receive_rto: {
        Args: { _dispatch_id: string }
        Returns: {
          breadth_cm: number
          created_at: string
          height_cm: number
          id: string
          length_cm: number
          order_id: string
          packed_at: string
          packed_by: string | null
          purpose: string
          return_request_id: string | null
          rto_received_at: string | null
          status: string
          updated_at: string
          warehouse_id: string
          weight_kg: number
        }
        SetofOptions: {
          from: "*"
          to: "warehouse_dispatches"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      warehouse_record_qc: {
        Args: { _notes?: string; _passed: boolean; _vendor_order_id: string }
        Returns: {
          arrived_at_warehouse_at: string | null
          carrier: string | null
          cod_handling_charge: number
          cod_received_at: string | null
          cod_received_source: string | null
          cod_received_utr: string | null
          commission_amount: number
          commission_rate: number
          courier_charge: number
          created_at: string
          delivered_at: string | null
          dispatch_id: string | null
          due_notified_at: string | null
          expected_at_warehouse_on: string | null
          fee_gst_amount: number
          fee_gst_rate: number
          fee_invoice_id: string | null
          fees_computed_at: string | null
          gateway_fee_amount: number
          gateway_fee_gst_amount: number | null
          gateway_fee_rate: number
          goods_gst: number
          goods_value: number
          hsn_missing: boolean
          id: string
          late_reminder_sent_at: string | null
          net_payable: number
          order_id: string
          overdue_alerted_at: string | null
          payout_eligible_on: string | null
          payout_id: string | null
          payout_notified_at: string | null
          product_value: number
          qc_at: string | null
          qc_by: string | null
          qc_notes: string | null
          qc_status: string | null
          rates_effective_from: string | null
          ready_by: string | null
          received_at_warehouse_at: string | null
          received_by: string | null
          reminder_sent_at: string | null
          return_window_ends_on: string | null
          rzp_released_at: string | null
          rzp_reversed_amount: number
          rzp_settled_at: string | null
          rzp_settlement_id: string | null
          rzp_settlement_utr: string | null
          rzp_transfer_amount: number | null
          rzp_transfer_error: string | null
          rzp_transfer_id: string | null
          rzp_transfer_kind: string | null
          rzp_transfer_status: string | null
          shipping_cost: number
          shipping_to_boutique: boolean
          status: string
          subtotal: number
          supply_type: string | null
          tcs_amount: number
          tcs_rate: number
          tds_amount: number
          tds_rate: number
          tech_fee_amount: number
          tech_fee_rate: number
          tracking_number: string | null
          updated_at: string
          vendor_id: string
          warehouse_shelf: string | null
        }
        SetofOptions: {
          from: "*"
          to: "vendor_orders"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      warehouse_update_dispatch_parcel: {
        Args: {
          _breadth_cm: number
          _dispatch_id: string
          _height_cm: number
          _length_cm: number
          _weight_kg: number
        }
        Returns: {
          breadth_cm: number
          created_at: string
          height_cm: number
          id: string
          length_cm: number
          order_id: string
          packed_at: string
          packed_by: string | null
          purpose: string
          return_request_id: string | null
          rto_received_at: string | null
          status: string
          updated_at: string
          warehouse_id: string
          weight_kg: number
        }
        SetofOptions: {
          from: "*"
          to: "warehouse_dispatches"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      warehouse_watch: { Args: never; Returns: undefined }
    }
    Enums: {
      app_role:
        | "admin"
        | "user"
        | "vendor_admin"
        | "vendor_staff"
        | "warehouse_staff"
        | "super_admin"
      membership_plan: "monthly" | "annual"
      membership_status: "active" | "cancelled" | "expired"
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
      app_role: [
        "admin",
        "user",
        "vendor_admin",
        "vendor_staff",
        "warehouse_staff",
        "super_admin",
      ],
      membership_plan: ["monthly", "annual"],
      membership_status: ["active", "cancelled", "expired"],
    },
  },
} as const
