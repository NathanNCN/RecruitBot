package main

import (
	"bytes"
	"strings"

	"github.com/ledongthuc/pdf"
)

func ExtractPDFText(data []byte) (string, error) {
	reader, err := pdf.NewReader(bytes.NewReader(data), int64(len(data)))
	if err != nil {
		// Fallback: treat as plain text (useful for fixture .txt uploaded as pdf in demos)
		text := string(data)
		if looksLikeText(text) {
			return strings.TrimSpace(text), nil
		}
		return "", err
	}
	var b strings.Builder
	total := reader.NumPage()
	for i := 1; i <= total; i++ {
		page := reader.Page(i)
		if page.V.IsNull() {
			continue
		}
		text, err := page.GetPlainText(nil)
		if err != nil {
			continue
		}
		b.WriteString(text)
		b.WriteString("\n")
	}
	out := strings.TrimSpace(b.String())
	if out == "" {
		return string(data), nil
	}
	return out, nil
}

func looksLikeText(s string) bool {
	if len(s) == 0 {
		return false
	}
	printable := 0
	for _, r := range s {
		if r == '\n' || r == '\r' || r == '\t' || (r >= 32 && r < 127) {
			printable++
		}
	}
	return float64(printable)/float64(len([]rune(s))) > 0.85
}
