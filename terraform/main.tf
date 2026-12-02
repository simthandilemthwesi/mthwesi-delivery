terraform {
  required_version = ">= 1.6.0"

  required_providers {
    google = {
      source  = "hashicorp/google"
      version = "~> 6.0"
    }
    cloudflare = {
      source  = "cloudflare/cloudflare"
      version = "~> 4.0"
    }
    github = {
      source  = "integrations/github"
      version = "~> 6.0"
    }
    random = {
      source  = "hashicorp/random"
      version = "~> 3.6"
    }
  }

  backend "gcs" {
    bucket = "mthwesidelivery-terraform-state"
    prefix = "terraform/state"
  }
}

provider "google" {
  project = var.project_id
  region  = var.region
}

provider "cloudflare" {
  api_token = var.cloudflare_api_token
}

provider "github" {
  token = var.github_token
  owner = var.github_owner
}

# ===== Firebase Project =====

resource "google_firebase_project" "default" {
  provider = google
  project  = var.project_id
}

resource "google_firebase_project_location" "default" {
  provider = google
  project  = var.project_id
  location_id = var.region
}

resource "google_firebase_web_app" "mthwesi" {
  provider     = google
  project      = var.project_id
  display_name = "MthwesiDelivery"
  deletion_policy = "DELETE"
}

resource "google_firebase_hosting_site" "default" {
  provider = google
  project  = var.project_id
  site_id  = var.project_id
  app_id   = google_firebase_web_app.mthwesi.app_id
}

# ===== Firestore =====

resource "google_firestore_database" "default" {
  provider = google
  project  = var.project_id
  name     = "(default)"
  location_id = var.region
  type     = "FIRESTORE_NATIVE"
  deletion_policy = "DELETE"
}

# ===== Cloudflare Workers =====

resource "cloudflare_workers_kv_namespace" "coupons" {
  account_id = var.cloudflare_account_id
  title      = "COUPONS_KV_${var.environment}"
}

resource "cloudflare_workers_kv_namespace" "vouchers" {
  account_id = var.cloudflare_account_id
  title      = "VOUCHERS_KV_${var.environment}"
}

resource "cloudflare_workers_script" "mthwesi_edge" {
  account_id = var.cloudflare_account_id
  name       = "mthwesi-edge-${var.environment}"
  content    = file("${path.module}/../cloudflare-workers/src/index.ts")

  plain_text_binding {
    name = "ENVIRONMENT"
    text = var.environment
  }

  kv_namespace_binding {
    name         = "COUPONS_KV"
    namespace_id = cloudflare_workers_kv_namespace.coupons.id
  }

  kv_namespace_binding {
    name         = "VOUCHERS_KV"
    namespace_id = cloudflare_workers_kv_namespace.vouchers.id
  }
}

resource "cloudflare_workers_route" "coupon_route" {
  zone_id     = var.cloudflare_zone_id
  pattern     = "coupon.${var.cloudflare_domain}/*"
  script_name = cloudflare_workers_script.mthwesi_edge.name
}

resource "cloudflare_workers_route" "voucher_route" {
  zone_id     = var.cloudflare_zone_id
  pattern     = "voucher.${var.cloudflare_domain}/*"
  script_name = cloudflare_workers_script.mthwesi_edge.name
}

# ===== GitHub Actions Secrets =====

resource "github_actions_secret" "firebase_token" {
  repository      = var.github_repository
  secret_name     = "FIREBASE_TOKEN"
  plaintext_value = var.firebase_token
}

resource "github_actions_secret" "cloudflare_api_token" {
  repository      = var.github_repository
  secret_name     = "CLOUDFLARE_API_TOKEN"
  plaintext_value = var.cloudflare_api_token
}

resource "github_actions_secret" "cloudflare_account_id" {
  repository      = var.github_repository
  secret_name     = "CLOUDFLARE_ACCOUNT_ID"
  plaintext_value = var.cloudflare_account_id
}

resource "github_actions_secret" "sentry_auth_token" {
  repository      = var.github_repository
  secret_name     = "SENTRY_AUTH_TOKEN"
  plaintext_value = var.sentry_auth_token
}

resource "github_actions_secret" "cloudflare_worker_url" {
  repository      = var.github_repository
  secret_name     = "CLOUDFLARE_COUPON_WORKER_URL"
  plaintext_value = "https://coupon.${var.cloudflare_domain}"
}

resource "github_actions_secret" "gcloud_project" {
  repository      = var.github_repository
  secret_name     = "GCLOUD_PROJECT"
  plaintext_value = var.project_id
}

# ===== n8n Deployment (Railway) =====

resource "random_password" "n8n_encryption_key" {
  length  = 32
  special = false
}

resource "random_password" "n8n_basic_auth_password" {
  length  = 24
  special = false
}
