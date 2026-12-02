variable "project_id" {
  description = "Firebase / GCP project ID"
  type        = string
  default     = "mthwesidelivery"
}

variable "region" {
  description = "GCP region for Firebase resources"
  type        = string
  default     = "africa-south1"
}

variable "environment" {
  description = "Deployment environment (dev/staging/production)"
  type        = string
  default     = "production"
}

variable "cloudflare_account_id" {
  description = "Cloudflare account ID"
  type        = string
  sensitive   = true
}

variable "cloudflare_api_token" {
  description = "Cloudflare API token"
  type        = string
  sensitive   = true
}

variable "cloudflare_zone_id" {
  description = "Cloudflare zone ID for the domain"
  type        = string
  sensitive   = true
}

variable "cloudflare_domain" {
  description = "Cloudflare domain for worker routes"
  type        = string
  default     = "mthwesidelivery.workers.dev"
}

variable "github_token" {
  description = "GitHub personal access token"
  type        = string
  sensitive   = true
}

variable "github_owner" {
  description = "GitHub repository owner"
  type        = string
  default     = "MthwesiDelivery"
}

variable "github_repository" {
  description = "GitHub repository name"
  type        = string
  default     = "MthwesiDelivery"
}

variable "firebase_token" {
  description = "Firebase CI/CD token"
  type        = string
  sensitive   = true
}

variable "sentry_auth_token" {
  description = "Sentry authentication token for sourcemap uploads"
  type        = string
  sensitive   = true
  default     = ""
}

variable "n8n_host" {
  description = "n8n deployment host URL"
  type        = string
  default     = "localhost:5678"
}
