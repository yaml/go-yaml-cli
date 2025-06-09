// Copyright 2026 The go-yaml Project Contributors
// SPDX-License-Identifier: Apache-2.0

package processor

import (
	"errors"
	"slices"

	"github.com/climit-cc/climit"
	"go.yaml.in/yaml/v4"
)

// BrowserRequest translates a CLImiT pane into processing options.
func BrowserRequest(pane climit.PaneRequest) (Request, error) {
	fields := pane.Fields
	from, _ := fields["from"].(string)
	enabled := func(name string) bool { return fields[name] == true }
	r := Request{
		Formats:      []string{pane.Format},
		From:         from,
		EventSummary: slices.Contains(pane.Args, "--event-summary"),
		Long:         enabled("long"), Unmarshal: enabled("unmarshal"), Decode: enabled("decode"),
		Marshal: enabled("marshal"), Encode: enabled("encode"),
	}
	if fields["config"] != nil && fields["config"] != "" {
		return r, errors.New("--config is unavailable in the browser")
	}
	if _, ok := pane.Sections["plugins"]["import"]; ok {
		return r, errors.New("plugin imports are unavailable in the browser; inline the configuration")
	}
	if cfg, ok := pane.Sections["plugins"]["alias-data"].(map[string]any); ok {
		if _, ok := cfg["file"]; ok && cfg["disable"] != true {
			return r, errors.New("alias-data file is unavailable in the browser; use inline data")
		}
	}
	var plugins []string
	if len(pane.Sections["plugins"]) > 0 {
		data, err := yaml.Dump(pane.Sections["plugins"])
		if err != nil {
			return r, err
		}
		plugins = append(plugins, string(data))
	}
	if name, _ := fields["type"].(string); name != "" {
		var err error
		r.DestinationType, err = ResolveType(name)
		if err != nil {
			return r, err
		}
	}
	if r.DestinationType != nil {
		for _, format := range r.Formats {
			if format != "yaml" && format != "json" && format != "json-pretty" {
				return r, errors.New("--type requires YAML or JSON output")
			}
		}
	}
	if r.Marshal || r.Encode {
		for _, format := range r.Formats {
			if format != "yaml" && format != "yaml-preserved" {
				return r, errors.New("marshal/encode requires YAML output")
			}
		}
	}
	if r.Unmarshal {
		if slices.Contains(r.Formats, "yaml-preserved") {
			return r, errors.New("unmarshal cannot preserve YAML")
		}
	}
	var err error
	r.Options, err = BuildOptions(nil, pane.Options, plugins...)
	return r, err
}
