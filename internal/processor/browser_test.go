// Copyright 2026 The go-yaml Project Contributors
// SPDX-License-Identifier: Apache-2.0

package processor

import (
	"bytes"
	"strings"
	"testing"

	"github.com/climit-cc/climit"
)

func TestBrowserRejectsHostDependencies(t *testing.T) {
	for _, pane := range []climit.PaneRequest{
		{Format: "yaml", Fields: climit.FieldValues{"config": "options.yaml"}},
		{Format: "yaml", Sections: map[string]map[string]any{"plugins": {"import": "plugins.yaml"}}},
		{Format: "yaml", Sections: map[string]map[string]any{"plugins": {"alias-data": map[string]any{"file": "data.yaml"}}}},
	} {
		if _, err := BrowserRequest(pane); err == nil {
			t.Fatal("accepted host dependency", pane)
		}
	}
	request, err := BrowserRequest(climit.PaneRequest{Format: "yaml", Sections: map[string]map[string]any{"plugins": {
		"alias-data": map[string]any{"env": false},
	}}})
	if err != nil {
		t.Fatal(err)
	}
	var out bytes.Buffer
	if err = Process(strings.NewReader("a: b\n"), &out, request); err != nil {
		t.Fatal(err)
	}
	if out.String() != "a: b\n" {
		t.Fatal(out.String())
	}
}

func TestBrowserDisabledAliasDataIgnoresFile(t *testing.T) {
	request, err := BrowserRequest(climit.PaneRequest{Format: "yaml", Sections: map[string]map[string]any{"plugins": {
		"alias-data": map[string]any{"disable": true, "file": "missing.yaml"},
	}}})
	if err != nil {
		t.Fatal(err)
	}
	var out bytes.Buffer
	if err := Process(strings.NewReader("a: &x b\n"), &out, request); err != nil {
		t.Fatalf("disabled policy tried to load its file: %v", err)
	}
	out.Reset()
	if err := Process(strings.NewReader("a: &x b\nc: *x\n"), &out, request); err == nil ||
		!strings.Contains(err.Error(), "aliases are disabled") {
		t.Fatalf("expected alias rejection, got %v", err)
	}
}
