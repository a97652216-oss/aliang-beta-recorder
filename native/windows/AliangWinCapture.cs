// Windows high-precision Win32 mouse/keyboard & window-bounds helper (optional native build).
// Compile via build.ps1 on Windows (.NET / csc.exe) for ultra-low-latency WH_MOUSE_LL tracking.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;

namespace AliangWinCapture {
    internal static class Program {
        [StructLayout(LayoutKind.Sequential)]
        private struct POINT { public int X; public int Y; }

        [StructLayout(LayoutKind.Sequential)]
        private struct RECT { public int Left; public int Top; public int Right; public int Bottom; }

        [DllImport("user32.dll")]
        private static extern bool SetProcessDPIAware();

        [DllImport("user32.dll")]
        private static extern bool GetCursorPos(out POINT lpPoint);

        [DllImport("user32.dll")]
        private static extern short GetAsyncKeyState(int vKey);

        [DllImport("user32.dll")]
        private static extern bool GetWindowRect(IntPtr hWnd, out RECT lpRect);

        [DllImport("user32.dll")]
        private static extern int GetSystemMetrics(int nIndex);

        public static int Main(string[] args) {
            SetProcessDPIAware();
            if (args.Length == 0) {
                Console.WriteLine("{\"ok\":false,\"error\":\"Usage: hook <out.json> [hwnd]\"}");
                return 1;
            }
            string outPath = args[0];
            IntPtr hwnd = args.Length > 1 && long.TryParse(args[1], out long h) ? new IntPtr(h) : IntPtr.Zero;
            var sw = Stopwatch.StartNew();
            bool running = true;
            var events = new List<string>(4096);

            var readerThread = new System.Threading.Thread(() => {
                string? line;
                while ((line = Console.ReadLine()) != null) {
                    if (line.Trim().Equals("STOP", StringComparison.OrdinalIgnoreCase)) {
                        running = false;
                        break;
                    }
                }
            });
            readerThread.IsBackground = true;
            readerThread.Start();

            bool prevLeft = false;
            bool prevRight = false;
            long lastMoveMs = -100;

            while (running) {
                RECT rect;
                if (hwnd == IntPtr.Zero || !GetWindowRect(hwnd, out rect)) {
                    rect = new RECT {
                        Left = 0, Top = 0,
                        Right = GetSystemMetrics(0),
                        Bottom = GetSystemMetrics(1)
                    };
                }
                double w = Math.Max(1.0, rect.Right - rect.Left);
                double hVal = Math.Max(1.0, rect.Bottom - rect.Top);
                GetCursorPos(out POINT pt);
                double u = Math.Round(Math.Min(1.0, Math.Max(0.0, (pt.X - rect.Left) / w)), 4);
                double v = Math.Round(Math.Min(1.0, Math.Max(0.0, (pt.Y - rect.Top) / hVal)), 4);
                long nowMs = sw.ElapsedMilliseconds;
                bool leftDown = (GetAsyncKeyState(0x01) & 0x8000) != 0;
                bool rightDown = (GetAsyncKeyState(0x02) & 0x8000) != 0;
                if (leftDown && !prevLeft) {
                    events.Add($"{{\"tMs\":{nowMs},\"type\":\"click\",\"u\":{u},\"v\":{v},\"button\":\"left\"}}");
                }
                if (rightDown && !prevRight) {
                    events.Add($"{{\"tMs\":{nowMs},\"type\":\"rightClick\",\"u\":{u},\"v\":{v},\"button\":\"right\"}}");
                }
                if (nowMs - lastMoveMs >= 16) {
                    events.Add($"{{\"tMs\":{nowMs},\"type\":\"move\",\"u\":{u},\"v\":{v}}}");
                    lastMoveMs = nowMs;
                }
                prevLeft = leftDown;
                prevRight = rightDown;
                System.Threading.Thread.Sleep(8);
            }

            File.WriteAllText(outPath, "[" + string.Join(",", events) + "]", Encoding.UTF8);
            Console.WriteLine("{\"ok\":true,\"count\":" + events.Count + "}");
            return 0;
        }
    }
}
