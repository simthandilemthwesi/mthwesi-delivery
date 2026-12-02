output "firebase_hosting_url" {
  description = "Firebase Hosting URL for the frontend"
  value       = "https://${google_firebase_hosting_site.default.site_id}.web.app"
}

output "firebase_project_id" {
  description = "Firebase / GCP project ID"
  value       = var.project_id
}

output "cloudflare_worker_url" {
  description = "Cloudflare Worker base URL"
  value       = "https://${var.cloudflare_domain}"
}

output "cloudflare_coupon_worker_url" {
  description = "Cloudflare Coupon Worker URL"
  value       = "https://coupon.${var.cloudflare_domain}"
}

output "cloudflare_voucher_worker_url" {
  description = "Cloudflare Voucher Worker URL"
  value       = "https://voucher.${var.cloudflare_domain}"
}

output "cloudflare_kv_coupons_namespace_id" {
  description = "Cloudflare KV namespace ID for coupons"
  value       = cloudflare_workers_kv_namespace.coupons.id
}

output "cloudflare_kv_vouchers_namespace_id" {
  description = "Cloudflare KV namespace ID for vouchers"
  value       = cloudflare_workers_kv_namespace.vouchers.id
}

output "n8n_encryption_key" {
  description = "n8n encryption key (sensitive)"
  value       = random_password.n8n_encryption_key.result
  sensitive   = true
}

output "n8n_basic_auth_password" {
  description = "n8n basic auth password (sensitive)"
  value       = random_password.n8n_basic_auth_password.result
  sensitive   = true
}

output "firestore_database_name" {
  description = "Firestore database name"
  value       = google_firestore_database.default.name
}

output "firebase_web_app_id" {
  description = "Firebase Web App ID"
  value       = google_firebase_web_app.mthwesi.app_id
}
