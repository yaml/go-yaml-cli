//go:build js && wasm

// Copyright 2026 The go-yaml Project Contributors
// SPDX-License-Identifier: Apache-2.0

package main

import (
	"bytes"
	"strings"

	"github.com/climit-cc/climit"
	"github.com/climit-cc/climit/browser"
	"go.yaml.in/yaml/v4/cmd/go-yaml/internal/processor"
	"go.yaml.in/yaml/v4/cmd/go-yaml/internal/tui"
	"go.yaml.in/yaml/v4/plugin/tabindent"
)

func main() {
	if err := tabindent.Register(); err != nil {
		panic(err)
	}
	browser.PaneWorker(tui.App.Site.Environment, func(pane climit.PaneRequest) (string, error) {
		request, err := processor.BrowserRequest(pane)
		var out bytes.Buffer
		if err == nil {
			err = processor.Process(strings.NewReader(pane.Input), &out, request)
		}
		return out.String(), err
	})
}
