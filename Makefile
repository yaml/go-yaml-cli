# Copyright 2026 The go-yaml Project Contributors
# SPDX-License-Identifier: Apache-2.0

.DEFAULT_GOAL := cli
MAKES := .cache/makes
MAKES-LOCAL := .cache/local
MAKES-COMMIT := c9def152d852b73854f98c58829061167e3f9d1b
$(shell [ -d $(MAKES) ] || (git clone -q https://github.com/makeplus/makes $(MAKES) && git -C $(MAKES) checkout -q --detach $(MAKES-COMMIT)))
ifneq ($(shell git -C $(MAKES) rev-parse HEAD),$(MAKES-COMMIT))
$(error Makes must be at $(MAKES-COMMIT))
endif

include $(MAKES)/init.mk
ifdef GO_YAML_PATH
override export PATH := $(GO_YAML_PATH):$(PATH)
GO-NO-DEP-GO := true
else
GO-VERSION ?= 1.27.2
endif
include $(MAKES)/go.mk
include $(MAKES)/clean.mk

ifneq ($(filter web cli-serve test-web,$(MAKECMDGOALS)),)
include $(MAKES)/node.mk
endif
include $(MAKES)/shell.mk

go-yaml-dir ?= $(GO_YAML_LIBRARY_DIR)
export CLI_LIBRARY_DIR := $(go-yaml-dir)
WORK := $(CURDIR)/.cache/cli-work/go.work
WEB-CACHE := .cache/web
WEB-TUI = "$$(GOWORK="$(WORK)" go list -m -f '{{.Dir}}' github.com/climit-cc/climit)/web"
GOLANGCI-LINT-VERSION ?= v2.14.0
LINTER := $(LOCAL-BIN)/golangci-lint-$(GOLANGCI-LINT-VERSION)
MAKES-CLEAN := go-yaml .cache/cli-work .cache/web/site .cache/web/test-results

distclean::
	$(RM) .go-yaml.yaml

cli-workspace: $(GO)
	bash util/cli-workspace

cli: cli-workspace
	GOWORK="$(WORK)" go build -ldflags="$$(GOWORK="$(WORK)" bash util/cli-version)" -o go-yaml .

test: cli-workspace
	GOWORK="$(WORK)" go test -mod=readonly ./... $(opts)

tidy: cli-workspace
	GOWORK="$(WORK)" bash util/cli-tidy

$(LINTER):
	mkdir -p $(LOCAL-BIN)
	curl -fsSL https://raw.githubusercontent.com/golangci/golangci-lint/main/install.sh | sh -s -- -b "$(@D)" $(GOLANGCI-LINT-VERSION)
	mv "$(@D)/golangci-lint" "$@"

fmt: $(LINTER)
	$< fmt $$(git ls-files '*.go')

lint: $(LINTER) cli-workspace
	GOWORK="$(WORK)" $< run ./...

$(WEB-CACHE)/node_modules/.package-lock.json: go.mod go.sum | cli-workspace $(NODE)
	mkdir -p $(WEB-CACHE)
	cp $(WEB-TUI)/package*.json $(WEB-CACHE)/
	cd $(WEB-CACHE) && npm ci --ignore-scripts

web: cli-workspace $(WEB-CACHE)/node_modules/.package-lock.json
	GOWORK="$(WORK)" node web/build.mjs
	node web/stage-tui.mjs $(WEB-CACHE)/site

cli-serve: web
	node $(WEB-TUI)/serve.mjs

$(WEB-CACHE)/browsers/.installed: $(WEB-CACHE)/node_modules/.package-lock.json
	PLAYWRIGHT_BROWSERS_PATH="$(CURDIR)/$(WEB-CACHE)/browsers" \
	  $(WEB-CACHE)/node_modules/.bin/playwright install chromium
	touch $@

test-web: web $(WEB-CACHE)/browsers/.installed
	CLI_TUI_TESTS=web TEST_SUBPATH=/go-yaml \
	  PLAYWRIGHT_BROWSERS_PATH="$(CURDIR)/$(WEB-CACHE)/browsers" \
	  $(WEB-CACHE)/node_modules/.bin/playwright test \
	  --config=$(WEB-TUI)/playwright.config.mjs --project=chromium $(WEB_TEST_ARGS)

.PHONY: web
