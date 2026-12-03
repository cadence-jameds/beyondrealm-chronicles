package main

import (
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"io"
	"net"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strconv"
	"time"
)

const addr = "127.0.0.1:43861"
const url = "http://" + addr + "/"

func openURL() {
	var command *exec.Cmd
	switch runtime.GOOS {
	case "windows":
		command = exec.Command("rundll32", "url.dll,FileProtocolHandler", url)
	case "darwin":
		command = exec.Command("open", url)
	default:
		command = exec.Command("xdg-open", url)
	}
	_ = command.Start()
}
func main() {
	exe, err := os.Executable()
	if err != nil {
		panic(err)
	}
	web := filepath.Join(filepath.Dir(exe), "game")
	version, err := os.ReadFile(filepath.Join(web, "version.json"))
	if err != nil {
		fmt.Fprintln(os.Stderr, "找不到 game/version.json，請完整解壓後再啟動。")
		time.Sleep(8 * time.Second)
		return
	}
	hash := sha256.Sum256(version)
	token := hex.EncodeToString(hash[:])
	listener, err := net.Listen("tcp", addr)
	if err != nil {
		c := &http.Client{Timeout: time.Second}
		r, e := c.Get(url + "__launcher")
		if e == nil {
			body, _ := io.ReadAll(io.LimitReader(r.Body, 128))
			r.Body.Close()
			if r.StatusCode == 200 && string(body) == token {
				openURL()
				return
			}
		}
		fmt.Fprintln(os.Stderr, "連接埠 43861 已被其他程式或另一版本使用。請先關閉舊版啟動器再開啟。")
		time.Sleep(8 * time.Second)
		return
	}
	files := http.FileServer(http.Dir(web))
	handler := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Host != addr {
			http.Error(w, "Local game only", http.StatusForbidden)
			return
		}
		if r.Method != "GET" && r.Method != "HEAD" {
			http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Referrer-Policy", "no-referrer")
		w.Header().Set("Cache-Control", "no-cache")
		if r.URL.Path == "/__launcher" {
			w.Header().Set("Content-Type", "text/plain")
			w.Header().Set("Content-Length", strconv.Itoa(len(token)))
			fmt.Fprint(w, token)
			return
		}
		files.ServeHTTP(w, r)
	})
	fmt.Println("Beyondrealm Chronicles 異界遠征錄 | " + url)
	fmt.Println("遊玩完可關閉此視窗。重新開啟後會補算已經過的時間。")
	openURL()
	server := http.Server{Handler: handler, ReadHeaderTimeout: 4 * time.Second, IdleTimeout: 45 * time.Second}
	if err = server.Serve(listener); err != nil {
		fmt.Fprintln(os.Stderr, err)
	}
}
