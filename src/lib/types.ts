export type Shop = {
  id: string;
  owner_name: string;
  business_name: string;
  tin: string | null;
  vat_rate: number;
  /** The shop's sales machine (10 characters), for the TASS sales file. */
  mrc_number: string | null;
  /** TASS commodity type, e.g. 98 = Construction Materials. */
  commodity_code: number | null;
};

export type Purchase = {
  id: string;
  seller_tin: string;
  seller_name: string | null;
  receipt_number: string;
  receipt_date: string; // ISO Gregorian date
  mrc_number: string | null;
  amount_before_vat: number;
  vat: number;
};

export type Profile = {
  id: string;
  shop_id: string;
  full_name: string;
  role: "admin" | "seller";
};

export type Unit = {
  id: string;
  shop_id: string | null;
  label: string;
  short_code: string;
  export_code: number;
  is_active: boolean;
};

export type Product = {
  id: string;
  shop_id: string;
  name: string;
  unit_price_before_vat: number;
  unit_of_measure: string;
  is_active: boolean;
  machine_code: number | null;
};

export type Sale = {
  id: string;
  shop_id: string;
  seller_id: string;
  vat_category: "G" | "S";
  type_of_sale: 1 | 2 | 3;
  buyer_tin: string | null;
  buyer_name: string | null;
  sale_date: string; // ISO Gregorian date
  mrc_number: string | null;
  vat_receipt_number: string;
  voided_at: string | null;
  voided_reason: string | null;
  voided_by: string | null;
};

export type SaleItem = {
  id: string;
  sale_id: string;
  product_id: string | null;
  description: string;
  unit_of_measure: string;
  quantity: number;
  unit_price: number;
  total_value: number;
  vat: number;
  value_after_vat: number;
};

export type NewSaleItemInput = {
  product_id: string | null;
  description: string;
  unit_of_measure: string;
  quantity: number;
  unit_price: number;
};

export type NewSaleInput = {
  vat_category: "G" | "S";
  type_of_sale: 1 | 2 | 3;
  buyer_tin: string | null;
  buyer_name: string | null;
  sale_date: string;
  mrc_number: string | null;
  vat_receipt_number: string;
  items: NewSaleItemInput[];
};
