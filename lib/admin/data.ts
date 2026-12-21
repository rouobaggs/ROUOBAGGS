import { promises as fs } from "node:fs";
import path from "node:path";
import { products as seedProducts, type Product } from "@/lib/catalog";
import { readJson, writeJson } from "@/lib/server-store";
import type { RefundRecord, ShipmentRecord } from "@/lib/admin/types";

// One place that reads and writes the catalogue and order files. Admin APIs,
// storefront APIs and server pages all use this, so "products" and "orders"
// cannot drift between modules.

export type OrderItem = {
  productId?: number;
  name: string;
  sku?: string;
  quantity: number;
  unitPrice?: number;
  colour?: string;
};

export type OrderRow = {
  orderNumber: string;
  gatewayOrderId?: string;
  gatewayPaymentId?: string;
  status: string;
  paymentStatus: string;
  createdAt?: string;
  paidAt?: string;
  total?: number;
  subtotal?: number;
  shipping?: number;
  discount?: number;
  coupon?: string;
  customer?: {
    name?: string;
    email?: string;
    phone?: string;
    address?: string;
    city?: string;
    state?: string;
    pin?: string;
  };
  items?: OrderItem[];
  tracking?: ShipmentRecord;
  refund?: RefundRecord;
  returnStatus?: "NONE" | "REQUESTED" | "APPROVED" | "REJECTED" | "RECEIVED" | "COMPLETED";
  notes?: string;
};

export type ContactMessage = {
  id: string;
  name: string;
  email: string;
  phone?: string;
  subject: string;
  message: string;
  status: "NEW" | "READ" | "CLOSED";
  createdAt: string;
  replies?: { at: string; by: string; body: string }[];
  repliedAt?: string;
};

const catalogFile = () => path.join(process.cwd(), "data", "catalog.json");

export async function readAllProducts(): Promise<Product[]> {
  try {
    const parsed = JSON.parse(await fs.readFile(catalogFile(), "utf8"));
    if (Array.isArray(parsed) && parsed.length) return parsed as Product[];
  } catch {}
  await fs.mkdir(path.dirname(catalogFile()), { recursive: true });
  await fs.writeFile(catalogFile(), JSON.stringify(seedProducts, null, 2), "utf8");
  return seedProducts;
}

export async function writeAllProducts(products: Product[]): Promise<void> {
  await fs.mkdir(path.dirname(catalogFile()), { recursive: true });
  await fs.writeFile(catalogFile(), JSON.stringify(products, null, 2), "utf8");
}

export const readOrders = () => readJson<OrderRow[]>("orders.json", []);
export const writeOrders = (orders: OrderRow[]) => writeJson("orders.json", orders);
export const readMessages = () => readJson<ContactMessage[]>("messages.json", []);
export const writeMessages = (messages: ContactMessage[]) => writeJson("messages.json", messages);

export const money = (value: number) => `₹${Math.round(value).toLocaleString("en-IN")}`;
