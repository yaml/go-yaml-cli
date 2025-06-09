// Copyright 2026 The go-yaml Project Contributors
// SPDX-License-Identifier: Apache-2.0

package main

import (
	"flag"
	"strings"

	"go.yaml.in/yaml/v4/cmd/go-yaml/internal/tui"
)

var tuiOutputFormats = tui.App.OutputFormatFlags()

func trackOutputFlags(flags *flag.FlagSet, outputs *[]string) {
	tui.App.TrackOutputFlags(flags, outputs)
}

// optionalWebArgs supplies an empty value only for a bare web flag.
// Respect flag values and positional boundaries so filenames stay untouched.
func optionalWebArgs(args []string, flags *flag.FlagSet) []string {
	result := append([]string(nil), args...)
	for i := 0; i < len(result); i++ {
		arg := result[i]
		if arg == "--" || arg == "-" || !strings.HasPrefix(arg, "-") {
			break
		}
		name := strings.TrimLeft(arg, "-")
		if strings.Contains(name, "=") {
			continue
		}
		f := flags.Lookup(name)
		if f == nil {
			break
		}
		if name == "web" && (i+1 == len(result) || (result[i+1] != "-" && strings.HasPrefix(result[i+1], "-"))) {
			result[i] = arg + "="
			continue
		}
		if b, ok := f.Value.(interface{ IsBoolFlag() bool }); ok && b.IsBoolFlag() {
			continue
		}
		i++
	}
	return result
}
