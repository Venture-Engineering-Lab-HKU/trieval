SHELL := /bin/sh
.DEFAULT_GOAL := help

PNPM ?= pnpm
DESKTOP_VERSION := $(shell node -p "require('./apps/desktop/package.json').version")
DESKTOP_TAG ?= desktop-v$(DESKTOP_VERSION)

.PHONY: help install dev-web check check-code check-research build build-web build-desktop \
	desktop-installer release-desktop vercel-link vercel-env deploy-web \
	cloudflare-login cloudflare-secrets deploy-cloudflare cloudflare-logs

help: ## List the repository automation commands.
	@awk 'BEGIN {FS = ":.*## "; printf "Trieval commands:\n\n"} /^[a-zA-Z0-9_-]+:.*## / {printf "  %-20s %s\n", $$1, $$2}' $(MAKEFILE_LIST)

install: ## Install all pnpm workspace dependencies.
	$(PNPM) install --frozen-lockfile

dev-web: ## Start the web development server (localhost:3000 by default).
	$(PNPM) --dir apps/web run dev

check: check-code check-research ## Run product, structure, and research checks.

check-code: ## Type-check apps, lint the web app, test Rust, and validate structure.
	$(PNPM) run check
	$(PNPM) run lint:web
	$(PNPM) run test:desktop:rust
	$(PNPM) run validate:structure

check-research: ## Validate the research catalog and checksummed inventory.
	$(PNPM) run research:validate-inventory
	$(PNPM) run research:validate

build: build-web build-desktop ## Build both product applications.

build-web: ## Create the production Next.js build.
	$(PNPM) run build:web

build-desktop: ## Build the desktop frontend without packaging it.
	$(PNPM) run build:desktop

desktop-installer: ## Build the public-safe macOS app and DMG locally.
	$(PNPM) --dir apps/desktop tauri build --bundles app,dmg

release-desktop: ## Tag and push the current desktop version; GitHub Actions publishes installers.
	node tooling/validate-desktop-release.mjs "$(DESKTOP_TAG)"
	git tag -a "$(DESKTOP_TAG)" -m "Trieval Desktop $(DESKTOP_VERSION)"
	git push origin "$(DESKTOP_TAG)"

vercel-link: ## Link apps/web to the existing Vercel project (one-time per machine).
	$(PNPM) exec vercel link --cwd apps/web

vercel-env: ## Pull Vercel development variables into the ignored local environment.
	$(PNPM) exec vercel env pull --cwd apps/web

deploy-web: ## Build and deploy apps/web to the Vercel production environment.
	$(PNPM) exec vercel deploy --prod --cwd apps/web

WRANGLER ?= npx --yes wrangler@4

cloudflare-login: ## Sign in to Cloudflare for the temporary web hosting (one-time per machine).
	cd infra/cloudflare && $(WRANGLER) login

cloudflare-secrets: ## Upload apps/web/.env.local as secrets of the Cloudflare deployment (light, no Docker).
	node infra/cloudflare/deploy.mjs --secrets-only

deploy-cloudflare: ## Build with local Docker and deploy to Cloudflare (only when not using Workers Builds; see infra/cloudflare).
	node infra/cloudflare/deploy.mjs

cloudflare-logs: ## Stream live logs from the Cloudflare deployment.
	cd infra/cloudflare && $(WRANGLER) tail
